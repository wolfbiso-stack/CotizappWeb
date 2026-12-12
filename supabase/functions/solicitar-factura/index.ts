// ==============================================================================
// SUPABASE EDGE FUNCTION: solicitar-factura
// Recibe, valida y almacena solicitudes de facturación públicas para Cotizapp Web
// Genera folio consecutivo en servidor y despacha confirmación por Resend.
// ==============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import satCatalogData from "../_shared/satUsoCfdiCatalog.json" with { type: "json" };

// Encabezados CORS universales
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ------------------------------------------------------------------------------
// CATÁLOGOS SAT CFDI 4.0 (cargados desde ../_shared/satUsoCfdiCatalog.json)
// ------------------------------------------------------------------------------
interface SatRegimenItem {
  code: string;
  name: string;
  fisica: boolean;
  moral: boolean;
}

interface SatUsoItem {
  code: string;
  name: string;
  fisica: boolean;
  moral: boolean;
  regimenesReceptor: string[];
  tiposComprobante: string[];
}

const REGIMENES_FISCALES: Record<string, { descripcion: string; fisica: boolean; moral: boolean }> =
  Object.fromEntries(
    (satCatalogData.regimenesFiscales as SatRegimenItem[]).map((item) => [
      item.code,
      { descripcion: item.name, fisica: item.fisica, moral: item.moral },
    ])
  );

const USOS_CFDI: Record<
  string,
  { descripcion: string; fisica: boolean; moral: boolean; regimenesReceptor: string[]; tiposComprobante: string[] }
> = Object.fromEntries(
  (satCatalogData.usosCfdi as SatUsoItem[]).map((item) => [
    item.code,
    {
      descripcion: item.name,
      fisica: item.fisica,
      moral: item.moral,
      regimenesReceptor: item.regimenesReceptor,
      tiposComprobante: item.tiposComprobante,
    },
  ])
);

// ------------------------------------------------------------------------------
// ENVÍO DE EMAIL CON RESEND
// ------------------------------------------------------------------------------

// 1. Notificación al Administrador con todos los datos fiscales ingresados
async function sendAdminInvoiceNotificationEmail(
  resendApiKey: string,
  adminRecipient: string,
  solicitud: {
    folio: string;
    rfc: string;
    razon_social: string;
    codigo_postal: string;
    regimen_fiscal: string;
    uso_cfdi: string;
    correo?: string | null;
    observaciones?: string | null;
    created_at?: string;
  }
) {
  const fromEmail = Deno.env.get("RESEND_FACTURACION_FROM_EMAIL") || "facturacion@cubiservicios.lat";
  const businessName = Deno.env.get("BUSINESS_NAME") || "CUBI Servicios";

  const regimenDesc = REGIMENES_FISCALES[solicitud.regimen_fiscal]?.descripcion || solicitud.regimen_fiscal;
  const usoDesc = USOS_CFDI[solicitud.uso_cfdi]?.descripcion || solicitud.uso_cfdi;
  const fechaStr = new Date(solicitud.created_at || Date.now()).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    dateStyle: "full",
    timeStyle: "short",
  });

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8">
      <title>Nueva Solicitud de Factura ${solicitud.folio}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; color: #1e293b; margin: 0; padding: 24px 12px; }
        .card { background-color: #ffffff; border-radius: 16px; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06); }
        .header { background: linear-gradient(135deg, #16304C 0%, #1987C6 100%); color: #ffffff; padding: 32px 24px; text-align: center; }
        .header h1 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
        .header p { margin: 8px 0 0; font-size: 13px; opacity: 0.9; }
        .content { padding: 28px 24px; }
        .folio-pill { display: inline-block; background-color: #e0f2fe; color: #0284c7; padding: 6px 14px; border-radius: 9999px; font-size: 13px; font-weight: 800; letter-spacing: 0.05em; font-family: monospace; }
        .section-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; margin: 20px 0 8px 0; border-bottom: 1px solid #f1f5f9; padding-bottom: 4px; }
        .data-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        .data-table td { padding: 8px 0; border-bottom: 1px solid #f8fafc; font-size: 14px; }
        .data-table td.label { color: #64748b; width: 35%; font-weight: 500; }
        .data-table td.value { color: #0f172a; font-weight: 600; text-align: right; }
        .notes-box { background-color: #f8fafc; border-left: 4px solid #1987C6; padding: 14px; border-radius: 8px; font-size: 13px; color: #334155; line-height: 1.5; margin-top: 8px; }
        .footer { background-color: #f8fafc; padding: 18px 24px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <h1>${businessName}</h1>
          <p>Solicitud de Facturación Electrónica (CFDI 4.0)</p>
        </div>
        <div class="content">
          <div style="text-align: center; margin-bottom: 16px;">
            <span class="folio-pill">FOLIO: ${solicitud.folio}</span>
          </div>

          <div class="section-title">Datos Fiscales del Contribuyente</div>
          <table class="data-table">
            <tr>
              <td class="label">RFC:</td>
              <td class="value" style="font-family: monospace; font-size: 15px; color: #1987C6;">${solicitud.rfc}</td>
            </tr>
            <tr>
              <td class="label">Nombre / Razón Social:</td>
              <td class="value">${solicitud.razon_social}</td>
            </tr>
            <tr>
              <td class="label">Código Postal Fiscal:</td>
              <td class="value" style="font-family: monospace;">${solicitud.codigo_postal}</td>
            </tr>
            <tr>
              <td class="label">Régimen Fiscal:</td>
              <td class="value">${solicitud.regimen_fiscal} - ${regimenDesc}</td>
            </tr>
            <tr>
              <td class="label">Uso de CFDI:</td>
              <td class="value">${solicitud.uso_cfdi} - ${usoDesc}</td>
            </tr>
            <tr>
              <td class="label">Correo de Envío:</td>
              <td class="value">
                ${solicitud.correo ? `<a href="mailto:${solicitud.correo}" style="color: #1987C6; text-decoration: none;">${solicitud.correo}</a>` : '<span style="color: #94a3b8; font-weight: normal;">No proporcionado</span>'}
              </td>
            </tr>
            <tr>
              <td class="label">Fecha y Hora:</td>
              <td class="value">${fechaStr}</td>
            </tr>
          </table>

          ${
            solicitud.observaciones
              ? `<div class="section-title">Observaciones / Nota de Venta</div>
                 <div class="notes-box">${solicitud.observaciones.replace(/\n/g, "<br>")}</div>`
              : ""
          }
        </div>

        <div class="footer">
          Enviado automáticamente por el portal de facturación de ${businessName} · cubiservicios.lat/facturacion
        </div>
      </div>
    </body>
    </html>
  `;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `${businessName} Facturación <${fromEmail}>`,
      to: [adminRecipient],
      reply_to: solicitud.correo || undefined,
      subject: `Nueva Solicitud de Factura [${solicitud.folio}] - ${solicitud.rfc} (${solicitud.razon_social})`,
      html: htmlContent,
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Resend API Error al notificar admin (${res.status}): ${errorText}`);
  }

  return await res.json();
}

// 2. Acuse de recepción formal al Cliente (si proporcionó su correo)
async function sendClientConfirmationEmail(
  resendApiKey: string,
  solicitud: {
    folio: string;
    rfc: string;
    razon_social: string;
    codigo_postal: string;
    correo: string;
    regimen_fiscal: string;
    uso_cfdi: string;
  }
) {
  const fromEmail = Deno.env.get("RESEND_FACTURACION_FROM_EMAIL") || "facturacion@cubiservicios.lat";
  const businessName = Deno.env.get("BUSINESS_NAME") || "CUBI Servicios";

  const regimenDesc = REGIMENES_FISCALES[solicitud.regimen_fiscal]?.descripcion || solicitud.regimen_fiscal;
  const usoDesc = USOS_CFDI[solicitud.uso_cfdi]?.descripcion || solicitud.uso_cfdi;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 24px; }
        .card { background-color: #ffffff; border-radius: 16px; max-width: 580px; margin: 0 auto; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
        .header { background: linear-gradient(135deg, #16304C 0%, #1987C6 100%); color: #ffffff; padding: 32px 24px; text-align: center; }
        .header h1 { margin: 0; font-size: 22px; font-weight: 700; }
        .header p { margin: 8px 0 0; font-size: 13px; opacity: 0.9; }
        .content { padding: 32px 24px; }
        .badge { display: inline-block; background-color: #eff6ff; color: #1d4ed8; padding: 6px 14px; border-radius: 9999px; font-size: 12px; font-weight: 600; margin-bottom: 20px; border: 1px solid #bfdbfe; }
        .folio-box { background-color: #f1f5f9; border-left: 4px solid #1987C6; padding: 16px; border-radius: 8px; margin-bottom: 24px; }
        .folio-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 600; }
        .folio-number { font-size: 22px; font-weight: 800; color: #0f172a; margin-top: 4px; font-family: monospace; }
        .data-table { width: 100%; border-collapse: collapse; margin-top: 16px; }
        .data-table td { padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
        .data-table td.label { color: #64748b; width: 40%; font-weight: 500; }
        .data-table td.value { color: #0f172a; font-weight: 600; text-align: right; }
        .footer { background-color: #f8fafc; padding: 20px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <h1>${businessName}</h1>
          <p>Solicitud de Factura Recibida</p>
        </div>
        <div class="content">
          <span class="badge">ESTADO: PENDIENTE DE EMISIÓN</span>
          <div class="folio-box">
            <div class="folio-title">Folio de Solicitud</div>
            <div class="folio-number">${solicitud.folio}</div>
          </div>
          <p style="font-size: 14px; line-height: 1.6; color: #475569;">
            Hola <strong>${solicitud.razon_social}</strong>, hemos recibido tu solicitud de factura electrónica correctamente. Revisaremos los datos y emitiremos tu CFDI 4.0 a la brevedad.
          </p>
          <table class="data-table">
            <tr>
              <td class="label">RFC:</td>
              <td class="value" style="font-family: monospace; color: #1987C6;">${solicitud.rfc}</td>
            </tr>
            <tr>
              <td class="label">Código Postal Fiscal:</td>
              <td class="value" style="font-family: monospace;">${solicitud.codigo_postal}</td>
            </tr>
            <tr>
              <td class="label">Régimen Fiscal:</td>
              <td class="value">${solicitud.regimen_fiscal} - ${regimenDesc}</td>
            </tr>
            <tr>
              <td class="label">Uso de CFDI:</td>
              <td class="value">${solicitud.uso_cfdi} - ${usoDesc}</td>
            </tr>
          </table>
          <p style="font-size: 13px; color: #64748b; margin-top: 24px;">
            Una vez timbrada la factura, recibirás los archivos XML y PDF en este correo electrónico.
          </p>
        </div>
        <div class="footer">
          © ${new Date().getFullYear()} ${businessName}. Este es un correo automático generado por Cotizapp Web · cubiservicios.lat
        </div>
      </div>
    </body>
    </html>
  `;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `${businessName} Facturación <${fromEmail}>`,
      to: [solicitud.correo],
      reply_to: fromEmail,
      subject: `Acuse de Solicitud de Factura [${solicitud.folio}] - ${businessName}`,
      html: htmlContent,
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Resend API Error al confirmar al cliente (${res.status}): ${errorText}`);
  }

  return await res.json();
}

// ------------------------------------------------------------------------------
// HANDLER PRINCIPAL
// ------------------------------------------------------------------------------
serve(async (req: Request) => {
  // Manejo de pre-flight CORS (OPTIONS)
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Método no permitido. Utilice POST." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ success: false, error: "Cuerpo de solicitud JSON inválido." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 0. Trampa de honeypot anti-bot
    if (body.hp_check) {
      console.warn("Honeypot de facturación activado por bot automatizado.");
      return new Response(
        JSON.stringify({ success: true, message: "Solicitud registrada con éxito.", data: { folio: "FAC-OK" } }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 0.1 Verificación de Cloudflare Turnstile
    const turnstileSecret = Deno.env.get("CLOUDFLARE_TURNSTILE_SECRET_KEY");
    const cfToken = body.cf_token;

    if (turnstileSecret && cfToken) {
      try {
        const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            secret: turnstileSecret,
            response: cfToken,
            remoteip: req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "",
          }),
        });
        const verifyJson = await verifyRes.json();
        if (!verifyJson.success) {
          console.warn("Validación de Turnstile rechazada por Cloudflare en facturación:", verifyJson);
          return new Response(
            JSON.stringify({ success: false, error: "Validación de seguridad humana fallida. Por favor recarga e intenta de nuevo." }),
            { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      } catch (cfErr: any) {
        console.error("Fallo al contactar servidor de Turnstile:", cfErr.message);
      }
    }

    const {
      rfc,
      razon_social,
      codigo_postal,
      regimen_fiscal,
      uso_cfdi,
      correo,
      observaciones,
      invitacion,
      servicio_token,
    } = body;

    const errors: Record<string, string> = {};

    // 1. Validación de RFC Estricta (SAT CFDI 4.0)
    const cleanRfc = typeof rfc === "string" ? rfc.trim().toUpperCase() : "";
    if (!cleanRfc) {
      errors.rfc = "El RFC es obligatorio.";
    } else if (cleanRfc !== "XAXX010101000" && cleanRfc !== "XEXX010101000") {
      if (cleanRfc.length !== 12 && cleanRfc.length !== 13) {
        errors.rfc = `El RFC debe tener exactamente 12 caracteres (Persona Moral) o 13 (Persona Física). Se recibieron ${cleanRfc.length} caracteres.`;
      } else {
        const isMoral = cleanRfc.length === 12;
        const regex = isMoral
          ? /^[A-ZÑ&]{3}([0-9]{2})(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[A-Z0-9]{3}$/
          : /^[A-ZÑ&]{4}([0-9]{2})(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[A-Z0-9]{3}$/;
        const match = cleanRfc.match(regex);
        if (!match) {
          errors.rfc = "Estructura de RFC inválida. Debe contener letras iniciales válidas, fecha en formato AAMMDD (año, mes 01-12, día 01-31) y homoclave de 3 caracteres.";
        } else {
          const month = parseInt(match[2], 10);
          const day = parseInt(match[3], 10);
          if (month === 2 && day > 29) {
            errors.rfc = "Fecha inválida para febrero en el RFC.";
          } else if ([4, 6, 9, 11].includes(month) && day === 31) {
            errors.rfc = "El mes indicado en el RFC solo cuenta con 30 días.";
          }
        }
      }
    }

    const isGenericRfc = cleanRfc === "XAXX010101000" || cleanRfc === "XEXX010101000";
    const isPersonaMoral = !isGenericRfc && cleanRfc.length === 12;
    const isPersonaFisica = !isGenericRfc && cleanRfc.length === 13;

    // 2. Validación de Razón Social / Nombre
    const cleanRazonSocial = typeof razon_social === "string" ? razon_social.trim() : "";
    if (!cleanRazonSocial) {
      errors.razon_social = "El nombre o razón social es obligatorio.";
    } else if (cleanRazonSocial.length < 2 || cleanRazonSocial.length > 300) {
      errors.razon_social = "La razón social debe tener entre 2 y 300 caracteres.";
    }

    // 3. Validación de Código Postal
    const cleanCp = typeof codigo_postal === "string" ? codigo_postal.trim() : String(codigo_postal || "").trim();
    const cpRegex = /^[0-9]{5}$/;
    if (!cleanCp) {
      errors.codigo_postal = "El código postal fiscal es obligatorio.";
    } else if (!cpRegex.test(cleanCp)) {
      errors.codigo_postal = "El código postal debe contener exactamente 5 dígitos numéricos.";
    }

    // 4. Validación de Régimen Fiscal contra catálogo oficial
    const cleanRegimen = typeof regimen_fiscal === "string" ? regimen_fiscal.trim() : String(regimen_fiscal || "").trim();
    if (!cleanRegimen) {
      errors.regimen_fiscal = "La clave de régimen fiscal es obligatoria.";
    } else if (!REGIMENES_FISCALES[cleanRegimen]) {
      errors.regimen_fiscal = `El régimen fiscal '${cleanRegimen}' no es válido según el catálogo oficial SAT CFDI 4.0.`;
    } else {
      // Validar compatibilidad básica persona física vs persona moral
      const catalogInfo = REGIMENES_FISCALES[cleanRegimen];
      if (isPersonaMoral && !catalogInfo.moral) {
        errors.regimen_fiscal = `El régimen '${cleanRegimen}' es exclusivo para Personas Físicas.`;
      } else if (isPersonaFisica && !catalogInfo.fisica) {
        errors.regimen_fiscal = `El régimen '${cleanRegimen}' es exclusivo para Personas Morales.`;
      }
    }

    // 5. Validación de Uso de CFDI contra catálogo oficial SAT CFDI 4.0 (incluyendo matriz Régimen <-> Uso y tipo Ingreso)
    const cleanUso = typeof uso_cfdi === "string" ? uso_cfdi.trim().toUpperCase() : "";
    const tipoComprobante =
      typeof body.tipo_comprobante === "string" && body.tipo_comprobante.trim()
        ? body.tipo_comprobante.trim().toUpperCase()
        : "I";

    if (!cleanUso) {
      errors.uso_cfdi = "La clave de uso de CFDI es obligatoria.";
    } else if (!USOS_CFDI[cleanUso]) {
      errors.uso_cfdi = `El uso de CFDI '${cleanUso}' no es válido según el catálogo oficial SAT CFDI 4.0.`;
    } else {
      const catalogInfo = USOS_CFDI[cleanUso];
      if (Array.isArray(catalogInfo.tiposComprobante) && !catalogInfo.tiposComprobante.includes(tipoComprobante)) {
        if (cleanUso === "CP01") {
          errors.uso_cfdi = "La clave CP01 (Pagos) es exclusiva para CFDI tipo P y no puede utilizarse en facturas de ingreso.";
        } else if (cleanUso === "CN01") {
          errors.uso_cfdi = "La clave CN01 (Nómina) es exclusiva para CFDI tipo N y no puede utilizarse en facturas de ingreso.";
        } else {
          errors.uso_cfdi = `El uso de CFDI '${cleanUso}' no aplica para comprobantes tipo '${tipoComprobante}'.`;
        }
      } else if (isPersonaMoral && !catalogInfo.moral) {
        errors.uso_cfdi = `El uso de CFDI '${cleanUso}' solo aplica para Personas Físicas según el SAT.`;
      } else if (isPersonaFisica && !catalogInfo.fisica) {
        errors.uso_cfdi = `El uso de CFDI '${cleanUso}' solo aplica para Personas Morales según el SAT.`;
      } else if (cleanRegimen && REGIMENES_FISCALES[cleanRegimen] && !catalogInfo.regimenesReceptor.includes(cleanRegimen)) {
        errors.uso_cfdi = `El uso de CFDI '${cleanUso} - ${catalogInfo.descripcion}' no es compatible con el régimen fiscal '${cleanRegimen} - ${REGIMENES_FISCALES[cleanRegimen].descripcion}' según el SAT.`;
      }
    }

    // 6. Validación de Correo (opcional pero con formato correcto si se proporciona)
    const cleanCorreo = typeof correo === "string" ? correo.trim().toLowerCase() : null;
    if (cleanCorreo) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanCorreo)) {
        errors.correo = "El formato de correo electrónico no es válido.";
      }
    }

    // 7. Observaciones (opcional) y metadatos de invitación
    const cleanObservaciones = typeof observaciones === "string" ? observaciones.trim().slice(0, 1000) : null;
    const cleanServicioToken = typeof servicio_token === "string" && servicio_token.trim() ? servicio_token.trim().slice(0, 64) : null;
    const isInvitacion = Boolean(invitacion) || Boolean(cleanServicioToken);

    // Si existen errores de validación, retornar 422 Unprocessable Entity
    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0] || "Datos de solicitud inválidos.";
      return new Response(
        JSON.stringify({
          success: false,
          error: firstError,
          details: errors,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 8. Inicializar cliente Supabase con Service Role Key (para inserción segura que respeta RLS)
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error("Faltan variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
      return new Response(
        JSON.stringify({ success: false, error: "Error interno de configuración del servidor." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // 9. Guardar solicitud en la base de datos
    // Nota: El folio es asignado automáticamente por el trigger de Postgres trg_set_solicitud_factura_folio
    const { data: record, error: dbError } = await supabaseAdmin
      .from("solicitudes_factura")
      .insert({
        rfc: cleanRfc,
        razon_social: cleanRazonSocial,
        codigo_postal: cleanCp,
        regimen_fiscal: cleanRegimen,
        uso_cfdi: cleanUso,
        correo: cleanCorreo,
        observaciones: cleanObservaciones,
        invitacion: isInvitacion,
        servicio_token: cleanServicioToken,
        estado: "pendiente",
        email_status: "pendiente",
      })
      .select("id, folio, rfc, razon_social, codigo_postal, regimen_fiscal, uso_cfdi, correo, observaciones, invitacion, servicio_token, estado, email_status, created_at")
      .single();

    if (dbError) {
      console.error("Error al insertar solicitud en base de datos:", dbError);
      return new Response(
        JSON.stringify({ success: false, error: "No se pudo registrar la solicitud: " + dbError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 10. Envío de correos vía Resend (Notificación al Administrador + Acuse al Cliente)
    let emailStatus = "pendiente";
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const adminRecipient =
      Deno.env.get("FACTURACION_RECIPIENT_EMAIL") ||
      Deno.env.get("COTIZACIONES_RECIPIENT_EMAIL") ||
      Deno.env.get("NOTIFICATION_EMAIL");

    if (resendApiKey) {
      // 10.1 Notificación al Administrador (A MÍ) con todos los datos fiscales ingresados
      if (adminRecipient) {
        try {
          await sendAdminInvoiceNotificationEmail(resendApiKey, adminRecipient, {
            folio: record.folio,
            rfc: record.rfc,
            razon_social: record.razon_social,
            codigo_postal: record.codigo_postal,
            regimen_fiscal: record.regimen_fiscal,
            uso_cfdi: record.uso_cfdi,
            correo: cleanCorreo,
            observaciones: cleanObservaciones,
            created_at: record.created_at,
          });
          emailStatus = "enviado";
          console.log(`Notificación de solicitud de factura enviada al administrador (${adminRecipient}) vía Resend.`);
        } catch (adminMailErr: any) {
          console.error("Error al notificar al administrador vía Resend:", adminMailErr.message);
          emailStatus = "error";
        }
      } else {
        console.warn("AVISO: FACTURACION_RECIPIENT_EMAIL no configurado en los secrets de Supabase.");
      }

      // 10.2 Acuse formal al Cliente (si introdujo su correo)
      if (cleanCorreo) {
        try {
          await sendClientConfirmationEmail(resendApiKey, {
            folio: record.folio,
            rfc: record.rfc,
            razon_social: record.razon_social,
            codigo_postal: record.codigo_postal,
            correo: cleanCorreo,
            regimen_fiscal: record.regimen_fiscal,
            uso_cfdi: record.uso_cfdi,
          });
          console.log(`Acuse de recibo de factura enviado al cliente (${cleanCorreo}) vía Resend.`);
        } catch (clientMailErr: any) {
          console.error("Error al enviar acuse de factura al cliente vía Resend:", clientMailErr.message);
        }
      }

      // Actualizar estado de correo en la base de datos
      await supabaseAdmin
        .from("solicitudes_factura")
        .update({
          email_status: emailStatus,
          email_sent_at: emailStatus === "enviado" ? new Date().toISOString() : null,
        })
        .eq("id", record.id);
    }

    // 11. Respuesta exitosa
    return new Response(
      JSON.stringify({
        success: true,
        message: "Solicitud de facturación registrada con éxito.",
        data: {
          id: record.id,
          folio: record.folio,
          rfc: record.rfc,
          razon_social: record.razon_social,
          estado: record.estado,
          email_status: emailStatus,
          created_at: record.created_at,
        },
      }),
      { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err: any) {
    console.error("Error no controlado en solicitar-factura:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Ocurrió un error inesperado al procesar la solicitud." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

