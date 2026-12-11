import React, { useEffect, useRef, useState } from 'react';
import { Loader, CheckCircle2, XCircle, Clock, Handshake, Download, MessageCircle } from 'lucide-react';
import { publicQuoteApi } from '../utils/publicQuoteClient';
import { quoteToken } from '../utils/publicQuote';
import { useQuoteTracking } from '../hooks/useQuoteTracking';
import BankTransferCard from './BankTransferCard';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

const messages = {
    invalid: 'Enlace inválido. Solicita a la empresa un enlace vigente.',
    revoked: 'Este enlace fue revocado. Contacta a la empresa para obtener la versión vigente.',
    expired: 'Esta cotización ha vencido y ya no admite respuestas. Solicita una nueva versión.',
};
const dateTime = value => new Date(value).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' });
const button = 'rounded-xl px-5 py-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed';

export default function PublicQuote({ api = publicQuoteApi, pathname = window.location.pathname }) {
    const token = quoteToken(pathname);
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [decision, setDecision] = useState(null);
    const [comment, setComment] = useState('');
    const [sending, setSending] = useState(false);
    const [now, setNow] = useState(Date.now());
    const [retry, setRetry] = useState(0);
    const locked = useRef(false);
    const confirmation = useRef(null);
    const decisionFormRef = useRef(null);
    const answeredSectionRef = useRef(null);
    const shouldScrollToAnswered = useRef(false);

    useEffect(() => {
        let active = true;
        setLoading(true); setError(''); setResult(null); setDecision(null); setComment('');
        api.read(token).then(data => { if (active) setResult(data); })
            .catch(() => { if (active) setError('No pudimos cargar la cotización. Intenta de nuevo en unos momentos.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [api, token, retry]);

    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(interval);
    }, []);
    useEffect(() => {
        if (!decision) return;
        const frame = window.requestAnimationFrame(() => {
            confirmation.current?.focus({ preventScroll: true });
            decisionFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [decision]);

    const { track, isAdminPreview } = useQuoteTracking(token, Boolean(result?.quote));

    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

    const handlePdfDownload = async () => {
        const element = document.getElementById('public-quote-content');
        if (!element) return;
        setIsGeneratingPdf(true);
        try {
            const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false });
            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
            pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
            pdf.save(`Cotizacion-${q?.folio || ''}.pdf`);
            track('pdf_downloaded');
        } catch (error) {
            console.error('Error al generar PDF:', error);
            alert('Error al generar el PDF. Por favor intente de nuevo.');
        } finally {
            setIsGeneratingPdf(false);
        }
    };

    const handleWhatsAppClick = () => {
        track('whatsapp_clicked');
        // Open WhatsApp in a new tab immediately
        window.open(`https://wa.me/529241040806?text=Hola,%20tengo%20una%20duda%20sobre%20la%20cotizaci%C3%B3n%20%23${q?.folio}`, '_blank', 'noopener,noreferrer');
    };

    const handleSendReceiptClick = () => {
        track('whatsapp_clicked');
        window.open(`https://wa.me/529241040806?text=Hola,%20aprob%C3%A9%20la%20cotizaci%C3%B3n%20%23${q?.folio}%20y%20env%C3%ADo%20mi%20comprobante%20de%20transferencia.`, '_blank', 'noopener,noreferrer');
    };


    const status = result?.status === 'pending' && Date.parse(result.expires_at) <= now ? 'expired' : result?.status;
    const q = result?.quote;
    const money = value => new Intl.NumberFormat('es-MX', {
        style: 'currency', currency: q?.moneda || 'MXN',
    }).format(value);

    useEffect(() => {
        if (status === 'answered' && shouldScrollToAnswered.current) {
            shouldScrollToAnswered.current = false;
            const frame = window.requestAnimationFrame(() => {
                answeredSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            return () => window.cancelAnimationFrame(frame);
        }
    }, [status]);

    async function respond(event) {
        event.preventDefault();
        if (locked.current || status !== 'pending' || !decision) return;
        locked.current = true; setSending(true); setError('');
        try {
            const updated = await api.respond(token, result.version, decision, comment);
            shouldScrollToAnswered.current = true;
            setResult(updated);
            track(decision === 'approved' ? 'approved' : 'rejected', comment ? { has_comment: true } : {});
            if (comment) track('comment_submitted');
            setDecision(null);
        } catch {
            setDecision(null);
            try {
                const updated = await api.read(token);
                setResult(updated);
                if (updated.status === 'pending') setError('No se confirmó el envío. Revisa tu decisión e intenta nuevamente.');
            } catch {
                setResult(null);
                setError('No pudimos verificar si tu respuesta se registró. Vuelve a consultar antes de responder.');
            }
        } finally { locked.current = false; setSending(false); }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
                <div className="bg-white p-8 rounded-2xl shadow-sm flex flex-col items-center gap-4">
                    <Loader className="w-8 h-8 animate-spin text-blue-600" aria-hidden="true" />
                    <p className="text-slate-600 font-medium">Cargando cotización…</p>
                </div>
            </div>
        );
    }

    if (error && !result) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
                <div className="bg-white p-8 rounded-2xl shadow-sm max-w-md w-full text-center">
                    <p className="text-red-600 mb-6">{error}</p>
                    <button className={`${button} bg-slate-900 text-white w-full`} onClick={() => setRetry(n => n + 1)}>Volver a consultar</button>
                </div>
            </div>
        );
    }

    return (
        <main className="min-h-screen bg-[#f3f4f6] py-8 px-4 sm:px-6 lg:px-8 font-sans text-slate-800">
            <div className="max-w-[850px] mx-auto space-y-6">
                
                {/* Preview Banner */}
                {isAdminPreview && (
                    <div className="bg-slate-800 text-white rounded-xl shadow-sm p-4 flex items-center justify-center gap-3">
                        <span className="bg-slate-700 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">Modo Preview</span>
                        <p className="text-sm font-medium">Vista previa administrativa. Esta visita no afecta las estadísticas.</p>
                    </div>
                )}

                {/* Status Messages */}
                {messages[status] && (
                    <div className="bg-white rounded-xl shadow-sm border-l-4 border-amber-500 p-4 flex items-start gap-3">
                        <Clock className="w-5 h-5 shrink-0 text-amber-500 mt-0.5" aria-hidden="true" />
                        <p className="text-amber-800 font-medium">{messages[status]}</p>
                    </div>
                )}
                {error && result && (
                    <div className="bg-red-50 text-red-700 p-4 rounded-xl shadow-sm border border-red-100">
                        {error}
                    </div>
                )}

                {/* Toolbar for PDF and WhatsApp */}
                {q && status !== 'invalid' && (
                    <div className="flex flex-wrap gap-4 justify-end mb-4">
                        <button onClick={handleWhatsAppClick} className="flex items-center gap-2 bg-[#25D366] hover:bg-[#20bd5a] text-white px-4 py-2 rounded-lg font-medium transition-colors shadow-sm">
                            <MessageCircle className="w-4 h-4" /> Consultar por WhatsApp
                        </button>
                        <button onClick={handlePdfDownload} disabled={isGeneratingPdf} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg font-medium transition-colors shadow-sm disabled:opacity-70">
                            {isGeneratingPdf ? <Loader className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                            {isGeneratingPdf ? 'Generando...' : 'Descargar PDF'}
                        </button>
                    </div>
                )}

                {/* The Document Area */}
                {q && (
                    <div id="public-quote-content" className="bg-white shadow-xl shadow-slate-200/50 overflow-hidden relative">
                        {/* Top Gradient Bar */}
                        <div className="h-2 w-full bg-gradient-to-r from-[#4d3df7] via-[#8651f8] to-[#c66efb]"></div>
                        
                        <div className="p-8 sm:p-12">
                            {/* Header Section */}
                            <header className="flex flex-col md:flex-row justify-between items-start gap-8 mb-10">
                                {/* Left Side: Logo and Company Info */}
                                <div className="flex flex-row items-center gap-6">
                                    <div className="w-32 h-20 flex-shrink-0 flex items-center justify-center bg-white p-1">
                                        <img src="/LogoEmpresa.png" alt="CUBI Servicios Logo" className="w-full h-full object-contain" onError={(e) => { e.target.style.display = 'none'; }} />
                                    </div>
                                    <div className="text-left mt-2">
                                        <h1 className="text-2xl font-bold text-slate-900 mb-1">{q.empresa?.nombre_empresa || 'CUBI Servicios'}</h1>
                                        {q.empresa?.direccion && <p className="text-[13px] text-slate-500 mb-0.5">{q.empresa.direccion}</p>}
                                        {q.empresa?.correo && <p className="text-[13px] text-slate-500 mb-0.5">{q.empresa.correo}</p>}
                                        {q.empresa?.telefono && <p className="text-[13px] text-slate-500 mb-0.5">{q.empresa.telefono}</p>}
                                        {q.empresa?.rfc && <p className="text-[13px] text-slate-500">{q.empresa.rfc}</p>}
                                    </div>
                                </div>

                                {/* Right Side: Title and Details */}
                                <div className="w-full md:w-auto text-center md:text-right border-t md:border-t-0 md:border-l border-slate-200 pt-6 md:pt-0 md:pl-8">
                                    <h2 className="text-2xl sm:text-3xl font-bold tracking-widest text-slate-700 uppercase mb-6">Cotización</h2>
                                    
                                    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px] text-right">
                                        <span className="font-bold text-slate-600">Folio:</span>
                                        <span className="font-bold text-slate-900">#{q.folio}</span>
                                        
                                        <span className="font-bold text-slate-600">Fecha:</span>
                                        <span className="text-slate-700">{q.fecha}</span>
                                        
                                        <span className="font-bold text-slate-600">Vence:</span>
                                        <span className="text-slate-700">{new Date(result.expires_at).toLocaleDateString('es-MX')}</span>
                                    </div>
                                </div>
                            </header>

                            {/* Client Info Section */}
                            <section className="bg-[#f8fafc] -mx-8 sm:-mx-12 px-8 sm:px-12 py-6 mb-10">
                                <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">Cotización Para:</h3>
                                <div className="text-xl font-bold text-slate-800">{q.nombre_cliente}</div>
                                {q.cliente_telefono && <div className="text-[13px] text-slate-500 mt-1">Tel: {q.cliente_telefono}</div>}
                                {q.cliente_correo && <div className="text-[13px] text-slate-500 mt-0.5">Correo: {q.cliente_correo}</div>}
                            </section>

                            {/* Items Table */}
                            <section className="mb-10">
                                <div className="grid grid-cols-[40px_1fr_75px_85px] sm:grid-cols-[60px_1fr_120px_120px] gap-2 sm:gap-4 pb-3 border-b-2 border-slate-100 text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    <div>Cant.</div>
                                    <div>Descripción / Producto</div>
                                    <div className="text-right">Precio U.</div>
                                    <div className="text-right">Total</div>
                                </div>
                                
                                <div className="divide-y divide-slate-50">
                                    {q.articulos.map((item, index) => (
                                        <div key={index} className="py-4 grid grid-cols-[40px_1fr_75px_85px] sm:grid-cols-[60px_1fr_120px_120px] gap-2 sm:gap-4 items-start sm:items-center">
                                            <div className="text-[12px] sm:text-[13px] text-slate-600 font-medium">{item.cantidad}</div>
                                            
                                            <div className="text-[12px] sm:text-[13px] font-bold text-slate-800 pr-1 sm:pr-4 break-words">
                                                {item.articulo}
                                                {item.descuento != null && item.descuento > 0 && <div className="text-[10px] sm:text-xs font-normal text-amber-600 mt-0.5">Desc: {item.descuento}%</div>}
                                                {item.impuesto_texto && <div className="text-[10px] sm:text-xs font-normal text-slate-400 mt-0.5">{item.impuesto_texto}</div>}
                                            </div>
                                            
                                            <div className="text-[12px] sm:text-[13px] text-slate-500 text-right">
                                                {money(item.precioUnitario)}
                                            </div>
                                            
                                            <div className="text-[12px] sm:text-[13px] font-bold text-slate-800 text-right">
                                                {money(item.total)}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>

                            {/* Terms directly below articles */}
                            {q.terminos && (
                                <div className="mb-10 bg-slate-50 p-6 rounded-xl border border-slate-100">
                                    <h3 className="text-[11px] font-bold text-slate-800 mb-2 uppercase tracking-wide">Términos y Condiciones</h3>
                                    <p className="text-[12px] text-slate-600 whitespace-pre-wrap leading-relaxed">{q.terminos}</p>
                                </div>
                            )}

                            {/* Footer Info (Atentamente & Totals) */}
                            <div className="flex flex-col md:flex-row gap-10 md:gap-4 justify-between border-t border-slate-100 pt-8 mt-8">
                                {/* Left Side: Atentamente */}
                                <div className="md:w-[50%] flex items-end pb-4">
                                    <div>
                                        <h3 className="text-[11px] font-bold text-blue-600 uppercase tracking-wide mb-1">Atentamente:</h3>
                                        <p className="text-[14px] font-bold text-blue-700">{q.empresa?.nombre_empresa || 'CUBI Servicios'}</p>
                                    </div>
                                </div>

                                {/* Right Side: Totals */}
                                <div className="md:w-[280px] self-start md:self-auto w-full">
                                    <div className="space-y-3 text-[13px]">
                                        {q.subtotal != null && (
                                            <div className="flex justify-between text-slate-600">
                                                <span>Subtotal:</span>
                                                <span>{money(q.subtotal)}</span>
                                            </div>
                                        )}
                                        {q.ajuste && (
                                            <div className="flex justify-between text-slate-600">
                                                <span>{q.ajuste.nombre} ({q.ajuste.porcentaje}%):</span>
                                                <span>{money(q.ajuste.importe)}</span>
                                            </div>
                                        )}
                                        {q.ajuste_texto && <p className="text-xs text-slate-400 text-right">{q.ajuste_texto}</p>}
                                        {q.impuestos_texto && <p className="text-xs text-slate-400 text-right">{q.impuestos_texto}</p>}
                                        
                                        <div className="pt-3 mt-3 flex justify-between items-end">
                                            <span className="font-bold text-blue-600 text-base">Total:</span>
                                            <span className="text-2xl font-bold text-blue-600">{money(q.total)}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Interaction Section */}
                {status === 'answered' && (
                    <div ref={answeredSectionRef} className="space-y-6 scroll-mt-6 min-h-[calc(100vh-4rem)]">
                        <section className="bg-white rounded-2xl shadow-sm p-6 sm:p-8 border border-slate-200 text-center" role="status">
                            <div className="flex justify-center mb-4">
                                {result.response.decision === 'approved' 
                                    ? <CheckCircle2 className="w-12 h-12 text-green-500" aria-hidden="true" /> 
                                    : <XCircle className="w-12 h-12 text-red-500" aria-hidden="true" />
                                }
                            </div>
                            <h2 className="text-xl sm:text-2xl font-bold text-slate-800 mb-2">
                                Cotización {result.response.decision === 'approved' ? 'Aprobada' : 'Rechazada'}
                            </h2>
                            <p className="text-slate-600 mb-4">Respuesta registrada el {dateTime(result.response.responded_at)}.</p>
                            
                            {result.response.comment && (
                                <div className="bg-slate-50 p-4 rounded-xl text-left border border-slate-100 max-w-lg mx-auto mb-6">
                                    <p className="text-sm font-semibold text-slate-700 mb-1">Comentario adjunto:</p>
                                    <p className="text-sm text-slate-600 whitespace-pre-wrap">{result.response.comment}</p>
                                </div>
                            )}
                            <p className="text-sm text-slate-500">Esta versión ya fue respondida. Contacta a la empresa si necesitas algún cambio.</p>
                        </section>

                        {result?.response?.decision === 'approved' && (
                            <BankTransferCard
                                folio={q?.folio}
                                totalFormatted={q?.total != null ? money(q.total) : null}
                                onSendReceipt={handleSendReceiptClick}
                            />
                        )}
                    </div>
                )}

                {status === 'pending' && (
                    <section className={`bg-white rounded-2xl shadow-sm p-6 sm:p-8 border border-slate-200 ${decision ? 'mb-[25vh]' : ''}`} aria-labelledby="respuesta">
                        <div className="flex items-center justify-center sm:justify-start gap-3 mb-6">
                            <Handshake className="w-6 h-6 text-blue-600" />
                            <h2 id="respuesta" className="text-lg font-bold text-slate-800 text-center sm:text-left">
                                ¿Deseas aceptar esta cotización?
                            </h2>
                        </div>
                        
                        {!decision ? (
                            <div className="grid gap-4 sm:grid-cols-2 max-w-2xl mx-auto sm:mx-0">
                                <button disabled={sending} onClick={() => { setDecision('approved'); track('approve_clicked'); }} className={`${button} focus-visible:outline-blue-600 bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-200 transition-all`}>
                                    Aprobar cotización
                                </button>
                                <button disabled={sending} onClick={() => { setDecision('rejected'); track('reject_clicked'); }} className={`${button} focus-visible:outline-red-600 bg-white border-2 border-red-100 text-red-600 hover:bg-red-50 hover:border-red-200 transition-all`}>
                                    Rechazar cotización
                                </button>
                            </div>
                        ) : (
                            <form 
                                ref={decisionFormRef}
                                onSubmit={respond} 
                                className={`space-y-5 p-6 rounded-xl border transition-colors ${
                                    decision === 'approved' 
                                        ? 'bg-emerald-50 border-emerald-200 shadow-sm shadow-emerald-100/50' 
                                        : 'bg-red-50 border-red-200 shadow-sm shadow-red-100/50'
                                }`}
                            >
                                <p className="text-sm text-slate-700 mb-2">
                                    Tu decisión quedará registrada y no podrá modificarse desde este enlace.
                                </p>
                                
                                <label className="block mt-4">
                                    <span ref={confirmation} tabIndex={-1} className="text-base font-bold text-slate-800 mb-2 block outline-none">
                                        Agregar Comentario
                                    </span>
                                    <textarea 
                                        disabled={sending} 
                                        maxLength={2000} 
                                        value={comment} 
                                        onChange={e => setComment(e.target.value)} 
                                        placeholder={decision === 'approved' ? "Ej. Todo de acuerdo, procedan..." : "Ej. El precio es mayor a lo esperado..."}
                                        className="block w-full min-h-[120px] rounded-xl border-slate-300 p-4 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm resize-none bg-white" 
                                    />
                                </label>
                                
                                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                    <button disabled={sending} type="submit" className={`${button} focus-visible:outline-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 flex-1 shadow-sm shadow-emerald-200`}>
                                        {sending ? 'Registrando respuesta…' : 'Confirmar y enviar respuesta'}
                                    </button>
                                    <button disabled={sending} type="button" onClick={() => setDecision(null)} className={`${button} focus-visible:outline-rose-600 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 flex-1 sm:flex-none`}>
                                        Cancelar
                                    </button>
                                </div>
                            </form>
                        )}
                    </section>
                )}
                
                <footer className="text-center text-xs text-slate-400 py-6">
                    Enlace privado de consulta. Compártelo únicamente con las personas autorizadas.
                </footer>
            </div>
        </main>
    );
}
