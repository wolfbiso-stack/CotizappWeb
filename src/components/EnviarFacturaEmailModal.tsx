import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Mail,
  Send,
  FileText,
  FileCode2,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  User,
  Hash,
  CopyCheck,
} from 'lucide-react';
import {
  downloadCfdiStorageAsFile,
  enviarFacturaPorCorreo,
  type EnviarFacturaResult,
} from '../services/facturacionEmailService';

export interface CfdiRecordForEmail {
  id?: string | number;
  uuid?: string;
  factura_numero?: string | null;
  serie?: string | null;
  folio?: string | null;
  nombre_emisor?: string | null;
  nombre_receptor?: string | null;
  cliente_nombre_asociado?: string | null;
  total?: number | string | null;
  moneda?: string | null;
  datos_normalizados?: {
    conceptos?: Array<{ descripcion?: string }>;
  } | null;
  pdf_path?: string | null;
  pdf_filename?: string | null;
  xml_path?: string | null;
  xml_filename?: string | null;
}

interface EnviarFacturaEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  darkMode?: boolean;
  cfdiRecord?: CfdiRecordForEmail | null;
  initialEmail?: string;
  onSuccess?: (result: EnviarFacturaResult) => void;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveFolioFromRecord(record?: CfdiRecordForEmail | null): string {
  if (!record) return '';
  if (record.factura_numero && record.factura_numero.trim()) {
    return record.factura_numero.trim();
  }
  const serieFolio = [record.serie, record.folio].filter(Boolean).join('-').trim();
  if (serieFolio) return serieFolio;
  if (record.uuid) return record.uuid.slice(0, 8).toUpperCase();
  return '';
}

function resolveConceptoFromRecord(record?: CfdiRecordForEmail | null): string {
  const conceptos = record?.datos_normalizados?.conceptos;
  if (!Array.isArray(conceptos) || conceptos.length === 0) return '';
  const descripciones = conceptos
    .map((c) => (c?.descripcion ? String(c.descripcion).trim() : ''))
    .filter(Boolean);
  if (descripciones.length === 0) return '';
  if (descripciones.length === 1) return descripciones[0];
  const extra = descripciones.length - 1;
  return `${descripciones[0]} (+${extra} concepto${extra === 1 ? '' : 's'} más)`;
}

const EnviarFacturaEmailModal: React.FC<EnviarFacturaEmailModalProps> = ({
  isOpen,
  onClose,
  darkMode = false,
  cfdiRecord = null,
  initialEmail = '',
  onSuccess,
}) => {
  const isDark = darkMode;
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const xmlInputRef = useRef<HTMLInputElement | null>(null);

  const [clienteEmail, setClienteEmail] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [folio, setFolio] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [enviarCopiaOculta, setEnviarCopiaOculta] = useState(true);

  const [loadingFiles, setLoadingFiles] = useState(false);
  const [filesLoadWarning, setFilesLoadWarning] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<EnviarFacturaResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    const resolvedFolio = resolveFolioFromRecord(cfdiRecord);
    const resolvedName =
      cfdiRecord?.nombre_receptor?.trim() ||
      cfdiRecord?.cliente_nombre_asociado?.trim() ||
      '';

    setClienteEmail(initialEmail?.trim() || '');
    setNombreCliente(resolvedName);
    setFolio(resolvedFolio);
    setPdfFile(null);
    setXmlFile(null);
    setEnviarCopiaOculta(true);
    setErrorMessage(null);
    setSuccessResult(null);
    setFilesLoadWarning(null);

    const preloadStoredFiles = async () => {
      if (!cfdiRecord?.pdf_path && !cfdiRecord?.xml_path) return;
      setLoadingFiles(true);

      const warnings: string[] = [];

      const [pdfOutcome, xmlOutcome] = await Promise.allSettled([
        cfdiRecord.pdf_path
          ? downloadCfdiStorageAsFile(
              cfdiRecord.pdf_path,
              cfdiRecord.pdf_filename || `Factura_${resolvedFolio || 'CFDI'}.pdf`,
              'application/pdf'
            )
          : Promise.resolve(null),
        cfdiRecord.xml_path
          ? downloadCfdiStorageAsFile(
              cfdiRecord.xml_path,
              cfdiRecord.xml_filename || `Factura_${resolvedFolio || 'CFDI'}.xml`,
              'application/xml'
            )
          : Promise.resolve(null),
      ]);

      if (cancelled) return;

      if (pdfOutcome.status === 'fulfilled' && pdfOutcome.value) {
        setPdfFile(pdfOutcome.value);
      } else if (cfdiRecord.pdf_path) {
        warnings.push('No se pudo precargar el PDF almacenado; puedes seleccionarlo manualmente.');
      }

      if (xmlOutcome.status === 'fulfilled' && xmlOutcome.value) {
        setXmlFile(xmlOutcome.value);
      } else if (cfdiRecord.xml_path) {
        warnings.push('No se pudo precargar el XML almacenado; puedes seleccionarlo manualmente.');
      }

      if (warnings.length > 0) {
        setFilesLoadWarning(warnings.join(' '));
      }

      setLoadingFiles(false);
    };

    preloadStoredFiles();

    return () => {
      cancelled = true;
    };
  }, [isOpen, cfdiRecord, initialEmail]);

  if (!isOpen) return null;

  const handlePdfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMessage('Por favor selecciona un archivo con extensión .pdf válido.');
      return;
    }
    setErrorMessage(null);
    setPdfFile(file);
  };

  const handleXmlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xml') && file.type !== 'text/xml' && file.type !== 'application/xml') {
      setErrorMessage('Por favor selecciona un archivo con extensión .xml válido.');
      return;
    }
    setErrorMessage(null);
    setXmlFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessResult(null);

    if (!clienteEmail.trim()) {
      setErrorMessage('Ingresa el correo electrónico del destinatario.');
      return;
    }
    if (!nombreCliente.trim()) {
      setErrorMessage('Ingresa el nombre o razón social del cliente.');
      return;
    }
    if (!folio.trim()) {
      setErrorMessage('Ingresa el folio de la factura.');
      return;
    }
    if (!pdfFile) {
      setErrorMessage('Adjunta el archivo PDF de la factura.');
      return;
    }
    if (!xmlFile) {
      setErrorMessage('Adjunta el archivo XML del CFDI.');
      return;
    }

    setSending(true);
    try {
      const result = await enviarFacturaPorCorreo({
        clienteEmail: clienteEmail.trim(),
        nombreCliente: nombreCliente.trim(),
        folio: folio.trim(),
        pdfFile,
        xmlFile,
        enviarCopiaOculta,
        emisor: cfdiRecord?.nombre_emisor?.trim() || undefined,
        concepto: resolveConceptoFromRecord(cfdiRecord) || undefined,
        monto: cfdiRecord?.total ?? undefined,
        moneda: cfdiRecord?.moneda?.trim() || undefined,
      });

      setSuccessResult(result);
      onSuccess?.(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Ocurrió un error inesperado al enviar la factura.';
      setErrorMessage(msg);
    } finally {
      setSending(false);
    }
  };

  const inputBaseClass = `w-full px-3.5 py-2.5 rounded-xl text-xs border transition-colors focus:outline-none focus:ring-2 focus:ring-[#1982C4] ${
    isDark
      ? 'bg-slate-800/80 border-slate-700 text-white placeholder-slate-500'
      : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'
  }`;

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={() => {
        if (!sending) onClose();
      }}
    >
      <div
        className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#0F2A47] text-white flex items-center justify-center shadow-sm flex-shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black tracking-tight truncate">
                Enviar factura CFDI por correo
              </h3>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Remitente: facturacion@cubiservicios.lat
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors disabled:opacity-40 ${
              isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-500'
            }`}
            aria-label="Cerrar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Alerta de éxito */}
          {successResult && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5 text-emerald-500" />
              <div className="space-y-1">
                <p className="font-bold text-sm">Factura enviada correctamente</p>
                <p>{successResult.message}</p>
                {successResult.id && (
                  <p className="font-mono text-[10px] opacity-75">ID envío: {successResult.id}</p>
                )}
              </div>
            </div>
          )}

          {/* Alerta de error */}
          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Aviso de precarga */}
          {filesLoadWarning && !errorMessage && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-500" />
              <span>{filesLoadWarning}</span>
            </div>
          )}

          {/* Correo del cliente */}
          <div>
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
              <Mail className="w-3.5 h-3.5 text-[#1982C4]" />
              Correo del cliente *
            </label>
            <input
              type="email"
              required
              disabled={sending}
              value={clienteEmail}
              onChange={(e) => setClienteEmail(e.target.value)}
              placeholder="cliente@empresa.com"
              className={inputBaseClass}
              autoFocus
            />
          </div>

          {/* Nombre / Razón Social y Folio */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
                <User className="w-3.5 h-3.5 text-[#1982C4]" />
                Nombre / Razón social *
              </label>
              <input
                type="text"
                required
                disabled={sending}
                value={nombreCliente}
                onChange={(e) => setNombreCliente(e.target.value)}
                placeholder="Razón social del receptor"
                className={inputBaseClass}
              />
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
                <Hash className="w-3.5 h-3.5 text-[#1982C4]" />
                Folio *
              </label>
              <input
                type="text"
                required
                disabled={sending}
                value={folio}
                onChange={(e) => setFolio(e.target.value)}
                placeholder="F-2026-100"
                className={`${inputBaseClass} font-mono font-bold`}
              />
            </div>
          </div>

          {/* Adjuntos PDF y XML */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Archivos CFDI 4.0 adjuntos *
              </span>
              {loadingFiles && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#1982C4] font-semibold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Cargando archivos del CFDI...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Selector PDF */}
              <div
                className={`p-3 rounded-2xl border transition-colors ${
                  pdfFile
                    ? isDark
                      ? 'bg-rose-500/10 border-rose-500/30'
                      : 'bg-rose-50/70 border-rose-200'
                    : isDark
                    ? 'bg-slate-800/50 border-slate-700 border-dashed'
                    : 'bg-slate-50 border-slate-300 border-dashed'
                }`}
              >
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={handlePdfChange}
                />
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-500">
                    <FileText className="w-4 h-4" />
                    Archivo PDF
                  </span>
                  <button
                    type="button"
                    disabled={sending || loadingFiles}
                    onClick={() => pdfInputRef.current?.click()}
                    className={`text-[11px] font-bold px-2 py-1 rounded-lg transition-colors disabled:opacity-40 ${
                      isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {pdfFile ? 'Cambiar' : 'Seleccionar'}
                  </button>
                </div>
                {pdfFile ? (
                  <div className="text-[11px]">
                    <p
                      className={`font-semibold truncate ${
                        isDark ? 'text-slate-200' : 'text-slate-700'
                      }`}
                      title={pdfFile.name}
                    >
                      {pdfFile.name}
                    </p>
                    <p className="text-slate-400 text-[10px]">{formatFileSize(pdfFile.size)}</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={sending || loadingFiles}
                    onClick={() => pdfInputRef.current?.click()}
                    className="w-full py-2 text-[11px] text-slate-400 hover:text-rose-500 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Adjuntar .pdf
                  </button>
                )}
              </div>

              {/* Selector XML */}
              <div
                className={`p-3 rounded-2xl border transition-colors ${
                  xmlFile
                    ? isDark
                      ? 'bg-sky-500/10 border-sky-500/30'
                      : 'bg-sky-50/70 border-sky-200'
                    : isDark
                    ? 'bg-slate-800/50 border-slate-700 border-dashed'
                    : 'bg-slate-50 border-slate-300 border-dashed'
                }`}
              >
                <input
                  ref={xmlInputRef}
                  type="file"
                  accept=".xml,application/xml,text/xml"
                  className="hidden"
                  onChange={handleXmlChange}
                />
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-500">
                    <FileCode2 className="w-4 h-4" />
                    Archivo XML
                  </span>
                  <button
                    type="button"
                    disabled={sending || loadingFiles}
                    onClick={() => xmlInputRef.current?.click()}
                    className={`text-[11px] font-bold px-2 py-1 rounded-lg transition-colors disabled:opacity-40 ${
                      isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {xmlFile ? 'Cambiar' : 'Seleccionar'}
                  </button>
                </div>
                {xmlFile ? (
                  <div className="text-[11px]">
                    <p
                      className={`font-semibold truncate ${
                        isDark ? 'text-slate-200' : 'text-slate-700'
                      }`}
                      title={xmlFile.name}
                    >
                      {xmlFile.name}
                    </p>
                    <p className="text-slate-400 text-[10px]">{formatFileSize(xmlFile.size)}</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={sending || loadingFiles}
                    onClick={() => xmlInputRef.current?.click()}
                    className="w-full py-2 text-[11px] text-slate-400 hover:text-sky-500 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Adjuntar .xml
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Copia oculta BCC */}
          <label
            className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-colors ${
              isDark
                ? 'bg-slate-800/40 border-slate-700/80 hover:border-slate-600'
                : 'bg-slate-50 border-slate-200 hover:border-slate-300'
            }`}
          >
            <input
              type="checkbox"
              disabled={sending}
              checked={enviarCopiaOculta}
              onChange={(e) => setEnviarCopiaOculta(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1982C4] focus:ring-[#1982C4]"
            />
            <div className="text-xs leading-snug">
              <div className="font-bold flex items-center gap-1.5">
                <CopyCheck className="w-3.5 h-3.5 text-[#1982C4]" />
                Enviar copia oculta (BCC) a facturación
              </div>
              <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Envía respaldo automático a{' '}
                <span className="font-mono">facturacion@cubiservicios.lat</span>
              </p>
            </div>
          </label>

          {/* Footer acciones */}
          <div
            className={`flex items-center justify-end gap-2.5 pt-4 border-t ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors disabled:opacity-40 ${
                isDark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {successResult ? 'Cerrar' : 'Cancelar'}
            </button>

            <button
              type="submit"
              disabled={sending || loadingFiles || !pdfFile || !xmlFile}
              className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0F2A47] hover:bg-[#1982C4] text-white shadow-sm transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando factura...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{successResult ? 'Reenviar factura' : 'Enviar por correo'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EnviarFacturaEmailModal;
