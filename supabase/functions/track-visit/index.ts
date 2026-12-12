// ==============================================================================
// SUPABASE EDGE FUNCTION: track-visit
// Registra visitas, duración, scroll y eventos de interacción en cubiservicios.lat.
// Extrae IP, geolocalización aproximada y parsea User-Agent en el servidor.
// ==============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function cleanStr(val: unknown, maxLen = 255): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function extractClientIp(req: Request): string | null {
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim().slice(0, 64);

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);

  return null;
}

function isPrivateIp(ip: string | null): boolean {
  if (!ip) return true;
  const lower = ip.toLowerCase();
  return (
    lower === "::1" ||
    lower === "127.0.0.1" ||
    lower.startsWith("10.") ||
    lower.startsWith("192.168.") ||
    lower.startsWith("172.16.") ||
    lower.startsWith("172.17.") ||
    lower.startsWith("172.18.") ||
    lower.startsWith("172.19.") ||
    lower.startsWith("172.2") ||
    lower.startsWith("172.30.") ||
    lower.startsWith("172.31.") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80:")
  );
}

function parseUserAgent(uaRaw: string | null) {
  const ua = uaRaw || "";
  const lower = ua.toLowerCase();

  const botPattern =
    /bot|crawler|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|discordbot|bingpreview|googleother|headlesschrome|puppeteer|playwright|lighthouse|pagespeed|curl|wget|python-requests|axios|postman|uptime|monitor|pingdom|ahrefs|semrush|mj12bot|dotbot|yandex|baiduspider|duckduckbot/i;
  const is_bot = !ua || botPattern.test(ua);

  let device_type: "mobile" | "tablet" | "desktop" | "bot" = "desktop";
  if (is_bot) {
    device_type = "bot";
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    device_type = "tablet";
  } else if (/mobile|iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|iemobile/i.test(ua)) {
    device_type = "mobile";
  }

  let os = "Desconocido";
  if (/windows nt 10/i.test(ua)) os = "Windows 10/11";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/cros/i.test(ua)) os = "ChromeOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Otro";
  if (is_bot) browser = "Bot / Crawler";
  else if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/fban|fbav/i.test(ua)) browser = "Facebook In-App";
  else if (/instagram/i.test(ua)) browser = "Instagram In-App";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua) && !lower.includes("chrome")) browser = "Safari";

  return { device_type, os, browser, is_bot };
}

function extractReferrerDomain(referrer: string | null): string | null {
  if (!referrer) return null;
  try {
    const parsed = new URL(referrer);
    return parsed.hostname.replace(/^www\./i, "").slice(0, 120);
  } catch {
    return null;
  }
}

interface GeoInfo {
  country: string | null;
  country_code: string | null;
  region: string | null;
  city: string | null;
  isp: string | null;
}

async function resolveGeo(req: Request, ip: string | null): Promise<GeoInfo> {
  // 1. Intentar leer cabeceras de Cloudflare / Vercel si están presentes
  const headerCountryCode = req.headers.get("cf-ipcountry") || req.headers.get("x-vercel-ip-country");
  const headerRegion = req.headers.get("x-vercel-ip-country-region");
  const headerCity = req.headers.get("x-vercel-ip-city");

  const base: GeoInfo = {
    country: null,
    country_code: cleanStr(headerCountryCode, 8),
    region: headerRegion ? cleanStr(decodeURIComponent(headerRegion), 120) : null,
    city: headerCity ? cleanStr(decodeURIComponent(headerCity), 120) : null,
    isp: null,
  };

  if (isPrivateIp(ip)) return base;

  // 2. Lookup ligero con timeout estricto de 1.5s para obtener ciudad/estado/país/ISP
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip!)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data && data.success !== false) {
        return {
          country: cleanStr(data.country, 100) || base.country,
          country_code: cleanStr(data.country_code, 8) || base.country_code,
          region: cleanStr(data.region, 120) || base.region,
          city: cleanStr(data.city, 120) || base.city,
          isp: cleanStr(data.connection?.isp || data.connection?.org, 160),
        };
      }
    }
  } catch {
    // Nunca fallar el registro de visita por timeout de geolocalización
  }

  return base;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const action = cleanStr(body?.action, 32) || "pageview";

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ ok: false, error: "Server not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "pageview") {
      const path = cleanStr(body?.path, 300) || "/";
      // Nunca registrar visitas al propio panel /info
      if (/^\/info(?:\/|$)/i.test(path)) {
        return new Response(JSON.stringify({ ok: true, ignored: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const visitor_id = cleanStr(body?.visitor_id, 80);
      const session_id = cleanStr(body?.session_id, 80);
      if (!visitor_id || !session_id) {
        return new Response(JSON.stringify({ ok: false, error: "Missing identifiers" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const ip_address = extractClientIp(req);
      const ua = cleanStr(req.headers.get("user-agent") || body?.user_agent, 500);
      const { device_type, os, browser, is_bot } = parseUserAgent(ua);
      const geo = await resolveGeo(req, ip_address);

      const referrer = cleanStr(body?.referrer, 500);
      const referrer_domain = extractReferrerDomain(referrer);

      const { data, error } = await supabase
        .from("web_visits")
        .insert({
          visitor_id,
          session_id,
          is_returning: Boolean(body?.is_returning),
          hostname: cleanStr(body?.hostname, 120),
          path,
          full_url: cleanStr(body?.full_url, 1000),
          page_title: cleanStr(body?.page_title, 200),
          referrer,
          referrer_domain,
          utm_source: cleanStr(body?.utm_source, 120),
          utm_medium: cleanStr(body?.utm_medium, 120),
          utm_campaign: cleanStr(body?.utm_campaign, 120),
          utm_content: cleanStr(body?.utm_content, 120),
          utm_term: cleanStr(body?.utm_term, 120),
          ip_address,
          country: geo.country,
          country_code: geo.country_code,
          region: geo.region,
          city: geo.city,
          isp: geo.isp,
          user_agent: ua,
          device_type,
          os,
          browser,
          screen_resolution: cleanStr(body?.screen_resolution, 32),
          viewport: cleanStr(body?.viewport, 32),
          language: cleanStr(body?.language, 32),
          timezone: cleanStr(body?.timezone, 64),
          connection_type: cleanStr(body?.connection_type, 32),
          duration_seconds: 0,
          max_scroll_pct: clampInt(body?.max_scroll_pct, 0, 100),
          is_bot,
        })
        .select("id")
        .single();

      if (error) {
        console.error("track-visit insert error:", error);
        return new Response(JSON.stringify({ ok: false }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true, visit_id: data.id }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "heartbeat") {
      const visit_id = cleanStr(body?.visit_id, 64);
      const session_id = cleanStr(body?.session_id, 80);
      if (!visit_id || !session_id) {
        return new Response(JSON.stringify({ ok: false }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const duration_seconds = clampInt(body?.duration_seconds, 0, 86400);
      const max_scroll_pct = clampInt(body?.max_scroll_pct, 0, 100);

      // Obtener valores actuales para nunca decrementar duración o scroll
      const { data: current } = await supabase
        .from("web_visits")
        .select("duration_seconds, max_scroll_pct")
        .eq("id", visit_id)
        .eq("session_id", session_id)
        .maybeSingle();

      if (current) {
        await supabase
          .from("web_visits")
          .update({
            duration_seconds: Math.max(current.duration_seconds || 0, duration_seconds),
            max_scroll_pct: Math.max(current.max_scroll_pct || 0, max_scroll_pct),
          })
          .eq("id", visit_id)
          .eq("session_id", session_id);
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "event") {
      const visitor_id = cleanStr(body?.visitor_id, 80);
      const session_id = cleanStr(body?.session_id, 80);
      const event_type = cleanStr(body?.event_type, 64);
      if (!visitor_id || !session_id || !event_type) {
        return new Response(JSON.stringify({ ok: false }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const visit_id = cleanStr(body?.visit_id, 64);
      const safeMeta =
        body?.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
          ? body.metadata
          : {};

      await supabase.from("web_events").insert({
        visit_id: visit_id || null,
        visitor_id,
        session_id,
        event_type,
        event_label: cleanStr(body?.event_label, 200),
        path: cleanStr(body?.path, 300),
        metadata: safeMeta,
      });

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: false, error: "Invalid action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("track-visit error:", err);
    return new Response(JSON.stringify({ ok: false }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
