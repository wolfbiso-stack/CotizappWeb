// ==============================================================================
// SUPABASE EDGE FUNCTION: analytics-info
// Panel privado de analítica para cubiservicios.lat/info.
// Protegido por contraseña en secret INFO_DASHBOARD_PASSWORD + token HMAC-SHA256.
// ==============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-info-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function createSessionToken(signingSecret: string): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomUUID();
  const payload = `${expiresAt}.${nonce}`;
  const sig = await hmacSign(payload, signingSecret);
  return { token: `${payload}.${sig}`, expiresAt };
}

async function verifySessionToken(token: string | null, signingSecret: string): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp || !nonce || !sig) return false;
  const expectedSig = await hmacSign(`${expStr}.${nonce}`, signingSecret);
  return timingSafeEqual(sig, expectedSig);
}

function getRangeStartIso(range: string): string | null {
  const now = Date.now();
  switch (range) {
    case "24h":
      return new Date(now - 24 * 60 * 60 * 1000).toISOString();
    case "7d":
      return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    case "30d":
      return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    case "90d":
      return new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();
    case "all":
      return null;
    default:
      return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
}

function topCounts(items: Array<string | null | undefined>, fallback = "Directo / Desconocido", limit = 12) {
  const map = new Map<string, number>();
  for (const raw of items) {
    const key = raw && raw.trim() ? raw.trim() : fallback;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const passwordSecret = Deno.env.get("INFO_DASHBOARD_PASSWORD");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase no está configurado en el servidor." }, 500);
  }

  if (!passwordSecret || passwordSecret.trim().length < 4) {
    return jsonResponse(
      {
        error:
          "Falta configurar el secret INFO_DASHBOARD_PASSWORD en Supabase (supabase secrets set INFO_DASHBOARD_PASSWORD=...).",
      },
      503
    );
  }

  const signingSecret = `${passwordSecret}::${serviceRoleKey}`;

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Solicitud inválida" }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "stats";

  // --- LOGIN ---
  if (action === "login") {
    const candidate = typeof body.password === "string" ? body.password : "";
    if (!timingSafeEqual(candidate, passwordSecret)) {
      // Retardo artificial contra fuerza bruta
      await new Promise((r) => setTimeout(r, 650));
      return jsonResponse({ ok: false, error: "Contraseña incorrecta." }, 401);
    }

    const { token, expiresAt } = await createSessionToken(signingSecret);
    return jsonResponse({ ok: true, token, expiresAt }, 200);
  }

  // --- VERIFICAR TOKEN PARA TODAS LAS DEMÁS ACCIONES ---
  const tokenHeader = req.headers.get("x-info-token");
  const tokenBody = typeof body.token === "string" ? body.token : null;
  const isValid = await verifySessionToken(tokenHeader || tokenBody, signingSecret);

  if (!isValid) {
    return jsonResponse({ error: "Sesión expirada o no autorizada." }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === "verify") {
    return jsonResponse({ ok: true }, 200);
  }

  if (action === "stats") {
    const range = typeof body.range === "string" ? body.range : "7d";
    const includeBots = Boolean(body.includeBots);
    const startIso = getRangeStartIso(range);

    let visitsQuery = supabase
      .from("web_visits")
      .select(
        "id, created_at, visitor_id, session_id, is_returning, hostname, path, full_url, page_title, referrer, referrer_domain, utm_source, utm_medium, utm_campaign, ip_address, country, country_code, region, city, isp, device_type, os, browser, screen_resolution, viewport, language, timezone, connection_type, duration_seconds, max_scroll_pct, is_bot"
      )
      .order("created_at", { ascending: false })
      .limit(5000);

    if (startIso) {
      visitsQuery = visitsQuery.gte("created_at", startIso);
    }
    if (!includeBots) {
      visitsQuery = visitsQuery.eq("is_bot", false);
    }

    let eventsQuery = supabase
      .from("web_events")
      .select("id, created_at, visit_id, visitor_id, session_id, event_type, event_label, path, metadata")
      .order("created_at", { ascending: false })
      .limit(2000);

    if (startIso) {
      eventsQuery = eventsQuery.gte("created_at", startIso);
    }

    const [{ data: visitsData, error: visitsError }, { data: eventsData, error: eventsError }] =
      await Promise.all([visitsQuery, eventsQuery]);

    if (visitsError) {
      console.error("analytics-info visitsError:", visitsError);
      return jsonResponse({ error: "Error al consultar visitas." }, 500);
    }

    const visits = visitsData || [];
    const events = eventsError ? [] : eventsData || [];

    // Agrupar eventos por visit_id para enriquecer la tabla de visitas recientes
    const eventsByVisit = new Map<string, Array<{ event_type: string; event_label: string | null; created_at: string }>>();
    for (const ev of events) {
      if (!ev.visit_id) continue;
      const arr = eventsByVisit.get(ev.visit_id) || [];
      arr.push({
        event_type: ev.event_type,
        event_label: ev.event_label,
        created_at: ev.created_at,
      });
      eventsByVisit.set(ev.visit_id, arr);
    }

    const nowMs = Date.now();
    const fifteenMinAgo = nowMs - 15 * 60 * 1000;
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    // Ajuste aproximado a hora México (UTC-6) para "Visitas Hoy"
    const mxNow = new Date(nowMs - 6 * 60 * 60 * 1000);
    const mxTodayStr = mxNow.toISOString().slice(0, 10);

    const uniqueVisitors = new Set<string>();
    const uniqueSessions = new Set<string>();
    const activeVisitors15m = new Set<string>();
    const returningVisitors = new Set<string>();

    let todayVisits = 0;
    let totalDuration = 0;
    let visitsWithDuration = 0;
    let totalScroll = 0;
    let visitsWithScroll = 0;
    let bouncedSessionsCount = 0;

    // Contar páginas por sesión para tasa de rebote
    const pagesPerSession = new Map<string, { count: number; maxDuration: number }>();

    // Serie temporal (en hora local México UTC-6)
    const seriesMap = new Map<string, { visits: number; visitors: Set<string> }>();

    for (const v of visits) {
      uniqueVisitors.add(v.visitor_id);
      uniqueSessions.add(v.session_id);
      if (v.is_returning) returningVisitors.add(v.visitor_id);

      const createdMs = new Date(v.created_at).getTime();
      if (createdMs >= fifteenMinAgo) {
        activeVisitors15m.add(v.visitor_id);
      }

      const mxDate = new Date(createdMs - 6 * 60 * 60 * 1000);
      const dayKey = mxDate.toISOString().slice(0, 10);
      if (dayKey === mxTodayStr) {
        todayVisits++;
      }

      const bucketKey = range === "24h" ? mxDate.toISOString().slice(0, 13) + ":00" : dayKey;
      const bucket = seriesMap.get(bucketKey) || { visits: 0, visitors: new Set<string>() };
      bucket.visits++;
      bucket.visitors.add(v.visitor_id);
      seriesMap.set(bucketKey, bucket);

      if (typeof v.duration_seconds === "number" && v.duration_seconds > 0) {
        totalDuration += v.duration_seconds;
        visitsWithDuration++;
      }
      if (typeof v.max_scroll_pct === "number" && v.max_scroll_pct > 0) {
        totalScroll += v.max_scroll_pct;
        visitsWithScroll++;
      }

      const sess = pagesPerSession.get(v.session_id) || { count: 0, maxDuration: 0 };
      sess.count++;
      sess.maxDuration = Math.max(sess.maxDuration, v.duration_seconds || 0);
      pagesPerSession.set(v.session_id, sess);
    }

    for (const sess of pagesPerSession.values()) {
      if (sess.count === 1 && sess.maxDuration < 10) {
        bouncedSessionsCount++;
      }
    }

    const totalVisits = visits.length;
    const uniqueVisitorCount = uniqueVisitors.size;
    const uniqueSessionCount = uniqueSessions.size;
    const avgDurationSeconds = visitsWithDuration > 0 ? Math.round(totalDuration / visitsWithDuration) : 0;
    const avgScrollPct = visitsWithScroll > 0 ? Math.round(totalScroll / visitsWithScroll) : 0;
    const bounceRatePct =
      uniqueSessionCount > 0 ? Math.round((bouncedSessionsCount / uniqueSessionCount) * 100) : 0;
    const returningPct =
      uniqueVisitorCount > 0 ? Math.round((returningVisitors.size / uniqueVisitorCount) * 100) : 0;

    const timeline = Array.from(seriesMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([bucket, data]) => ({
        bucket,
        visits: data.visits,
        uniqueVisitors: data.visitors.size,
      }));

    // Ubicaciones combinadas (Ciudad, Región, País)
    const locations = topCounts(
      visits.map((v) => {
        const parts = [v.city, v.region, v.country_code || v.country].filter(Boolean);
        return parts.length > 0 ? parts.join(", ") : null;
      }),
      "Ubicación desconocida",
      15
    );

    const countries = topCounts(
      visits.map((v) => v.country || v.country_code),
      "Desconocido",
      10
    );

    const pages = topCounts(
      visits.map((v) => v.path || "/"),
      "/",
      15
    );

    const referrers = topCounts(
      visits.map((v) => {
        if (v.utm_source) {
          return v.utm_campaign ? `${v.utm_source} (${v.utm_campaign})` : `UTM: ${v.utm_source}`;
        }
        return v.referrer_domain || "Directo";
      }),
      "Directo",
      12
    );

    const devices = topCounts(
      visits.map((v) => v.device_type),
      "desktop",
      6
    );
    const browsers = topCounts(
      visits.map((v) => v.browser),
      "Otro",
      10
    );
    const operatingSystems = topCounts(
      visits.map((v) => v.os),
      "Desconocido",
      10
    );
    const languages = topCounts(
      visits.map((v) => v.language),
      "Desconocido",
      8
    );
    const screens = topCounts(
      visits.map((v) => v.screen_resolution),
      "Desconocida",
      8
    );

    // Eventos clave
    const eventCounts = topCounts(
      events.map((e) => e.event_type),
      "evento",
      10
    );
    const whatsappClicks = events.filter((e) => e.event_type === "whatsapp_click").length;
    const phoneClicks = events.filter((e) => e.event_type === "phone_click").length;
    const quoteClicks = events.filter((e) => e.event_type === "quote_open").length;

    const recentVisits = visits.slice(0, 150).map((v) => ({
      ...v,
      events: eventsByVisit.get(v.id) || [],
    }));

    return jsonResponse({
      ok: true,
      range,
      includeBots,
      generatedAt: new Date().toISOString(),
      summary: {
        totalVisits,
        uniqueVisitors: uniqueVisitorCount,
        uniqueSessions: uniqueSessionCount,
        activeLast15m: activeVisitors15m.size,
        todayVisits,
        returningVisitors: returningVisitors.size,
        returningPct,
        avgDurationSeconds,
        avgScrollPct,
        bounceRatePct,
        totalEvents: events.length,
        whatsappClicks,
        phoneClicks,
        quoteClicks,
      },
      timeline,
      breakdowns: {
        pages,
        referrers,
        locations,
        countries,
        devices,
        browsers,
        operatingSystems,
        languages,
        screens,
        events: eventCounts,
      },
      recentVisits,
      recentEvents: events.slice(0, 60),
    });
  }

  // ==================== INFORMES SUPABASE: LISTA DE USUARIOS ====================
  if (action === "supabase_users") {
    const safeUserIdCounts = async (table: string): Promise<Map<string, number>> => {
      const map = new Map<string, number>();
      const pageSize = 1000;
      try {
        for (let page = 0; page < 50; page++) {
          const from = page * pageSize;
          const to = from + pageSize - 1;
          const { data, error } = await supabase
            .from(table)
            .select("user_id")
            .range(from, to);
          if (error || !data || data.length === 0) break;
          for (const row of data as Array<{ user_id?: string | null }>) {
            if (!row.user_id) continue;
            map.set(row.user_id, (map.get(row.user_id) || 0) + 1);
          }
          if (data.length < pageSize) break;
        }
      } catch {
        // Ignorar tabla faltante
      }
      return map;
    };

    const [
      authRes,
      profilesRes,
      configsRes,
      cotizacionesMap,
      pcMap,
      celMap,
      impMap,
      redMap,
      cctvMap,
      cercoMap,
      clientesMap,
      productosMap,
      notasMap,
      citasMap,
      garantiasMap,
    ] = await Promise.all([
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      supabase.from("profiles").select("*"),
      supabase.from("configuracion_empresa").select("*"),
      safeUserIdCounts("cotizaciones"),
      safeUserIdCounts("servicios_pc"),
      safeUserIdCounts("servicios_celulares"),
      safeUserIdCounts("servicios_impresoras"),
      safeUserIdCounts("servicios_redes"),
      safeUserIdCounts("servicios_cctv"),
      safeUserIdCounts("servicios_cercos_electricos"),
      safeUserIdCounts("clientes"),
      safeUserIdCounts("productos"),
      safeUserIdCounts("notas_venta"),
      safeUserIdCounts("citas"),
      safeUserIdCounts("garantias_dispositivos"),
    ]);

    if (authRes.error) {
      console.error("analytics-info listUsers error:", authRes.error);
      return jsonResponse({ error: "Error al listar usuarios de Supabase." }, 500);
    }

    const profilesById = new Map<string, Record<string, unknown>>();
    for (const p of (profilesRes.data || []) as Array<Record<string, unknown>>) {
      if (typeof p.id === "string") profilesById.set(p.id, p);
    }

    const configByUser = new Map<string, Record<string, unknown>>();
    for (const c of (configsRes.data || []) as Array<Record<string, unknown>>) {
      if (typeof c.user_id === "string") configByUser.set(c.user_id, c);
    }

    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    const users = (authRes.data?.users || []).map((u) => {
      const profile = profilesById.get(u.id) || {};
      const empresa = configByUser.get(u.id) || {};
      const isPremium = Boolean(profile.is_premium);
      const trialStart = typeof profile.trial_start === "string" ? profile.trial_start : u.created_at;
      const trialActive = trialStart ? new Date(trialStart).getTime() + sevenDaysMs > nowMs : false;
      const subscriptionStatus = isPremium ? "premium" : trialActive ? "trial_active" : "trial_expired";

      const servicesCount =
        (pcMap.get(u.id) || 0) +
        (celMap.get(u.id) || 0) +
        (impMap.get(u.id) || 0) +
        (redMap.get(u.id) || 0) +
        (cctvMap.get(u.id) || 0) +
        (cercoMap.get(u.id) || 0);

      return {
        id: u.id,
        email: u.email || (typeof profile.email === "string" ? profile.email : ""),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        email_confirmed_at: u.email_confirmed_at || null,
        provider: u.app_metadata?.provider || "email",
        role: typeof profile.role === "string" ? profile.role : "user",
        is_premium: isPremium,
        trial_start: trialStart || null,
        subscription_status: subscriptionStatus,
        company_name:
          typeof empresa.nombre === "string"
            ? empresa.nombre
            : typeof empresa.nombre_empresa === "string"
            ? empresa.nombre_empresa
            : null,
        company_phone: typeof empresa.telefono === "string" ? empresa.telefono : null,
        counts: {
          cotizaciones: cotizacionesMap.get(u.id) || 0,
          servicios: servicesCount,
          clientes: clientesMap.get(u.id) || 0,
          productos: productosMap.get(u.id) || 0,
          notas_venta: notasMap.get(u.id) || 0,
          citas: citasMap.get(u.id) || 0,
          garantias: garantiasMap.get(u.id) || 0,
        },
      };
    });

    // Ordenar: más recientes o con última actividad primero
    users.sort((a, b) => {
      const aTime = new Date(a.last_sign_in_at || a.created_at || 0).getTime();
      const bTime = new Date(b.last_sign_in_at || b.created_at || 0).getTime();
      return bTime - aTime;
    });

    const totals = users.reduce(
      (acc, u) => {
        acc.totalUsers += 1;
        if (u.subscription_status === "premium") acc.premiumUsers += 1;
        else if (u.subscription_status === "trial_active") acc.trialActiveUsers += 1;
        else acc.trialExpiredUsers += 1;
        acc.totalCotizaciones += u.counts.cotizaciones;
        acc.totalServicios += u.counts.servicios;
        acc.totalNotasVenta += u.counts.notas_venta;
        acc.totalClientes += u.counts.clientes;
        return acc;
      },
      {
        totalUsers: 0,
        premiumUsers: 0,
        trialActiveUsers: 0,
        trialExpiredUsers: 0,
        totalCotizaciones: 0,
        totalServicios: 0,
        totalNotasVenta: 0,
        totalClientes: 0,
      }
    );

    return jsonResponse({
      ok: true,
      generatedAt: new Date().toISOString(),
      totals,
      users,
    });
  }

  // ==================== INFORMES SUPABASE: DETALLE DE UN USUARIO ====================
  if (action === "supabase_user_detail") {
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) {
      return jsonResponse({ error: "ID de usuario inválido." }, 400);
    }

    const safeUserRows = async (table: string, limit = 1000): Promise<Array<Record<string, unknown>>> => {
      try {
        const { data, error } = await supabase
          .from(table)
          .select("*")
          .eq("user_id", userId)
          .range(0, limit - 1);
        if (error || !data) return [];
        return data as Array<Record<string, unknown>>;
      } catch {
        return [];
      }
    };

    const [
      authUserRes,
      profileRes,
      configRows,
      cotizaciones,
      serviciosPc,
      serviciosCelulares,
      serviciosImpresoras,
      serviciosRedes,
      serviciosCctv,
      serviciosCercos,
      clientes,
      productos,
      notasVenta,
      citas,
      garantias,
      fotosRows,
    ] = await Promise.all([
      supabase.auth.admin.getUserById(userId),
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      safeUserRows("configuracion_empresa", 5),
      safeUserRows("cotizaciones", 400),
      safeUserRows("servicios_pc", 300),
      safeUserRows("servicios_celulares", 300),
      safeUserRows("servicios_impresoras", 300),
      safeUserRows("servicios_redes", 300),
      safeUserRows("servicios_cctv", 300),
      safeUserRows("servicios_cercos_electricos", 300),
      safeUserRows("clientes", 400),
      safeUserRows("productos", 400),
      safeUserRows("notas_venta", 300),
      safeUserRows("citas", 300),
      safeUserRows("garantias_dispositivos", 300),
      safeUserRows("servicio_fotos", 1000),
    ]);

    if (authUserRes.error || !authUserRes.data?.user) {
      return jsonResponse({ error: "Usuario no encontrado." }, 404);
    }

    const u = authUserRes.data.user;
    const profile = (profileRes.data || {}) as Record<string, unknown>;
    const empresa = configRows[0] || null;

    const sortByRecent = (rows: Array<Record<string, unknown>>) =>
      [...rows].sort((a, b) => {
        const aVal = String(a.created_at || a.fecha || a.updated_at || "");
        const bVal = String(b.created_at || b.fecha || b.updated_at || "");
        return bVal.localeCompare(aVal);
      });

    const tagService = (rows: Array<Record<string, unknown>>, tipo: string, table: string) =>
      rows.map((r) => ({ ...r, _tipo_servicio: tipo, _table: table }));

    const servicios = sortByRecent([
      ...tagService(serviciosPc, "PC / Laptop", "servicios_pc"),
      ...tagService(serviciosCelulares, "Celular", "servicios_celulares"),
      ...tagService(serviciosImpresoras, "Impresora", "servicios_impresoras"),
      ...tagService(serviciosRedes, "Redes", "servicios_redes"),
      ...tagService(serviciosCctv, "CCTV", "servicios_cctv"),
      ...tagService(serviciosCercos, "Cerco Eléctrico", "servicios_cercos_electricos"),
    ]);

    const sortedCotizacionesBase = sortByRecent(cotizaciones);

    // Compatibilidad con versión anterior de la app:
    // si alguna cotización tiene `articulos` vacío, consultar `articulos_cotizacion`
    const emptyQuoteIds = sortedCotizacionesBase
      .filter((c) => {
        const a = c.articulos;
        if (!a) return true;
        if (Array.isArray(a)) return a.length === 0;
        if (typeof a === "string") {
          const t = a.trim();
          return !t || t === "[]" || t === "null";
        }
        return false;
      })
      .map((c) => c.id)
      .filter((id) => id !== null && id !== undefined);

    const legacyArticulosByQuoteId = new Map<string, unknown>();
    if (emptyQuoteIds.length > 0) {
      try {
        // Consultar en bloques de 200 IDs por si un usuario tiene muchas cotizaciones legacy
        const chunkSize = 200;
        const legacyRows: Array<Record<string, unknown>> = [];
        for (let i = 0; i < emptyQuoteIds.length; i += chunkSize) {
          const chunk = emptyQuoteIds.slice(i, i + chunkSize);
          const { data: rows, error } = await supabase
            .from("articulos_cotizacion")
            .select("*")
            .in("cotizacion_id", chunk)
            .range(0, 999);
          if (!error && rows && rows.length > 0) {
            legacyRows.push(...(rows as Array<Record<string, unknown>>));
          }
        }

        // Agrupar filas por cotizacion_id
        const grouped = new Map<string, Array<Record<string, unknown>>>();
        for (const r of legacyRows) {
          const qid = String(r.cotizacion_id ?? "");
          if (!qid) continue;
          const arr = grouped.get(qid) || [];
          arr.push(r);
          grouped.set(qid, arr);
        }

        for (const [qid, rows] of grouped.entries()) {
          // Caso 1: la fila tiene columna `articulos` (JSONB/array/string) con los artículos
          const firstWithArticulos = rows.find((r) => r.articulos !== null && r.articulos !== undefined);
          if (firstWithArticulos && (Array.isArray(firstWithArticulos.articulos) || typeof firstWithArticulos.articulos === "string" || typeof firstWithArticulos.articulos === "object")) {
            legacyArticulosByQuoteId.set(qid, firstWithArticulos.articulos);
          } else {
            // Caso 2: cada fila de articulos_cotizacion es un artículo individual
            legacyArticulosByQuoteId.set(qid, rows);
          }
        }
      } catch {
        // Si la tabla articulos_cotizacion no existe en algún entorno, continuar sin error
      }
    }

    const sortedCotizaciones = sortedCotizacionesBase.map((c) => {
      const legacy = legacyArticulosByQuoteId.get(String(c.id));
      if (legacy !== undefined) {
        return { ...c, articulos: legacy, _articulos_source: "articulos_cotizacion" };
      }
      return c;
    });

    const sortedNotas = sortByRecent(notasVenta);
    const sortedClientes = sortByRecent(clientes);
    const sortedProductos = sortByRecent(productos);
    const sortedCitas = sortByRecent(citas);
    const sortedGarantias = sortByRecent(garantias);

    const toNum = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    const cotizacionesTotalMonto = sortedCotizaciones.reduce((s, c) => s + toNum(c.total), 0);
    const cotizacionesAceptadas = sortedCotizaciones.filter(
      (c) => String(c.aceptada_rechazada || "").toLowerCase() === "aceptada"
    ).length;
    const cotizacionesRechazadas = sortedCotizaciones.filter(
      (c) => String(c.aceptada_rechazada || "").toLowerCase() === "rechazada"
    ).length;

    const serviciosTotalMonto = servicios.reduce(
      (s, srv) => s + toNum(srv.total ?? srv.costo_total ?? srv.precio_total ?? srv.presupuesto),
      0
    );
    const notasTotalMonto = sortedNotas.reduce((s, n) => s + toNum(n.total), 0);

    const isPremium = Boolean(profile.is_premium);
    const trialStart = typeof profile.trial_start === "string" ? profile.trial_start : u.created_at;
    const trialActive = trialStart
      ? new Date(trialStart).getTime() + 7 * 24 * 60 * 60 * 1000 > Date.now()
      : false;

    return jsonResponse({
      ok: true,
      generatedAt: new Date().toISOString(),
      user: {
        id: u.id,
        email: u.email || "",
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        email_confirmed_at: u.email_confirmed_at || null,
        phone: u.phone || null,
        provider: u.app_metadata?.provider || "email",
        user_metadata: u.user_metadata || {},
        profile,
        empresa,
        subscription_status: isPremium ? "premium" : trialActive ? "trial_active" : "trial_expired",
      },
      metrics: {
        cotizacionesCount: sortedCotizaciones.length,
        cotizacionesAceptadas,
        cotizacionesRechazadas,
        cotizacionesTotalMonto,
        serviciosCount: servicios.length,
        serviciosTotalMonto,
        serviciosPorTipo: {
          pc: serviciosPc.length,
          celulares: serviciosCelulares.length,
          impresoras: serviciosImpresoras.length,
          redes: serviciosRedes.length,
          cctv: serviciosCctv.length,
          cercos: serviciosCercos.length,
        },
        clientesCount: sortedClientes.length,
        productosCount: sortedProductos.length,
        notasVentaCount: sortedNotas.length,
        notasTotalMonto,
        citasCount: sortedCitas.length,
        garantiasCount: sortedGarantias.length,
        fotosCount: fotosRows.length,
      },
      data: {
        cotizaciones: sortedCotizaciones,
        servicios,
        clientes: sortedClientes,
        productos: sortedProductos,
        notas_venta: sortedNotas,
        citas: sortedCitas,
        garantias: sortedGarantias,
        fotos: fotosRows,
      },
    });
  }

  return jsonResponse({ error: "Acción no soportada" }, 400);
});
