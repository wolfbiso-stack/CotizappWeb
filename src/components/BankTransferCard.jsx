import React, { useState } from 'react';
import { Copy, Check, Landmark, MessageCircle, ShieldCheck } from 'lucide-react';

// Datos bancarios ficticios temporales — reemplazar con los datos reales
export const BANK_TRANSFER_INFO = {
    banco: 'Banorte',
    beneficiario: 'Juan Pérez García',
    clabe: '072 180 00123456789 0',
    cuenta: '0123456789',
};

function CopyIconButton({ value, rawValue, label }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
        const textToCopy = rawValue ?? value;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(textToCopy);
            } else {
                const input = document.createElement('textarea');
                input.value = textToCopy;
                input.style.position = 'fixed';
                input.style.opacity = '0';
                document.body.appendChild(input);
                input.select();
                document.execCommand('copy');
                document.body.removeChild(input);
            }
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch (err) {
            console.error('No se pudo copiar:', err);
        }
    };

    return (
        <button
            type="button"
            onClick={handleCopy}
            title={copied ? '¡Copiado!' : `Copiar ${label}`}
            aria-label={copied ? `${label} copiado` : `Copiar ${label}`}
            className={`inline-flex items-center justify-center p-1.5 rounded-md transition-colors shrink-0 ${
                copied
                    ? 'text-emerald-600 bg-emerald-50'
                    : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
            }`}
        >
            {copied ? (
                <Check className="w-4 h-4" aria-hidden="true" />
            ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
            )}
        </button>
    );
}

function buildConcepto(folio) {
    const year = new Date().getFullYear();
    if (folio == null || folio === '') return `COT-${year}-00`;
    const folioStr = String(folio).trim();
    if (/^COT-/i.test(folioStr)) return folioStr.toUpperCase();
    const padded = /^\d+$/.test(folioStr) ? folioStr.padStart(2, '0') : folioStr;
    return `COT-${year}-${padded}`;
}

export default function BankTransferCard({ folio, totalFormatted, onSendReceipt }) {
    const [logoError, setLogoError] = useState(false);
    const concepto = buildConcepto(folio);
    const clabeSinEspacios = BANK_TRANSFER_INFO.clabe.replace(/\s+/g, '');

    return (
        <section
            className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden text-left"
            aria-labelledby="transfer-info-title"
        >
            {/* Barra superior en rojo oficial Banorte */}
            <div className="h-1.5 w-full bg-[#EB0029]" />

            <div className="p-5 sm:p-6">
                {/* Encabezado */}
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                            <Landmark className="w-4 h-4 text-[#EB0029]" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <h3 id="transfer-info-title" className="text-base sm:text-lg font-bold text-slate-800 leading-tight">
                                Información para transferencia
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-500">
                                Pago vía SPEI o transferencia bancaria
                            </p>
                        </div>
                    </div>

                    <div className="shrink-0">
                        {!logoError ? (
                            <img
                                src="/logobanorte.png"
                                alt="Banorte"
                                className="h-7 sm:h-8 w-auto object-contain"
                                onError={() => setLogoError(true)}
                            />
                        ) : (
                            <span className="text-sm font-extrabold tracking-wider text-[#EB0029]">
                                BANORTE
                            </span>
                        )}
                    </div>
                </div>

                {/* Datos bancarios compactos */}
                <div className="mt-4 bg-slate-50/80 rounded-xl border border-slate-100 px-4 py-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {/* Beneficiario */}
                    <div className="sm:col-span-2">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Beneficiario
                        </span>
                        <div className="inline-flex items-center gap-1.5 mt-0.5 max-w-full">
                            <span className="text-sm sm:text-base font-bold text-slate-800 break-words">
                                {BANK_TRANSFER_INFO.beneficiario}
                            </span>
                            <CopyIconButton value={BANK_TRANSFER_INFO.beneficiario} label="beneficiario" />
                        </div>
                    </div>

                    {/* CLABE Interbancaria */}
                    <div className="sm:col-span-2">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#EB0029]/80">
                            CLABE Interbancaria (SPEI)
                        </span>
                        <div className="inline-flex items-center gap-1.5 mt-0.5 max-w-full">
                            <span className="text-base sm:text-lg font-mono font-bold text-slate-900 tracking-wider break-all">
                                {BANK_TRANSFER_INFO.clabe}
                            </span>
                            <CopyIconButton
                                value={BANK_TRANSFER_INFO.clabe}
                                rawValue={clabeSinEspacios}
                                label="CLABE interbancaria"
                            />
                        </div>
                    </div>

                    {/* Número de cuenta */}
                    <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Número de cuenta
                        </span>
                        <div className="inline-flex items-center gap-1.5 mt-0.5">
                            <span className="text-sm sm:text-base font-mono font-bold text-slate-800 tracking-wide">
                                {BANK_TRANSFER_INFO.cuenta}
                            </span>
                            <CopyIconButton value={BANK_TRANSFER_INFO.cuenta} label="número de cuenta" />
                        </div>
                    </div>

                    {/* Concepto */}
                    <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Concepto
                        </span>
                        <div className="inline-flex items-center gap-1.5 mt-0.5">
                            <span className="text-sm sm:text-base font-mono font-bold text-slate-800">
                                {concepto}
                            </span>
                            <CopyIconButton value={concepto} label="concepto" />
                        </div>
                    </div>
                </div>

                {/* Pie de tarjeta con total y botón de comprobante */}
                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                        <span>
                            {totalFormatted ? (
                                <>
                                    Total cotizado: <strong className="text-slate-800">{totalFormatted}</strong>. Envía tu comprobante al realizar el pago.
                                </>
                            ) : (
                                'Envía tu comprobante por WhatsApp al realizar el pago.'
                            )}
                        </span>
                    </div>

                    {onSendReceipt && (
                        <button
                            type="button"
                            onClick={onSendReceipt}
                            className="inline-flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20bd5a] text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors shadow-sm shrink-0"
                        >
                            <MessageCircle className="w-4 h-4" aria-hidden="true" />
                            Enviar comprobante
                        </button>
                    )}
                </div>
            </div>
        </section>
    );
}
