import { supabase } from '../../utils/supabase';

const CFDI_BUCKET = 'facturas-archivos';

export interface EnviarFacturaPayload {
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

export interface EnviarFacturaParams {
  clienteEmail: string;
  nombreCliente: string;
  folio: string;
  pdfFile?: File | null;
  xmlFile?: File | null;
  pdfBase64?: string;
  xmlBase64?: string;
  enviarCopiaOculta?: boolean;
  emisor?: string;
  concepto?: string;
  monto?: number | string;
  moneda?: string;
  logoUrl?: string;
}

export interface EnviarFacturaResult {
  ok: boolean;
  id: string | null;
  message: string;
}

/**
 * Convierte un objeto File (o Blob) a una cadena Base64 pura,
 * eliminando el prefijo `data:...;base64,`.
 */
export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No se proporcionó un archivo válido para convertir a Base64.'));
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('No fue posible leer el contenido del archivo.'));
        return;
      }

      const commaIndex = reader.result.indexOf(',');
      const pureBase64 =
        commaIndex !== -1 ? reader.result.slice(commaIndex + 1).trim() : reader.result.trim();

      if (!pureBase64) {
        reject(new Error('El archivo seleccionado está vacío.'));
        return;
      }

      resolve(pureBase64);
    };

    reader.onerror = () => {
      reject(new Error('Error al leer el archivo desde el navegador.'));
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Descarga un archivo del bucket de almacenamiento de Supabase y lo devuelve como File.
 */
export async function downloadCfdiStorageAsFile(
  storagePath: string,
  filename: string,
  mimeType: string,
  bucket: string = CFDI_BUCKET
): Promise<File> {
  if (!supabase) {
    throw new Error('El cliente de Supabase no está configurado.');
  }
  if (!storagePath) {
    throw new Error('Ruta de archivo no disponible en almacenamiento.');
  }

  const { data, error } = await supabase.storage.from(bucket).download(storagePath);
  if (error || !data) {
    throw new Error(
      `No se pudo descargar ${filename} desde el almacenamiento: ${error?.message || 'Archivo no encontrado'}`
    );
  }

  return new File([data], filename, { type: mimeType || data.type });
}

/**
 * Extrae el mensaje de error más descriptivo devuelto por Supabase Functions.
 */
async function extractFunctionErrorMessage(error: unknown): Promise<string> {
  if (!error) return 'Error desconocido al enviar la factura.';

  const errObj = error as {
    message?: string;
    context?: Response | { error?: string };
  };

  if (errObj.context && typeof (errObj.context as Response).text === 'function') {
    try {
      const responseClone =
        typeof (errObj.context as Response).clone === 'function'
          ? (errObj.context as Response).clone()
          : (errObj.context as Response);
      const rawText = await responseClone.text();
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as { error?: string; message?: string };
          if (parsed.error) return parsed.error;
          if (parsed.message) return parsed.message;
        } catch {
          return rawText;
        }
      }
    } catch {
      // Continuar con el mensaje por defecto del error
    }
  }

  if (errObj.message) {
    return errObj.message;
  }

  return 'No se pudo completar el envío de la factura por correo.';
}

/**
 * Envía una factura CFDI 4.0 (PDF y XML) por correo electrónico invocando
 * la Supabase Edge Function `enviar-factura`.
 */
export async function enviarFacturaPorCorreo(
  params: EnviarFacturaParams
): Promise<EnviarFacturaResult> {
  if (!supabase) {
    throw new Error('El cliente de Supabase no está configurado. Verifica las variables de entorno.');
  }

  const clienteEmail = params.clienteEmail.trim();
  const nombreCliente = params.nombreCliente.trim();
  const folio = params.folio.trim();

  if (!clienteEmail) {
    throw new Error('Ingresa el correo electrónico del cliente.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clienteEmail)) {
    throw new Error('El correo electrónico del cliente no tiene un formato válido.');
  }
  if (!nombreCliente) {
    throw new Error('Ingresa el nombre o razón social del cliente.');
  }
  if (!folio) {
    throw new Error('Ingresa el folio de la factura.');
  }

  let pdfBase64 = params.pdfBase64?.trim() || '';
  let xmlBase64 = params.xmlBase64?.trim() || '';

  if (!pdfBase64 && params.pdfFile) {
    pdfBase64 = await fileToBase64(params.pdfFile);
  }
  if (!xmlBase64 && params.xmlFile) {
    xmlBase64 = await fileToBase64(params.xmlFile);
  }

  if (!pdfBase64) {
    throw new Error('Debes adjuntar el archivo PDF de la factura.');
  }
  if (!xmlBase64) {
    throw new Error('Debes adjuntar el archivo XML del CFDI.');
  }

  const body: EnviarFacturaPayload = {
    clienteEmail,
    nombreCliente,
    folio,
    pdfBase64,
    xmlBase64,
    enviarCopiaOculta: Boolean(params.enviarCopiaOculta),
    ...(params.emisor ? { emisor: params.emisor.trim() } : {}),
    ...(params.concepto ? { concepto: params.concepto.trim() } : {}),
    ...(params.monto !== undefined && params.monto !== null && String(params.monto).trim() !== ''
      ? { monto: params.monto }
      : {}),
    ...(params.moneda ? { moneda: params.moneda.trim() } : {}),
    ...(params.logoUrl ? { logoUrl: params.logoUrl.trim() } : {}),
  };

  const { data, error } = await supabase.functions.invoke<
    Partial<EnviarFacturaResult> & { error?: string }
  >('enviar-factura', {
    body,
  });

  if (error) {
    const detailedMessage = await extractFunctionErrorMessage(error);
    throw new Error(detailedMessage);
  }

  if (!data || data.ok === false) {
    throw new Error(data?.error || 'El servidor no confirmó el envío del correo.');
  }

  return {
    ok: true,
    id: data.id ?? null,
    message: data.message || `Factura ${folio} enviada correctamente a ${clienteEmail}.`,
  };
}
