import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface EnviarFacturaPayload {
  clienteEmail: string;
  nombreCliente: string;
  folio: string;
  pdfBase64: string;
  xmlBase64: string;
  enviarCopiaOculta?: boolean;
  emisor?: string;
  concepto?: string;
  monto?: number | string;
  moneda?: string;
  logoUrl?: string;
}

interface InvoiceDetails {
  emisor: string;
  concepto: string;
  montoDisplay: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FROM_ADDRESS = "Facturación CUBI Servicios <facturacion@cubiservicios.lat>";
const REPLY_TO_ADDRESS = "facturacion@cubiservicios.lat";
const BCC_ADDRESS = "facturacion@cubiservicios.lat";
const DEFAULT_LOGO_URL =
  Deno.env.get("EMAIL_LOGO_URL") || "https://cubiservicios.lat/LogoEmpresa.png";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

function sanitizeFolioForFilename(folio: string): string {
  return folio.trim().replace(/[\\/:*?"<>|\s]+/g, "_");
}

function stripDataUrlPrefix(base64: string): string {
  const trimmed = base64.trim();
  const commaIndex = trimmed.indexOf(",");
  if (trimmed.startsWith("data:") && commaIndex !== -1) {
    return trimmed.slice(commaIndex + 1).trim();
  }
  return trimmed;
}

function formatMoneyAmount(
  rawAmount: number | string | undefined | null,
  moneda = "MXN"
): string {
  if (rawAmount === undefined || rawAmount === null || rawAmount === "") {
    return "No especificado";
  }
  const numeric =
    typeof rawAmount === "number"
      ? rawAmount
      : Number(String(rawAmount).replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(numeric)) {
    return String(rawAmount).trim();
  }
  const formatted = numeric.toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const currency = (moneda || "MXN").trim().toUpperCase();
  return `$${formatted} ${currency}`;
}

function decodeBase64ToUtf8(base64: string): string {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return "";
  }
}

function extractAttrFromTag(tagContent: string, attrName: string): string {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const match = tagContent.match(regex);
  if (!match) return "";
  return decodeXmlEntities(match[1] ?? match[2] ?? "");
}

function extractDetailsFromXml(xmlBase64: string): {
  emisor: string;
  concepto: string;
  monto: string;
  moneda: string;
} {
  const xmlText = decodeBase64ToUtf8(xmlBase64);
  if (!xmlText) {
    return { emisor: "", concepto: "", monto: "", moneda: "MXN" };
  }

  // Comprobante: Total y Moneda
  const comprobanteMatch = xmlText.match(/<(?:[a-zA-Z0-9_-]+:)?Comprobante\b([^>]*)>/i);
  const comprobanteAttrs = comprobanteMatch ? comprobanteMatch[1] : "";
  const monto = extractAttrFromTag(comprobanteAttrs, "Total");
  const moneda = extractAttrFromTag(comprobanteAttrs, "Moneda") || "MXN";

  // Emisor: Nombre (o Rfc como respaldo)
  const emisorMatch = xmlText.match(/<(?:[a-zA-Z0-9_-]+:)?Emisor\b([^>]*)\/?>/i);
  const emisorAttrs = emisorMatch ? emisorMatch[1] : "";
  const emisor =
    extractAttrFromTag(emisorAttrs, "Nombre") ||
    extractAttrFromTag(emisorAttrs, "Rfc");

  // Conceptos: Descripcion
  const conceptoRegex = /<(?:[a-zA-Z0-9_-]+:)?Concepto\b([^>]*)\/?>/gi;
  const descripciones: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = conceptoRegex.exec(xmlText)) !== null) {
    const desc = extractAttrFromTag(match[1], "Descripcion");
    if (desc) descripciones.push(desc);
  }

  let concepto = "";
  if (descripciones.length === 1) {
    concepto = descripciones[0];
  } else if (descripciones.length > 1) {
    concepto = `${descripciones[0]} (+${descripciones.length - 1} concepto${
      descripciones.length - 1 === 1 ? "" : "s"
    } más)`;
  }

  return { emisor, concepto, monto, moneda };
}

function buildInvoiceEmailHtml(
  nombreCliente: string,
  folio: string,
  details: InvoiceDetails,
  logoUrl: string
): string {
  const safeName = escapeHtml(nombreCliente);
  const safeFolio = escapeHtml(sanitizeFolioForFilename(folio));
  const safeEmisor = escapeHtml(details.emisor || "CUBI Servicios");
  const safeConcepto = escapeHtml(details.concepto || "Servicios facturados");
  const safeMonto = escapeHtml(details.montoDisplay || "No especificado");
  const safeLogoUrl = escapeHtml(logoUrl || DEFAULT_LOGO_URL);
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Factura CFDI 4.0 · CUBI Servicios</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:32px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 6px 24px rgba(15,42,71,0.08);">
          <!-- Encabezado con Logotipo CUBI Servicios -->
          <tr>
            <td style="background:linear-gradient(135deg,#0F2A47 0%,#1982C4 100%);padding:28px 28px 26px;text-align:center;">
              <div style="display:inline-block;padding:5px 14px;border-radius:9999px;background-color:rgba(255,255,255,0.14);color:#e0f2fe;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:16px;">
                Comprobante Fiscal Digital &middot; CFDI 4.0
              </div>
              <div style="margin:0 auto 14px;text-align:center;">
                <div style="display:inline-block;background-color:#ffffff;border-radius:12px;padding:10px 22px;box-shadow:0 4px 14px rgba(0,0,0,0.16);">
                  <img src="${safeLogoUrl}" alt="CUBI Servicios" width="180" style="display:block;max-width:180px;height:auto;border:0;outline:none;text-decoration:none;" />
                </div>
              </div>
              <p style="margin:0;color:#bae6fd;font-size:13px;font-weight:500;">
                Acayucan, Veracruz &middot; cubiservicios.lat
              </p>
            </td>
          </tr>

          <!-- Cuerpo principal -->
          <tr>
            <td style="padding:32px 28px 24px;">
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1e293b;">
                Estimado(a) <strong style="color:#0F2A47;">${safeName}</strong>,
              </p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.65;color:#475569;">
                Le hacemos entrega de su factura electrónica (<strong>CFDI 4.0</strong>) emitida por <strong>CUBI Servicios</strong>. En este correo encontrará adjuntos tanto la representación impresa en formato <strong>PDF</strong> como el archivo fiscal original en formato <strong>XML</strong>.
              </p>

              <!-- Caja de DETALLES DE LA FACTURA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #1982C4;border-radius:10px;margin-bottom:24px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#1982C4;margin-bottom:14px;">
                      DETALLES DE LA FACTURA
                    </div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td valign="top" style="padding:7px 12px 7px 0;font-size:12px;font-weight:600;color:#64748b;width:110px;border-bottom:1px solid #e2e8f0;">
                          Emisor
                        </td>
                        <td valign="top" style="padding:7px 0;font-size:13px;font-weight:700;color:#0F2A47;text-align:right;border-bottom:1px solid #e2e8f0;">
                          ${safeEmisor}
                        </td>
                      </tr>
                      <tr>
                        <td valign="top" style="padding:8px 12px 8px 0;font-size:12px;font-weight:600;color:#64748b;width:110px;border-bottom:1px solid #e2e8f0;">
                          Concepto
                        </td>
                        <td valign="top" style="padding:8px 0;font-size:13px;font-weight:600;color:#1e293b;text-align:right;line-height:1.45;border-bottom:1px solid #e2e8f0;">
                          ${safeConcepto}
                        </td>
                      </tr>
                      <tr>
                        <td valign="middle" style="padding:10px 12px 2px 0;font-size:12px;font-weight:600;color:#64748b;width:110px;">
                          Monto
                        </td>
                        <td valign="middle" style="padding:10px 0 2px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:17px;font-weight:800;color:#0F2A47;text-align:right;">
                          ${safeMonto}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Archivos adjuntos -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;margin-bottom:24px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <div style="font-size:12px;font-weight:700;color:#0F2A47;margin-bottom:8px;">
                      Archivos adjuntos en este correo:
                    </div>
                    <div style="font-size:13px;color:#1e3a5f;line-height:1.7;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;">
                      &bull; Factura_${safeFolio}.pdf<br />
                      &bull; Factura_${safeFolio}.xml
                    </div>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#64748b;">
                Le recomendamos conservar ambos archivos para sus registros contables y fiscales. Si requiere alguna aclaración o asistencia respecto a este comprobante, puede responder directamente a este correo o escribirnos a
                <a href="mailto:facturacion@cubiservicios.lat" style="color:#1982C4;font-weight:600;text-decoration:none;">facturacion@cubiservicios.lat</a>.
              </p>
            </td>
          </tr>

          <!-- Pie de página -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 28px;text-align:center;">
              <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#0F2A47;">
                CUBI Servicios &middot; Facturación Electrónica
              </p>
              <p style="margin:0 0 6px;font-size:11px;color:#64748b;">
                Acayucan, Veracruz, México &middot;
                <a href="https://cubiservicios.lat" style="color:#1982C4;text-decoration:none;">cubiservicios.lat</a>
              </p>
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                &copy; ${year} CUBI Servicios. Todos los derechos reservados.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      {
        ok: false,
        error: "Método no permitido. Utiliza POST para enviar facturas.",
      },
      405
    );
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) {
    console.error("RESEND_API_KEY no está configurada en los secretos de Supabase.");
    return jsonResponse(
      {
        ok: false,
        error: "El servicio de correo no está configurado en el servidor (falta RESEND_API_KEY).",
      },
      500
    );
  }

  let payload: Partial<EnviarFacturaPayload>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(
      {
        ok: false,
        error: "El cuerpo de la petición no es un JSON válido.",
      },
      400
    );
  }

  const clienteEmail = typeof payload.clienteEmail === "string" ? payload.clienteEmail.trim() : "";
  const nombreCliente = typeof payload.nombreCliente === "string" ? payload.nombreCliente.trim() : "";
  const folio = typeof payload.folio === "string" ? payload.folio.trim() : "";
  const pdfBase64Raw = typeof payload.pdfBase64 === "string" ? payload.pdfBase64 : "";
  const xmlBase64Raw = typeof payload.xmlBase64 === "string" ? payload.xmlBase64 : "";
  const enviarCopiaOculta = Boolean(payload.enviarCopiaOculta);

  const missingFields: string[] = [];
  if (!clienteEmail) missingFields.push("clienteEmail");
  if (!nombreCliente) missingFields.push("nombreCliente");
  if (!folio) missingFields.push("folio");
  if (!pdfBase64Raw.trim()) missingFields.push("pdfBase64");
  if (!xmlBase64Raw.trim()) missingFields.push("xmlBase64");

  if (missingFields.length > 0) {
    return jsonResponse(
      {
        ok: false,
        error: `Faltan campos obligatorios: ${missingFields.join(", ")}.`,
      },
      400
    );
  }

  if (!EMAIL_REGEX.test(clienteEmail)) {
    return jsonResponse(
      {
        ok: false,
        error: "El correo electrónico del cliente no tiene un formato válido.",
      },
      400
    );
  }

  const pdfBase64 = stripDataUrlPrefix(pdfBase64Raw);
  const xmlBase64 = stripDataUrlPrefix(xmlBase64Raw);

  if (!pdfBase64 || !xmlBase64) {
    return jsonResponse(
      {
        ok: false,
        error: "Los archivos PDF y XML en Base64 no pueden estar vacíos.",
      },
      400
    );
  }

  // Extraer respaldo automático desde el XML del CFDI si algún detalle no llegó en el JSON
  const xmlDetails = extractDetailsFromXml(xmlBase64);
  const emisor =
    (typeof payload.emisor === "string" && payload.emisor.trim()) ||
    xmlDetails.emisor ||
    "CUBI Servicios";
  const concepto =
    (typeof payload.concepto === "string" && payload.concepto.trim()) ||
    xmlDetails.concepto ||
    "Servicios facturados";
  const moneda =
    (typeof payload.moneda === "string" && payload.moneda.trim()) ||
    xmlDetails.moneda ||
    "MXN";
  const rawMonto =
    payload.monto !== undefined && payload.monto !== null && String(payload.monto).trim() !== ""
      ? payload.monto
      : xmlDetails.monto;
  const montoDisplay = formatMoneyAmount(rawMonto, moneda);

  const logoUrl =
    typeof payload.logoUrl === "string" && /^https:\/\/.+/i.test(payload.logoUrl.trim())
      ? payload.logoUrl.trim()
      : DEFAULT_LOGO_URL;

  const safeFolio = sanitizeFolioForFilename(folio);

  const resendBody: Record<string, unknown> = {
    from: FROM_ADDRESS,
    to: [clienteEmail],
    reply_to: REPLY_TO_ADDRESS,
    subject: `Factura CFDI 4.0 · Folio ${folio} — CUBI Servicios`,
    html: buildInvoiceEmailHtml(
      nombreCliente,
      folio,
      { emisor, concepto, montoDisplay },
      logoUrl
    ),
    attachments: [
      {
        filename: `Factura_${safeFolio}.pdf`,
        content: pdfBase64,
      },
      {
        filename: `Factura_${safeFolio}.xml`,
        content: xmlBase64,
      },
    ],
  };

  if (enviarCopiaOculta) {
    resendBody.bcc = [BCC_ADDRESS];
  }

  try {
    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(resendBody),
    });

    const responseText = await resendResponse.text();
    let resendData: Record<string, unknown> | null = null;
    try {
      resendData = responseText ? JSON.parse(responseText) : null;
    } catch {
      resendData = null;
    }

    if (!resendResponse.ok) {
      const resendMessage =
        (resendData && typeof resendData.message === "string" && resendData.message) ||
        (resendData && typeof resendData.error === "string" && resendData.error) ||
        responseText ||
        `HTTP ${resendResponse.status}`;

      console.error("Error de Resend API:", resendResponse.status, resendMessage);
      return jsonResponse(
        {
          ok: false,
          error: `Error al enviar el correo mediante Resend: ${resendMessage}`,
          status: resendResponse.status,
        },
        502
      );
    }

    return jsonResponse(
      {
        ok: true,
        id: resendData?.id ?? null,
        message: `Factura ${folio} enviada correctamente a ${clienteEmail}.`,
      },
      200
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido de red";
    console.error("Excepción al invocar Resend:", message);
    return jsonResponse(
      {
        ok: false,
        error: `No se pudo conectar con el servicio de correo: ${message}`,
      },
      500
    );
  }
});
