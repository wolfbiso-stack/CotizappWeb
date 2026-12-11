import React, { useState } from 'react';
import { Copy, Check, Landmark, MessageCircle, ShieldCheck } from 'lucide-react';

// Datos bancarios ficticios temporales — reemplazar con los datos reales
export const BANK_TRANSFER_INFO = {
    banco: 'Banorte',
    beneficiario: 'Juan Pérez García',
    clabe: '072 180 00123456789 0',
    cuenta: '0123456789',
};

function BanorteLogo({ className = 'h-7' }) {
    return (
        <svg
            viewBox="0 0 220 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
            role="img"
            aria-label="Banorte"
        >
            {/* Emblema estilizado Banorte */}
            <g fill="#EB0029">
                <path d="M22.5 5C13.4 5 6 11.4 6 19.3c0 4.5 2.4 8.5 6.2 11.1-1.2-2.2-1.8-4.7-1.8-7.4 0-7.4 5.9-13.4 13.4-13.4 3.4 0 6.5 1.2 8.9 3.3C30.4 8.1 26.8 5 22.5 5z" />
                <path d="M23.5 39c9.1 0 16.5-6.4 16.5-14.3 0-4.5-2.4-8.5-6.2-11.1 1.2 2.2 1.8 4.7 1.8 7.4 0 7.4-5.9 13.4-13.4 13.4-3.4 0-6.5-1.2-8.9-3.3 2.3 4.8 5.9 7.9 10.2 7.9z" />
                <circle cx="23" cy="22" r="5.2" />
            </g>
            {/* Wordmark BANORTE */}
            <text
                x="48"
                y="30"
                fill="#EB0029"
                fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
                fontWeight="800"
                fontSize="24"
                letterSpacing="1.8"
            >
                BANORTE
            </text>
        </svg>
    );
}

function CopyButton({ value, rawValue, label }) {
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
            window.setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('No se pudo copiar:', err);
        }
    };

    return (
        <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copiar ${label}`}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 ${
                copied
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 shadow-xs'
            }`}
        >
            {copied ? (
                <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiado</span>
                </>
            ) : (
                <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiar</span>
                </>
            )}
        </button>
    );
}

export default function BankTransferCard({ folio, totalFormatted, onSendReceipt }) {
    const concepto = folio ? `Cotización #${folio}` : 'Pago de cotización';
    const clabeSinEspacios = BANK_TRANSFER_INFO.clabe.replace(/\s+/g, '');

    return (
        <section
            className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden text-left"
            aria-labelledby="transfer-info-title"
        >
            {/* Barra superior en rojo oficial Banorte */}
            <div className="h-1.5 w-full bg-[#EB0029]" />

            <div className="p-6 sm:p-8">
                {/* Encabezado */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                            <Landmark className="w-5 h-5 text-[#EB0029]" aria-hidden="true" />
                        </div>
                        <div>
                            <h3 id="transfer-info-title" className="text-lg font-bold text-slate-800 leading-tight">
                                Información para transferencia
                            </h3>
                            <p className="text-sm text-slate-500 mt-0.5">
                                Puedes realizar tu pago vía SPEI o transferencia bancaria
                            </p>
                        </div>
                    </div>

                    <div className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
                        <BanorteLogo className="h-6 w-auto" />
                    </div>
                </div>

                {/* Datos bancarios */}
                <div className="mt-6 space-y-3">
                    {/* Beneficiario */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="min-w-0">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Beneficiario
                            </span>
                            <span className="block text-sm sm:text-base font-bold text-slate-800 mt-0.5 break-words">
                                {BANK_TRANSFER_INFO.beneficiario}
                            </span>
                        </div>
                        <CopyButton value={BANK_TRANSFER_INFO.beneficiario} label="beneficiario" />
                    </div>

                    {/* CLABE Interbancaria */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-red-50/40 border border-red-100/80">
                        <div className="min-w-0">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#EB0029]/80">
                                CLABE Interbancaria (SPEI)
                            </span>
                            <span className="block text-base sm:text-lg font-mono font-bold text-slate-900 tracking-wider mt-0.5 break-all">
                                {BANK_TRANSFER_INFO.clabe}
                            </span>
                        </div>
                        <CopyButton
                            value={BANK_TRANSFER_INFO.clabe}
                            rawValue={clabeSinEspacios}
                            label="CLABE interbancaria"
                        />
                    </div>

                    {/* Cuenta y Concepto en 2 columnas */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-100">
                            <div className="min-w-0">
                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Número de cuenta
                                </span>
                                <span className="block text-sm sm:text-base font-mono font-bold text-slate-800 tracking-wide mt-0.5">
                                    {BANK_TRANSFER_INFO.cuenta}
                                </span>
                            </div>
                            <CopyButton value={BANK_TRANSFER_INFO.cuenta} label="número de cuenta" />
                        </div>

                        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-100">
                            <div className="min-w-0">
                                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Concepto / Referencia
                                </span>
                                <span className="block text-sm sm:text-base font-bold text-slate-800 mt-0.5 truncate">
                                    {concepto}
                                </span>
                            </div>
                            <CopyButton value={concepto} label="concepto" />
                        </div>
                    </div>
                </div>

                {/* Pie de tarjeta con total y botón de comprobante */}
                <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-500">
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
                            className="inline-flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20bd5a] text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-sm shrink-0"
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
