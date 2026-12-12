import React, { useState, useEffect } from 'react';
import {
    X,
    FileText,
    Wrench,
    Receipt,
    Code2,
    CheckCircle2,
    XCircle,
    Clock,
    Phone,
    Mail,
    MapPin,
    ShieldCheck,
    User,
    Image as ImageIcon,
    ExternalLink,
} from 'lucide-react';

function parseNum(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (typeof val === 'string') {
        const cleaned = val.replace(/[^0-9.-]+/g, '');
        const n = Number(cleaned);
        return Number.isFinite(n) ? n : 0;
    }
    return 0;
}

function money(val) {
    const n = parseNum(val);
    return new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        minimumFractionDigits: 2,
    }).format(n);
}

function parseArray(val, depth = 0) {
    if (depth > 3 || val == null) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            return parseArray(parsed, depth + 1);
        } catch {
            return [];
        }
    }
    if (typeof val === 'object') {
        // Wrapper { items: [...] } o { articulos: [...] }
        for (const key of ['articulos', 'items', 'productos', 'conceptos', 'detalles', 'data']) {
            if (Array.isArray(val[key])) return val[key];
        }
        // Objeto indexado { "0": {...}, "1": {...} }
        const values = Object.values(val);
        if (values.length > 0 && values.every((v) => v && typeof v === 'object')) {
            return values;
        }
    }
    return [];
}

function extractItems(record, candidateKeys = ['articulos', 'items', 'productos', 'conceptos', 'detalles', 'lineas']) {
    if (!record || typeof record !== 'object') return [];
    for (const key of candidateKeys) {
        const arr = parseArray(record[key]);
        if (arr.length > 0) return arr;
    }
    // Último recurso: buscar cualquier campo que parezca un array de objetos con descripción/precio
    for (const [key, val] of Object.entries(record)) {
        if (key.startsWith('_')) continue;
        const arr = parseArray(val);
        if (
            arr.length > 0 &&
            arr[0] &&
            typeof arr[0] === 'object' &&
            ('articulo' in arr[0] ||
                'descripcion' in arr[0] ||
                'desc' in arr[0] ||
                'nombre' in arr[0] ||
                'precioUnitario' in arr[0] ||
                'precio_unitario' in arr[0] ||
                'precio' in arr[0] ||
                'price' in arr[0])
        ) {
            return arr;
        }
    }
    return [];
}

function getCompanyName(empresa, fallback = 'Empresa') {
    return empresa?.nombre || empresa?.nombre_empresa || fallback;
}

function parseObject(val) {
    if (val && typeof val === 'object' && !Array.isArray(val)) return val;
    if (typeof val === 'string') {
        try {
            const parsed = JSON.parse(val);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        } catch {
            return null;
        }
    }
    return null;
}

function formatDate(val) {
    if (!val) return '—';
    try {
        const d = new Date(val);
        if (Number.isNaN(d.getTime())) return String(val);
        return new Intl.DateTimeFormat('es-MX', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        }).format(d);
    } catch {
        return String(val);
    }
}

function RawFieldsView({ record }) {
    const entries = Object.entries(record || {}).filter(
        ([k, v]) => !k.startsWith('_') && v !== null && v !== undefined && v !== ''
    );
    return (
        <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {entries.map(([key, val]) => {
                const formatted = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
                const wide = typeof val === 'object' || formatted.length > 80;
                return (
                    <div
                        key={key}
                        className={`bg-slate-950 border border-slate-800 rounded-lg p-2.5 ${
                            wide ? 'sm:col-span-2' : ''
                        }`}
                    >
                        <span className="text-slate-500 font-mono text-[10px] block mb-0.5">{key}</span>
                        {typeof val === 'object' ? (
                            <pre className="text-slate-200 font-mono text-[11px] whitespace-pre-wrap break-all max-h-56 overflow-auto">
                                {formatted}
                            </pre>
                        ) : (
                            <span className="text-slate-200 break-words">{formatted}</span>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ==================== VISTA DE COTIZACIÓN ====================
function QuoteDocumentView({ quote, empresa, onOpenRaw }) {
    const articulos = extractItems(quote);
    const status = String(quote.aceptada_rechazada || 'pendiente').toLowerCase();

    const normalizedItems = articulos.map((raw) => {
        const item = raw && typeof raw === 'object' ? raw : { articulo: String(raw) };

        // Búsqueda insensible a mayúsculas/guiones para compatibilidad con versiones Android/Web
        const entries = Object.entries(item);
        const findVal = (keys) => {
            for (const k of keys) {
                if (item[k] !== undefined && item[k] !== null && item[k] !== '') return item[k];
            }
            const lowerKeys = keys.map((k) => k.toLowerCase());
            for (const [ek, ev] of entries) {
                if (ev !== undefined && ev !== null && ev !== '' && lowerKeys.includes(ek.toLowerCase())) {
                    return ev;
                }
            }
            return undefined;
        };

        const rawCant = findVal(['cantidad', 'qty', 'cant', 'unidades', 'quantity', 'count']);
        const rawDesc = findVal([
            'articulo',
            'descripcion',
            'desc',
            'nombre',
            'name',
            'concepto',
            'titulo',
            'producto',
            'nombreArticulo',
            'item',
        ]);
        const rawDescFallback =
            rawDesc ??
            entries.find(([, v]) => typeof v === 'string' && v.trim().length > 1)?.[1] ??
            'Artículo';

        const cantidad = rawCant != null ? parseNum(rawCant) : 1;
        const descuento = parseNum(
            findVal(['descuento', 'ajustePorcentaje', 'ajuste_porcentaje', 'discount', 'descuentoPorcentaje']) ?? 0
        );
        const rawPrecio = findVal([
            'precioUnitario',
            'precio_unitario',
            'precioVenta',
            'precio_venta',
            'precio',
            'price',
            'unit_price',
            'unitPrice',
            'valor_unitario',
            'valorUnitario',
            'costoUnitario',
        ]);
        const rawTotal = findVal([
            'total',
            'importe',
            'subtotal',
            'monto',
            'amount',
            'precioTotal',
            'precio_total',
        ]);

        let precioUnitario = rawPrecio != null ? parseNum(rawPrecio) : 0;
        let lineTotal = rawTotal != null ? parseNum(rawTotal) : cantidad * precioUnitario * (1 - descuento / 100);

        // Si solo había total pero no precio unitario, deducir precio unitario
        if (precioUnitario === 0 && lineTotal > 0 && cantidad > 0) {
            precioUnitario = lineTotal / cantidad;
        }
        // Si solo había precio unitario pero total era 0
        if (lineTotal === 0 && precioUnitario > 0 && cantidad > 0) {
            lineTotal = cantidad * precioUnitario * (1 - descuento / 100);
        }

        const costoEmpresa = parseNum(
            findVal(['costoEmpresa', 'costo_empresa', 'cost', 'costo']) ?? 0
        );

        const rawTax = findVal(['impuesto', 'iva', 'tax']);

        return {
            cantidad,
            descripcion: String(rawDescFallback),
            descuento,
            precioUnitario,
            lineTotal,
            costoEmpresa,
            impuesto_texto:
                item.impuesto_texto || (rawTax != null && parseNum(rawTax) > 0 ? `IVA ${parseNum(rawTax)}%` : null),
        };
    });

    const computedSubtotal = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const subtotal = quote.subtotal != null ? parseNum(quote.subtotal) : computedSubtotal;
    const total = quote.total != null ? parseNum(quote.total) : subtotal;

    return (
        <div className="bg-white text-slate-800 rounded-2xl shadow-xl overflow-hidden border border-slate-200">
            <div className="p-6 sm:p-10">
                {/* Encabezado */}
                <div className="flex flex-col md:flex-row justify-between items-start gap-6 pb-8 border-b border-slate-200">
                    <div>
                        <h2 className="text-2xl font-extrabold text-slate-900">
                            {getCompanyName(empresa, 'Empresa')}
                        </h2>
                        {empresa?.direccion && <p className="text-xs text-slate-500 mt-1">{empresa.direccion}</p>}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                            {empresa?.telefono && <span>Tel: {empresa.telefono}</span>}
                            {(empresa?.correo || empresa?.email) && <span>{empresa.correo || empresa.email}</span>}
                            {empresa?.rfc && <span>RFC: {empresa.rfc}</span>}
                        </div>
                    </div>

                    <div className="md:text-right w-full md:w-auto">
                        <div className="flex md:justify-end items-center gap-2 mb-2">
                            <span className="text-xl font-black tracking-widest text-slate-700 uppercase">
                                Cotización
                            </span>
                            {status === 'aceptada' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Aceptada
                                </span>
                            )}
                            {status === 'rechazada' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700">
                                    <XCircle className="w-3.5 h-3.5" /> Rechazada
                                </span>
                            )}
                            {status !== 'aceptada' && status !== 'rechazada' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                                    <Clock className="w-3.5 h-3.5" /> Pendiente
                                </span>
                            )}
                        </div>
                        <div className="text-xs text-slate-600 space-y-1">
                            <div>
                                <span className="font-bold">Folio:</span>{' '}
                                <span className="font-mono font-bold text-slate-900">#{quote.folio || '—'}</span>
                            </div>
                            <div>
                                <span className="font-bold">Fecha:</span> {quote.fecha || formatDate(quote.created_at)}
                            </div>
                            {quote.fecha_vencimiento && (
                                <div>
                                    <span className="font-bold">Vigencia:</span> {quote.fecha_vencimiento}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Título si existe */}
                {quote.titulo && (
                    <div className="mt-6">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Proyecto / Título</span>
                        <h3 className="text-base font-bold text-slate-900 mt-0.5">{quote.titulo}</h3>
                    </div>
                )}

                {/* Datos del Cliente */}
                <div className="mt-6 bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block mb-1">
                        Cotización para
                    </span>
                    <div className="text-lg font-bold text-slate-900">{quote.nombre_cliente || 'Cliente'}</div>
                    {(quote.empresa_cliente || quote.empresa) && (
                        <div className="text-xs font-semibold text-slate-600 mt-0.5">
                            {quote.empresa_cliente || quote.empresa}
                        </div>
                    )}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                        {(quote.telefono || quote.numero_cliente) && (
                            <span className="inline-flex items-center gap-1">
                                <Phone className="w-3.5 h-3.5" /> {quote.telefono || quote.numero_cliente}
                            </span>
                        )}
                        {quote.correo && (
                            <span className="inline-flex items-center gap-1">
                                <Mail className="w-3.5 h-3.5" /> {quote.correo}
                            </span>
                        )}
                    </div>
                </div>

                {/* Tabla de artículos */}
                <div className="mt-6">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b-2 border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <th className="py-2.5 pr-3 w-16">Cant.</th>
                                    <th className="py-2.5 px-3">Descripción / Concepto</th>
                                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Precio U.</th>
                                    <th className="py-2.5 pl-3 text-right whitespace-nowrap">Total</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {normalizedItems.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="py-6 text-center text-slate-400">
                                            <div>Esta cotización no tiene artículos registrados en `articulos`.</div>
                                            {onOpenRaw && (
                                                <button
                                                    type="button"
                                                    onClick={onOpenRaw}
                                                    className="mt-2 text-xs font-semibold text-sky-600 hover:underline"
                                                >
                                                    Ver datos crudos del registro
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ) : (
                                    normalizedItems.map((item, idx) => (
                                        <tr key={idx}>
                                            <td className="py-3 pr-3 font-semibold text-slate-600 align-top">
                                                {item.cantidad}
                                            </td>
                                            <td className="py-3 px-3 align-top">
                                                <div className="font-bold text-slate-800 whitespace-pre-wrap">
                                                    {item.descripcion}
                                                </div>
                                                {item.descuento > 0 && (
                                                    <div className="text-[11px] text-amber-600 mt-0.5">
                                                        Descuento: {item.descuento}%
                                                    </div>
                                                )}
                                                {item.impuesto_texto && (
                                                    <div className="text-[11px] text-slate-400 mt-0.5">
                                                        {item.impuesto_texto}
                                                    </div>
                                                )}
                                                {item.costoEmpresa > 0 && (
                                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                                        Costo interno: {money(item.costoEmpresa)}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 px-3 text-right font-mono text-slate-600 align-top whitespace-nowrap">
                                                {money(item.precioUnitario)}
                                            </td>
                                            <td className="py-3 pl-3 text-right font-mono font-bold text-slate-900 align-top whitespace-nowrap">
                                                {money(item.lineTotal)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Términos */}
                {quote.terminos && (
                    <div className="mt-6 bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                            Términos y Condiciones
                        </h4>
                        <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{quote.terminos}</p>
                    </div>
                )}

                {/* Totales */}
                <div className="mt-6 pt-6 border-t border-slate-200 flex justify-end">
                    <div className="w-full sm:w-72 space-y-2 text-xs">
                        <div className="flex justify-between text-slate-600">
                            <span>Subtotal:</span>
                            <span className="font-mono">{money(subtotal)}</span>
                        </div>
                        {quote.ajuste_nombre && quote.ajuste_porcentaje != null && (
                            <div className="flex justify-between text-slate-600">
                                <span>
                                    {quote.ajuste_nombre} ({quote.ajuste_porcentaje}%):
                                </span>
                                <span className="font-mono">{quote.ajuste_tipo || ''}</span>
                            </div>
                        )}
                        {quote.impuestos_texto && (
                            <div className="text-right text-[11px] text-slate-400">{quote.impuestos_texto}</div>
                        )}
                        <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                            <span className="text-sm font-bold text-blue-700">Total:</span>
                            <span className="text-2xl font-black font-mono text-blue-700">{money(total)}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ==================== VISTA DE SERVICIO ====================
function ServiceDocumentView({ service, empresa, fotos = [] }) {
    const materiales = parseArray(service.inventario_materiales);
    const contenidoDinamico = parseObject(service.contenido_dinamico);

    const folioLabel = service.folio || service.orden_numero || service.servicio_numero || '—';
    const fechaLabel = service.fecha || service.servicio_fecha || formatDate(service.created_at);
    const clienteNombre = service.cliente_nombre || service.nombre_cliente || service.cliente || 'Cliente';
    const estadoLabel = service.estado || service.status || '—';
    const totalVal = service.total ?? service.costo_total ?? service.precio_total ?? service.presupuesto ?? 0;

    const servicePhotos = fotos.filter((f) => String(f.servicio_id) === String(service.id));

    const hasNetworkDetails =
        service.ip_grabador ||
        service.dominio_ddns ||
        service.id_nube_p2p ||
        service.usuario ||
        service.tipos_camaras;

    return (
        <div className="bg-white text-slate-800 rounded-2xl shadow-xl overflow-hidden border border-slate-200">
            <div className="p-6 sm:p-10 space-y-6">
                {/* Encabezado */}
                <div className="flex flex-col md:flex-row justify-between items-start gap-6 pb-6 border-b border-slate-200">
                    <div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 mb-2">
                            <Wrench className="w-3.5 h-3.5" />
                            Servicio · {service._tipo_servicio || service.tipo_servicio || 'Técnico'}
                        </span>
                        <h2 className="text-2xl font-extrabold text-slate-900">
                            {getCompanyName(empresa, 'Reporte de Servicio')}
                        </h2>
                        {empresa?.direccion && <p className="text-xs text-slate-500 mt-1">{empresa.direccion}</p>}
                    </div>

                    <div className="md:text-right w-full md:w-auto text-xs text-slate-600 space-y-1">
                        <div className="text-lg font-black font-mono text-slate-900">Folio #{folioLabel}</div>
                        <div>
                            <span className="font-bold">Fecha:</span> {fechaLabel}
                        </div>
                        <div>
                            <span className="font-bold">Estado:</span>{' '}
                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold">
                                {estadoLabel}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Cliente + Equipo */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                        <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                            Datos del Cliente
                        </h4>
                        <div className="text-base font-bold text-slate-900">{clienteNombre}</div>
                        <div className="space-y-1 text-xs text-slate-600 mt-1.5">
                            {(service.cliente_telefono || service.telefono) && (
                                <div className="flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                                    {service.cliente_telefono || service.telefono}
                                </div>
                            )}
                            {(service.cliente_correo || service.correo) && (
                                <div className="flex items-center gap-1.5">
                                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                                    {service.cliente_correo || service.correo}
                                </div>
                            )}
                            {service.direccion && (
                                <div className="flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                                    {service.direccion}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                        <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                            Equipo / Sistema y Técnico
                        </h4>
                        <div className="space-y-1 text-xs text-slate-700">
                            {(service.equipo_tipo || service.tipo_servicio) && (
                                <div>
                                    <span className="font-bold text-slate-500">Tipo:</span>{' '}
                                    {service.equipo_tipo || service.tipo_servicio}
                                </div>
                            )}
                            {(service.marca_principal || service.marca || service.equipo_modelo || service.sistema_modelo || service.modelo) && (
                                <div>
                                    <span className="font-bold text-slate-500">Marca / Modelo:</span>{' '}
                                    {[
                                        service.marca_principal || service.marca,
                                        service.equipo_modelo || service.sistema_modelo || service.modelo,
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}
                                </div>
                            )}
                            {service.equipo_serie && (
                                <div>
                                    <span className="font-bold text-slate-500">N/S:</span>{' '}
                                    <span className="font-mono">{service.equipo_serie}</span>
                                </div>
                            )}
                            {service.tecnico_nombre && (
                                <div className="pt-1 mt-1 border-t border-slate-200 flex items-center gap-1.5">
                                    <User className="w-3.5 h-3.5 text-slate-400" />
                                    <span>
                                        Técnico: <strong>{service.tecnico_nombre}</strong>
                                        {service.tecnico_celular ? ` (${service.tecnico_celular})` : ''}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Problema / Diagnóstico / Trabajo Realizado / Observaciones */}
                <div className="space-y-3">
                    {service.problema_reportado && (
                        <div className="border border-slate-200 rounded-xl p-4">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Problema reportado
                            </h4>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {service.problema_reportado}
                            </p>
                        </div>
                    )}
                    {service.diagnostico_tecnico && (
                        <div className="border border-slate-200 rounded-xl p-4">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Diagnóstico técnico
                            </h4>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {service.diagnostico_tecnico}
                            </p>
                        </div>
                    )}
                    {service.trabajo_realizado && (
                        <div className="border border-sky-200 bg-sky-50/40 rounded-xl p-4">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-sky-700 mb-1">
                                Trabajo realizado
                            </h4>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {service.trabajo_realizado}
                            </p>
                        </div>
                    )}
                    {service.repuestos_descripcion && (
                        <div className="border border-slate-200 rounded-xl p-4">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Refacciones / Repuestos
                            </h4>
                            <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                                {service.repuestos_descripcion}
                            </p>
                        </div>
                    )}
                    {service.observaciones && (
                        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Observaciones
                            </h4>
                            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                                {service.observaciones}
                            </p>
                        </div>
                    )}
                </div>

                {/* Materiales / Inventario */}
                {materiales.length > 0 && (
                    <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                            Materiales / Conceptos utilizados
                        </h4>
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                                    <tr>
                                        <th className="py-2 px-3 w-16">Cant.</th>
                                        <th className="py-2 px-3">Concepto / Material</th>
                                        <th className="py-2 px-3 text-right">Precio U.</th>
                                        <th className="py-2 px-3 text-right">Subtotal</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {materiales.map((m, i) => {
                                        const cant = Number(m.cantidad ?? 1) || 1;
                                        const pu = Number(m.precio ?? m.precioUnitario ?? m.costo ?? 0) || 0;
                                        const sub = m.total != null ? Number(m.total) : cant * pu;
                                        return (
                                            <tr key={i}>
                                                <td className="py-2 px-3 font-medium text-slate-600">{cant}</td>
                                                <td className="py-2 px-3 font-semibold text-slate-800">
                                                    {m.descripcion || m.nombre || m.material || m.articulo || 'Material'}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono text-slate-600">{money(pu)}</td>
                                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                                    {money(sub)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Datos técnicos CCTV / Red si aplica */}
                {hasNetworkDetails && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                            Datos Técnicos de Red / CCTV
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                            {service.ip_grabador && (
                                <div>
                                    <span className="text-slate-400 block text-[10px]">IP Grabador</span>
                                    <span className="font-mono font-semibold">{service.ip_grabador}</span>
                                </div>
                            )}
                            {service.dominio_ddns && (
                                <div>
                                    <span className="text-slate-400 block text-[10px]">DDNS</span>
                                    <span className="font-mono font-semibold">{service.dominio_ddns}</span>
                                </div>
                            )}
                            {service.id_nube_p2p && (
                                <div>
                                    <span className="text-slate-400 block text-[10px]">ID Nube P2P</span>
                                    <span className="font-mono font-semibold">{service.id_nube_p2p}</span>
                                </div>
                            )}
                            {service.usuario && (
                                <div>
                                    <span className="text-slate-400 block text-[10px]">Usuario</span>
                                    <span className="font-mono font-semibold">{service.usuario}</span>
                                </div>
                            )}
                            {service.contrasena && (
                                <div>
                                    <span className="text-slate-400 block text-[10px]">Contraseña</span>
                                    <span className="font-mono font-semibold">{service.contrasena}</span>
                                </div>
                            )}
                            {service.tipos_camaras && (
                                <div className="sm:col-span-2">
                                    <span className="text-slate-400 block text-[10px]">Cámaras</span>
                                    <span className="font-semibold">
                                        {typeof service.tipos_camaras === 'object'
                                            ? JSON.stringify(service.tipos_camaras)
                                            : service.tipos_camaras}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Contenido dinámico (si existe y tiene texto legible) */}
                {contenidoDinamico && Object.keys(contenidoDinamico).length > 0 && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                            Detalles adicionales del servicio
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {Object.entries(contenidoDinamico).map(([k, v]) => {
                                if (v === null || v === undefined || v === '') return null;
                                return (
                                    <div key={k}>
                                        <span className="text-slate-400 text-[10px] block">{k}</span>
                                        <span className="text-slate-800 break-words">
                                            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Garantía */}
                {(service.garantia_aplica || service.garantia_detalles) && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 mb-1 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" />
                            Garantía
                        </h4>
                        {service.garantia_detalles && (
                            <p className="text-xs text-emerald-900 whitespace-pre-wrap">{service.garantia_detalles}</p>
                        )}
                        {(service.garantia_fecha_inicio || service.garantia_fecha_vencimiento) && (
                            <p className="text-[11px] text-emerald-700 mt-1">
                                Vigencia: {service.garantia_fecha_inicio || '—'} al{' '}
                                {service.garantia_fecha_vencimiento || '—'}
                            </p>
                        )}
                    </div>
                )}

                {/* Fotos adjuntas */}
                {servicePhotos.length > 0 && (
                    <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2 flex items-center gap-1.5">
                            <ImageIcon className="w-4 h-4" />
                            Evidencia fotográfica ({servicePhotos.length})
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {servicePhotos.map((foto) => (
                                <a
                                    key={foto.id || foto.uri}
                                    href={foto.uri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                                >
                                    <img
                                        src={foto.uri}
                                        alt="Evidencia del servicio"
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                        loading="lazy"
                                    />
                                    <span className="absolute top-1.5 right-1.5 p-1 rounded-md bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition">
                                        <ExternalLink className="w-3 h-3" />
                                    </span>
                                </a>
                            ))}
                        </div>
                    </div>
                )}

                {/* Resumen financiero */}
                <div className="pt-5 border-t border-slate-200 flex justify-end">
                    <div className="w-full sm:w-72 space-y-1.5 text-xs">
                        {service.mano_obra != null && Number(service.mano_obra) > 0 && (
                            <div className="flex justify-between text-slate-600">
                                <span>Mano de obra:</span>
                                <span className="font-mono">{money(service.mano_obra)}</span>
                            </div>
                        )}
                        {service.anticipo != null && Number(service.anticipo) > 0 && (
                            <div className="flex justify-between text-emerald-700">
                                <span>Anticipo:</span>
                                <span className="font-mono">-{money(service.anticipo)}</span>
                            </div>
                        )}
                        {service.incluir_iva && (
                            <div className="text-right text-[11px] text-slate-400">Incluye IVA</div>
                        )}
                        <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                            <span className="text-sm font-bold text-sky-700">Total:</span>
                            <span className="text-2xl font-black font-mono text-sky-700">{money(totalVal)}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ==================== VISTA DE NOTA DE VENTA ====================
function SalesNoteDocumentView({ note, empresa }) {
    const articulos = parseArray(note.articulos);
    return (
        <div className="bg-white text-slate-800 rounded-2xl shadow-xl overflow-hidden border border-slate-200">
            <div className="p-6 sm:p-10 space-y-6">
                <div className="flex flex-col md:flex-row justify-between items-start gap-6 pb-6 border-b border-slate-200">
                    <div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 mb-2">
                            <Receipt className="w-3.5 h-3.5" />
                            Nota de Venta
                        </span>
                        <h2 className="text-2xl font-extrabold text-slate-900">
                            {getCompanyName(empresa, 'Nota de Venta')}
                        </h2>
                        {empresa?.direccion && <p className="text-xs text-slate-500 mt-1">{empresa.direccion}</p>}
                    </div>

                    <div className="md:text-right text-xs text-slate-600 space-y-1">
                        <div className="text-lg font-black font-mono text-slate-900">Folio #{note.folio || '—'}</div>
                        <div>
                            <span className="font-bold">Fecha:</span> {note.fecha || formatDate(note.created_at)}
                        </div>
                        {note.metodo_pago && (
                            <div>
                                <span className="font-bold">Método de pago:</span> {note.metodo_pago}
                            </div>
                        )}
                    </div>
                </div>

                {/* Cliente */}
                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block mb-1">
                        Cliente
                    </span>
                    <div className="text-base font-bold text-slate-900">
                        {note.cliente_nombre || note.nombre_cliente || 'Cliente'}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                        {note.cliente_telefono && <span>Tel: {note.cliente_telefono}</span>}
                        {note.cliente_correo && <span>{note.cliente_correo}</span>}
                        {note.cliente_direccion && <span>{note.cliente_direccion}</span>}
                    </div>
                </div>

                {/* Artículos */}
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                                <th className="py-2.5 px-3 w-16">Cant.</th>
                                <th className="py-2.5 px-3">Artículo / Descripción</th>
                                <th className="py-2.5 px-3 text-right">Precio U.</th>
                                <th className="py-2.5 px-3 text-right">Importe</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {articulos.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="py-6 text-center text-slate-400">
                                        Sin artículos.
                                    </td>
                                </tr>
                            ) : (
                                articulos.map((item, idx) => {
                                    const cant = Number(item.cantidad ?? 1) || 0;
                                    const pu = Number(item.precio ?? item.precioUnitario ?? item.precio_unitario ?? 0) || 0;
                                    const imp = item.total != null ? Number(item.total) : cant * pu;
                                    return (
                                        <tr key={idx}>
                                            <td className="py-2.5 px-3 font-semibold text-slate-600">{cant}</td>
                                            <td className="py-2.5 px-3 font-bold text-slate-800">
                                                {item.descripcion || item.articulo || item.nombre || 'Artículo'}
                                            </td>
                                            <td className="py-2.5 px-3 text-right font-mono text-slate-600">{money(pu)}</td>
                                            <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                                                {money(imp)}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {note.notas && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Notas</h4>
                        <p className="text-xs text-slate-700 whitespace-pre-wrap">{note.notas}</p>
                    </div>
                )}

                <div className="pt-4 border-t border-slate-200 flex justify-end">
                    <div className="w-full sm:w-72 space-y-1.5 text-xs">
                        <div className="flex justify-between text-slate-600">
                            <span>Subtotal:</span>
                            <span className="font-mono">{money(note.subtotal)}</span>
                        </div>
                        {note.tiene_iva && (
                            <div className="flex justify-between text-slate-600">
                                <span>IVA ({note.iva_porcentaje ?? 16}%):</span>
                                <span className="font-mono">{money(note.iva_monto)}</span>
                            </div>
                        )}
                        <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                            <span className="text-sm font-bold text-emerald-700">Total:</span>
                            <span className="text-2xl font-black font-mono text-emerald-700">{money(note.total)}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ==================== MODAL CONTENEDOR ====================
export default function SupabaseDocumentModal({ doc, empresa, fotos = [], onClose }) {
    const [showRaw, setShowRaw] = useState(false);

    useEffect(() => {
        setShowRaw(false);
    }, [doc]);

    useEffect(() => {
        if (!doc) return;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [doc, onClose]);

    if (!doc) return null;

    const { type, record } = doc;
    const headerMeta =
        type === 'cotizacion'
            ? { icon: FileText, title: `Cotización #${record.folio || '—'}`, color: 'text-sky-400' }
            : type === 'servicio'
            ? {
                  icon: Wrench,
                  title: `Servicio ${record._tipo_servicio || ''} #${
                      record.folio || record.orden_numero || record.servicio_numero || '—'
                  }`,
                  color: 'text-cyan-400',
              }
            : { icon: Receipt, title: `Nota de Venta #${record.folio || '—'}`, color: 'text-emerald-400' };

    const HeaderIcon = headerMeta.icon;

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
            onClick={onClose}
        >
            <div
                className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Barra superior del modal */}
                <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/70">
                    <div className="flex items-center gap-2 min-w-0">
                        <HeaderIcon className={`w-4 h-4 shrink-0 ${headerMeta.color}`} />
                        <h3 className="text-sm font-bold text-white truncate">{headerMeta.title}</h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => setShowRaw((prev) => !prev)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                                showRaw
                                    ? 'bg-sky-600 border-sky-500 text-white'
                                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                            }`}
                        >
                            <Code2 className="w-3.5 h-3.5" />
                            {showRaw ? 'Ver documento' : 'Datos crudos'}
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                            title="Cerrar (Esc)"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Cuerpo desplazable */}
                <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-900/95">
                    {showRaw ? (
                        <RawFieldsView record={record} />
                    ) : type === 'cotizacion' ? (
                        <QuoteDocumentView quote={record} empresa={empresa} onOpenRaw={() => setShowRaw(true)} />
                    ) : type === 'servicio' ? (
                        <ServiceDocumentView service={record} empresa={empresa} fotos={fotos} />
                    ) : (
                        <SalesNoteDocumentView note={record} empresa={empresa} />
                    )}
                </div>
            </div>
        </div>
    );
}
