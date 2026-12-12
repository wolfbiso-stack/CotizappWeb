import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Database,
    Users,
    Crown,
    FileText,
    Wrench,
    ShoppingBag,
    Receipt,
    Calendar,
    ShieldCheck,
    Search,
    RefreshCw,
    Download,
    ChevronDown,
    ChevronUp,
    Building2,
    Mail,
    Phone,
    Clock,
    CheckCircle2,
    XCircle,
    AlertCircle,
    UserCheck,
    Image,
    Eye,
} from 'lucide-react';
import SupabaseDocumentModal from './SupabaseDocumentModal';

function formatMoney(amount) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return '$0.00';
    return new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        minimumFractionDigits: 2,
    }).format(num);
}

function formatDateTime(iso) {
    if (!iso) return '—';
    try {
        return new Intl.DateTimeFormat('es-MX', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        }).format(new Date(iso));
    } catch {
        return String(iso);
    }
}

function formatShortDate(val) {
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

function SubscriptionBadge({ status }) {
    if (status === 'premium') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <Crown className="w-3 h-3" />
                Premium
            </span>
        );
    }
    if (status === 'trial_active') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Clock className="w-3 h-3" />
                Trial activo
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-700/60 text-slate-300 border border-slate-600/50">
            Trial vencido
        </span>
    );
}

function QuoteStatusBadge({ status }) {
    const lower = String(status || 'pendiente').toLowerCase();
    if (lower === 'aceptada') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-300">
                <CheckCircle2 className="w-3 h-3" />
                Aceptada
            </span>
        );
    }
    if (lower === 'rechazada') {
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-rose-300">
                <XCircle className="w-3 h-3" />
                Rechazada
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-700/70 text-slate-300">
            Pendiente
        </span>
    );
}

function RawRecordDetails({ record }) {
    const entries = Object.entries(record || {}).filter(
        ([k, v]) => !k.startsWith('_') && v !== null && v !== undefined && v !== ''
    );
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px]">
            {entries.map(([key, val]) => {
                const formatted =
                    typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
                const isMultiline = typeof val === 'object' || formatted.length > 90;
                return (
                    <div
                        key={key}
                        className={`bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 ${
                            isMultiline ? 'sm:col-span-2 lg:col-span-3' : ''
                        }`}
                    >
                        <span className="text-slate-500 font-mono text-[10px] block mb-0.5">{key}</span>
                        {typeof val === 'object' ? (
                            <pre className="text-slate-200 font-mono text-[10px] whitespace-pre-wrap break-all max-h-48 overflow-auto">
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

export default function SupabaseReportsTab({ token, callAnalyticsApi, onUnauthorized }) {
    const [usersData, setUsersData] = useState(null);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [usersError, setUsersError] = useState('');

    const [userSearch, setUserSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    const [selectedUserId, setSelectedUserId] = useState(null);
    const [userDetail, setUserDetail] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [detailError, setDetailError] = useState('');

    const [detailTab, setDetailTab] = useState('resumen');
    const [serviceTypeFilter, setServiceTypeFilter] = useState('all');
    const [innerSearch, setInnerSearch] = useState('');
    const [activeDoc, setActiveDoc] = useState(null); // { type: 'cotizacion'|'servicio'|'nota', record }

    const fetchUsers = useCallback(async () => {
        if (!token) return;
        setLoadingUsers(true);
        setUsersError('');
        try {
            const res = await callAnalyticsApi({ action: 'supabase_users' }, token);
            setUsersData(res);
        } catch (err) {
            if (err.status === 401) {
                onUnauthorized();
            } else {
                setUsersError(err.message || 'No se pudieron cargar los usuarios de Supabase.');
            }
        } finally {
            setLoadingUsers(false);
        }
    }, [token, callAnalyticsApi, onUnauthorized]);

    const fetchUserDetail = useCallback(
        async (uid) => {
            if (!token || !uid) return;
            setLoadingDetail(true);
            setDetailError('');
            setActiveDoc(null);
            setInnerSearch('');
            setServiceTypeFilter('all');
            try {
                const res = await callAnalyticsApi(
                    { action: 'supabase_user_detail', userId: uid },
                    token
                );
                setUserDetail(res);
            } catch (err) {
                if (err.status === 401) {
                    onUnauthorized();
                } else {
                    setDetailError(err.message || 'No se pudo cargar la información del usuario.');
                }
            } finally {
                setLoadingDetail(false);
            }
        },
        [token, callAnalyticsApi, onUnauthorized]
    );

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    const handleSelectUser = (uid) => {
        setSelectedUserId(uid);
        setDetailTab('resumen');
        fetchUserDetail(uid);
    };

    const filteredUsers = useMemo(() => {
        const list = usersData?.users || [];
        const q = userSearch.trim().toLowerCase();
        return list.filter((u) => {
            if (statusFilter !== 'all' && u.subscription_status !== statusFilter) return false;
            if (!q) return true;
            const hay = [u.email, u.company_name, u.company_phone, u.id]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }, [usersData, userSearch, statusFilter]);

    const exportUserJson = () => {
        if (!userDetail) return;
        const blob = new Blob([JSON.stringify(userDetail, null, 2)], {
            type: 'application/json;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeEmail = (userDetail.user?.email || userDetail.user?.id || 'usuario').replace(
            /[^a-zA-Z0-9._-]/g,
            '_'
        );
        a.href = url;
        a.download = `informe-supabase-${safeEmail}-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const totals = usersData?.totals || {};
    const metrics = userDetail?.metrics || {};
    const detailData = userDetail?.data || {};
    const selectedUser = userDetail?.user || null;

    const filteredCotizaciones = useMemo(() => {
        const list = detailData.cotizaciones || [];
        const q = innerSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((c) =>
            [c.folio, c.nombre_cliente, c.empresa_cliente, c.numero_cliente, c.aceptada_rechazada, c.fecha]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q)
        );
    }, [detailData.cotizaciones, innerSearch]);

    const filteredServicios = useMemo(() => {
        const list = detailData.servicios || [];
        const q = innerSearch.trim().toLowerCase();
        return list.filter((s) => {
            if (serviceTypeFilter !== 'all' && s._table !== serviceTypeFilter) return false;
            if (!q) return true;
            return [
                s.folio,
                s.orden_numero,
                s.servicio_numero,
                s._tipo_servicio,
                s.cliente_nombre,
                s.nombre_cliente,
                s.cliente,
                s.equipo_tipo,
                s.equipo_modelo,
                s.sistema_modelo,
                s.marca_principal,
                s.equipo,
                s.modelo,
                s.marca,
                s.estado,
                s.status,
                s.cliente_telefono,
                s.telefono,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q);
        });
    }, [detailData.servicios, serviceTypeFilter, innerSearch]);

    const filteredClientes = useMemo(() => {
        const list = detailData.clientes || [];
        const q = innerSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((c) =>
            [c.nombre, c.empresa, c.telefono, c.email, c.correo, c.direccion]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q)
        );
    }, [detailData.clientes, innerSearch]);

    const filteredProductos = useMemo(() => {
        const list = detailData.productos || [];
        const q = innerSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((p) =>
            [p.nombre, p.descripcion, p.codigo, p.sku, p.categoria]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(q)
        );
    }, [detailData.productos, innerSearch]);

    const detailTabs = [
        { id: 'resumen', label: 'Resumen' },
        { id: 'cotizaciones', label: `Cotizaciones (${metrics.cotizacionesCount ?? 0})` },
        { id: 'servicios', label: `Servicios (${metrics.serviciosCount ?? 0})` },
        { id: 'clientes', label: `Clientes (${metrics.clientesCount ?? 0})` },
        { id: 'notas', label: `Notas (${metrics.notasVentaCount ?? 0})` },
        { id: 'productos', label: `Productos (${metrics.productosCount ?? 0})` },
        {
            id: 'citas_garantias',
            label: `Citas/Garantías (${(metrics.citasCount ?? 0) + (metrics.garantiasCount ?? 0)})`,
        },
    ];

    return (
        <div className="space-y-6">
            {/* Barra de acción superior */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                        <Database className="w-4 h-4 text-sky-400" />
                        Informes de Supabase por Usuario
                    </h2>
                    <p className="text-xs text-slate-400">
                        Selecciona cualquier usuario para inspeccionar sus cotizaciones, servicios, clientes, notas y configuración
                    </p>
                </div>
                <button
                    onClick={() => {
                        fetchUsers();
                        if (selectedUserId) fetchUserDetail(selectedUserId);
                    }}
                    disabled={loadingUsers || loadingDetail}
                    className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
                >
                    <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingUsers || loadingDetail ? 'animate-spin text-sky-400' : ''}`}
                    />
                    Actualizar informes
                </button>
            </div>

            {usersError && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {usersError}
                </div>
            )}

            {/* KPIs globales de Supabase */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                        <span>Usuarios totales</span>
                        <Users className="w-4 h-4 text-sky-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                        {totals.totalUsers ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        Activos trial: <strong className="text-emerald-400">{totals.trialActiveUsers ?? 0}</strong>
                    </div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                        <span>Usuarios Premium</span>
                        <Crown className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                        {totals.premiumUsers ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        Vencidos: <strong className="text-slate-300">{totals.trialExpiredUsers ?? 0}</strong>
                    </div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                        <span>Cotizaciones</span>
                        <FileText className="w-4 h-4 text-indigo-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                        {totals.totalCotizaciones ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">En toda la plataforma</div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                        <span>Servicios</span>
                        <Wrench className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                        {totals.totalServicios ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">6 categorías combinadas</div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 col-span-2 lg:col-span-1">
                    <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                        <span>Notas / Clientes</span>
                        <Receipt className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                        {totals.totalNotasVenta ?? 0}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                        Clientes: <strong className="text-slate-200">{totals.totalClientes ?? 0}</strong>
                    </div>
                </div>
            </div>

            {/* Layout Maestro - Detalle */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Columna Izquierda: Lista de Usuarios */}
                <div className="lg:col-span-4 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[760px]">
                    <div className="p-4 border-b border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-white">
                                Usuarios ({filteredUsers.length})
                            </h3>
                        </div>

                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={userSearch}
                                onChange={(e) => setUserSearch(e.target.value)}
                                placeholder="Buscar por correo, empresa o ID..."
                                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                            />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            {[
                                { id: 'all', label: 'Todos' },
                                { id: 'premium', label: 'Premium' },
                                { id: 'trial_active', label: 'Trial' },
                                { id: 'trial_expired', label: 'Vencidos' },
                            ].map((f) => (
                                <button
                                    key={f.id}
                                    onClick={() => setStatusFilter(f.id)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                                        statusFilter === f.id
                                            ? 'bg-sky-600 text-white'
                                            : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="overflow-y-auto divide-y divide-slate-800/70 flex-1">
                        {loadingUsers && !usersData ? (
                            <div className="p-8 text-center text-xs text-slate-400">
                                Cargando usuarios de Supabase...
                            </div>
                        ) : filteredUsers.length === 0 ? (
                            <div className="p-8 text-center text-xs text-slate-500">
                                No se encontraron usuarios.
                            </div>
                        ) : (
                            filteredUsers.map((u) => {
                                const isSelected = selectedUserId === u.id;
                                return (
                                    <button
                                        key={u.id}
                                        type="button"
                                        onClick={() => handleSelectUser(u.id)}
                                        className={`w-full text-left p-4 transition-colors ${
                                            isSelected
                                                ? 'bg-sky-500/15 border-l-2 border-l-sky-400'
                                                : 'hover:bg-slate-800/50'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-white truncate">
                                                    {u.email || '(Sin correo)'}
                                                </div>
                                                {u.company_name && (
                                                    <div className="text-[11px] text-sky-300 truncate mt-0.5 flex items-center gap-1">
                                                        <Building2 className="w-3 h-3 shrink-0" />
                                                        {u.company_name}
                                                    </div>
                                                )}
                                            </div>
                                            <SubscriptionBadge status={u.subscription_status} />
                                        </div>

                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-[11px] text-slate-400">
                                            <span>
                                                Cotiz: <strong className="text-slate-200">{u.counts.cotizaciones}</strong>
                                            </span>
                                            <span>
                                                Serv: <strong className="text-slate-200">{u.counts.servicios}</strong>
                                            </span>
                                            <span>
                                                Cli: <strong className="text-slate-200">{u.counts.clientes}</strong>
                                            </span>
                                            <span>
                                                Notas: <strong className="text-slate-200">{u.counts.notas_venta}</strong>
                                            </span>
                                        </div>

                                        <div className="text-[10px] text-slate-500 mt-1.5">
                                            Último acceso: {formatDateTime(u.last_sign_in_at)}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* Columna Derecha: Expediente del Usuario */}
                <div className="lg:col-span-8 bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden min-h-[520px]">
                    {!selectedUserId ? (
                        <div className="h-full min-h-[520px] flex flex-col items-center justify-center p-8 text-center">
                            <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-sky-400 mb-4">
                                <UserCheck className="w-7 h-7" />
                            </div>
                            <h3 className="text-base font-bold text-white">Selecciona un usuario</h3>
                            <p className="text-xs text-slate-400 max-w-sm mt-1">
                                Haz clic en cualquier usuario de la lista izquierda para cargar sus cotizaciones,
                                servicios, clientes, notas de venta, productos, citas y garantías.
                            </p>
                        </div>
                    ) : loadingDetail ? (
                        <div className="h-full min-h-[520px] flex flex-col items-center justify-center p-8 text-slate-400 gap-3">
                            <RefreshCw className="w-6 h-6 animate-spin text-sky-400" />
                            <span className="text-xs">Cargando información completa del usuario...</span>
                        </div>
                    ) : detailError ? (
                        <div className="p-6 text-sm text-rose-300">{detailError}</div>
                    ) : selectedUser ? (
                        <div className="flex flex-col">
                            {/* Cabecera del usuario */}
                            <div className="p-5 border-b border-slate-800 bg-slate-950/40">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-base font-extrabold text-white break-all">
                                                {selectedUser.email}
                                            </h3>
                                            <SubscriptionBadge status={selectedUser.subscription_status} />
                                        </div>
                                        {(selectedUser.empresa?.nombre || selectedUser.empresa?.nombre_empresa) && (
                                            <p className="text-xs text-sky-300 font-semibold mt-1 flex items-center gap-1.5">
                                                <Building2 className="w-3.5 h-3.5" />
                                                {selectedUser.empresa.nombre || selectedUser.empresa.nombre_empresa}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400 mt-2">
                                            <span>Registro: {formatDateTime(selectedUser.created_at)}</span>
                                            <span>Último acceso: {formatDateTime(selectedUser.last_sign_in_at)}</span>
                                            <span>Proveedor: {selectedUser.provider}</span>
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-500 mt-1 break-all">
                                            UID: {selectedUser.id}
                                        </div>
                                    </div>

                                    <button
                                        onClick={exportUserJson}
                                        className="shrink-0 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
                                    >
                                        <Download className="w-3.5 h-3.5" />
                                        Exportar JSON
                                    </button>
                                </div>

                                {/* Sub-pestañas */}
                                <div className="flex flex-wrap gap-1.5 mt-4">
                                    {detailTabs.map((t) => (
                                        <button
                                            key={t.id}
                                            onClick={() => {
                                                setDetailTab(t.id);
                                                setActiveDoc(null);
                                                setInnerSearch('');
                                            }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                                detailTab === t.id
                                                    ? 'bg-sky-600 text-white shadow'
                                                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                                            }`}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Contenido de sub-pestaña */}
                            <div className="p-5">
                                {/* RESUMEN */}
                                {detailTab === 'resumen' && (
                                    <div className="space-y-5">
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                                                <span className="text-[11px] text-slate-400">Cotizaciones</span>
                                                <div className="text-xl font-black text-white mt-1">
                                                    {metrics.cotizacionesCount ?? 0}
                                                </div>
                                                <div className="text-[11px] text-sky-400 font-mono mt-0.5">
                                                    {formatMoney(metrics.cotizacionesTotalMonto)}
                                                </div>
                                                <div className="text-[10px] text-slate-500 mt-1">
                                                    ✔ {metrics.cotizacionesAceptadas ?? 0} · ✖ {metrics.cotizacionesRechazadas ?? 0}
                                                </div>
                                            </div>

                                            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                                                <span className="text-[11px] text-slate-400">Servicios</span>
                                                <div className="text-xl font-black text-white mt-1">
                                                    {metrics.serviciosCount ?? 0}
                                                </div>
                                                <div className="text-[11px] text-cyan-400 font-mono mt-0.5">
                                                    {formatMoney(metrics.serviciosTotalMonto)}
                                                </div>
                                                <div className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                                                    <Image className="w-3 h-3" /> {metrics.fotosCount ?? 0} fotos
                                                </div>
                                            </div>

                                            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                                                <span className="text-[11px] text-slate-400">Notas de Venta</span>
                                                <div className="text-xl font-black text-white mt-1">
                                                    {metrics.notasVentaCount ?? 0}
                                                </div>
                                                <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                                                    {formatMoney(metrics.notasTotalMonto)}
                                                </div>
                                            </div>

                                            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                                                <span className="text-[11px] text-slate-400">Catálogo y Agenda</span>
                                                <div className="text-xs text-slate-200 mt-1.5 space-y-0.5">
                                                    <div>Clientes: <strong>{metrics.clientesCount ?? 0}</strong></div>
                                                    <div>Productos: <strong>{metrics.productosCount ?? 0}</strong></div>
                                                    <div>Citas: <strong>{metrics.citasCount ?? 0}</strong> · Gar: <strong>{metrics.garantiasCount ?? 0}</strong></div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Desglose de servicios por tipo */}
                                        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                                            <h4 className="text-xs font-bold text-slate-200 mb-3">
                                                Servicios por categoría
                                            </h4>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-center">
                                                {[
                                                    { label: 'PC / Laptop', count: metrics.serviciosPorTipo?.pc ?? 0 },
                                                    { label: 'Celulares', count: metrics.serviciosPorTipo?.celulares ?? 0 },
                                                    { label: 'Impresoras', count: metrics.serviciosPorTipo?.impresoras ?? 0 },
                                                    { label: 'Redes', count: metrics.serviciosPorTipo?.redes ?? 0 },
                                                    { label: 'CCTV', count: metrics.serviciosPorTipo?.cctv ?? 0 },
                                                    { label: 'Cercos', count: metrics.serviciosPorTipo?.cercos ?? 0 },
                                                ].map((item) => (
                                                    <div
                                                        key={item.label}
                                                        className="bg-slate-900 border border-slate-800 rounded-lg p-2.5"
                                                    >
                                                        <div className="text-lg font-black text-white">{item.count}</div>
                                                        <div className="text-[10px] text-slate-400">{item.label}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Configuración de empresa */}
                                        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                                            <h4 className="text-xs font-bold text-slate-200 mb-3">
                                                Datos de Empresa (`configuracion_empresa`)
                                            </h4>
                                            {selectedUser.empresa ? (
                                                <RawRecordDetails record={selectedUser.empresa} />
                                            ) : (
                                                <p className="text-xs text-slate-500">
                                                    Este usuario aún no tiene configuración de empresa guardada.
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* COTIZACIONES */}
                                {detailTab === 'cotizaciones' && (
                                    <div className="space-y-3">
                                        <div className="relative max-w-sm">
                                            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                value={innerSearch}
                                                onChange={(e) => setInnerSearch(e.target.value)}
                                                placeholder="Buscar por folio, cliente, empresa..."
                                                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                                            />
                                        </div>

                                        <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                                                    <tr>
                                                        <th className="py-2.5 px-3">Folio</th>
                                                        <th className="py-2.5 px-3">Cliente</th>
                                                        <th className="py-2.5 px-3">Estado</th>
                                                        <th className="py-2.5 px-3">Fecha</th>
                                                        <th className="py-2.5 px-3 text-right">Total</th>
                                                        <th className="py-2.5 px-3 text-right">Ver</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-800/70">
                                                    {filteredCotizaciones.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={6} className="py-8 text-center text-slate-500">
                                                                Sin cotizaciones registradas.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        filteredCotizaciones.map((c) => (
                                                            <tr
                                                                key={c.id}
                                                                onClick={() => setActiveDoc({ type: 'cotizacion', record: c })}
                                                                className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                                                            >
                                                                <td className="py-2.5 px-3 font-mono text-sky-400 font-bold">
                                                                    #{c.folio || '—'}
                                                                </td>
                                                                <td className="py-2.5 px-3">
                                                                    <div className="text-slate-100 font-medium">
                                                                        {c.nombre_cliente || '—'}
                                                                    </div>
                                                                    {(c.empresa_cliente || c.empresa || c.titulo) && (
                                                                        <div className="text-[10px] text-slate-400 truncate max-w-[220px]">
                                                                            {c.titulo || c.empresa_cliente || c.empresa}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td className="py-2.5 px-3">
                                                                    <QuoteStatusBadge status={c.aceptada_rechazada} />
                                                                </td>
                                                                <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                                                    {c.fecha || formatShortDate(c.created_at)}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                                                    {formatMoney(c.total)}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-right">
                                                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 text-sky-300 text-[11px] font-semibold">
                                                                        <Eye className="w-3.5 h-3.5" /> Ver
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* SERVICIOS */}
                                {detailTab === 'servicios' && (
                                    <div className="space-y-3">
                                        <div className="flex flex-col sm:flex-row gap-2 justify-between">
                                            <div className="flex flex-wrap gap-1.5">
                                                {[
                                                    { id: 'all', label: 'Todos' },
                                                    { id: 'servicios_pc', label: 'PC' },
                                                    { id: 'servicios_celulares', label: 'Celulares' },
                                                    { id: 'servicios_impresoras', label: 'Impresoras' },
                                                    { id: 'servicios_redes', label: 'Redes' },
                                                    { id: 'servicios_cctv', label: 'CCTV' },
                                                    { id: 'servicios_cercos_electricos', label: 'Cercos' },
                                                ].map((t) => (
                                                    <button
                                                        key={t.id}
                                                        onClick={() => setServiceTypeFilter(t.id)}
                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                                                            serviceTypeFilter === t.id
                                                                ? 'bg-cyan-600 text-white'
                                                                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                                                        }`}
                                                    >
                                                        {t.label}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="relative sm:w-60">
                                                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                                <input
                                                    type="text"
                                                    value={innerSearch}
                                                    onChange={(e) => setInnerSearch(e.target.value)}
                                                    placeholder="Buscar servicio..."
                                                    className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none"
                                                />
                                            </div>
                                        </div>

                                        <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                                                    <tr>
                                                        <th className="py-2.5 px-3">Folio / Tipo</th>
                                                        <th className="py-2.5 px-3">Cliente</th>
                                                        <th className="py-2.5 px-3">Estado</th>
                                                        <th className="py-2.5 px-3">Fecha</th>
                                                        <th className="py-2.5 px-3 text-right">Total</th>
                                                        <th className="py-2.5 px-3 text-right">Ver</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-800/70">
                                                    {filteredServicios.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={6} className="py-8 text-center text-slate-500">
                                                                Sin servicios en esta categoría.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        filteredServicios.map((s) => {
                                                            const rowKey = `${s._table}-${s.id}`;
                                                            const totalVal =
                                                                s.total ?? s.costo_total ?? s.precio_total ?? s.presupuesto ?? 0;
                                                            const folioNum = s.folio || s.orden_numero || s.servicio_numero || '—';
                                                            const equipoInfo = [
                                                                s.equipo_tipo || s.equipo,
                                                                s.marca_principal || s.marca,
                                                                s.equipo_modelo || s.sistema_modelo || s.modelo,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' ');
                                                            return (
                                                                <tr
                                                                    key={rowKey}
                                                                    onClick={() => setActiveDoc({ type: 'servicio', record: s })}
                                                                    className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                                                                >
                                                                    <td className="py-2.5 px-3">
                                                                        <div className="font-mono text-cyan-400 font-bold">
                                                                            #{folioNum}
                                                                        </div>
                                                                        <div className="text-[10px] text-slate-400">
                                                                            {s._tipo_servicio}
                                                                        </div>
                                                                    </td>
                                                                    <td className="py-2.5 px-3">
                                                                        <div className="text-slate-100 font-medium">
                                                                            {s.cliente_nombre || s.nombre_cliente || s.cliente || '—'}
                                                                        </div>
                                                                        {equipoInfo && (
                                                                            <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                                                                                {equipoInfo}
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                    <td className="py-2.5 px-3">
                                                                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 text-[10px] font-semibold">
                                                                            {s.estado || s.status || '—'}
                                                                        </span>
                                                                    </td>
                                                                    <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                                                        {s.fecha || s.servicio_fecha || formatShortDate(s.created_at)}
                                                                    </td>
                                                                    <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                                                        {formatMoney(totalVal)}
                                                                    </td>
                                                                    <td className="py-2.5 px-3 text-right">
                                                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 text-[11px] font-semibold">
                                                                            <Eye className="w-3.5 h-3.5" /> Ver
                                                                        </span>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* CLIENTES */}
                                {detailTab === 'clientes' && (
                                    <div className="space-y-3">
                                        <div className="relative max-w-sm">
                                            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                value={innerSearch}
                                                onChange={(e) => setInnerSearch(e.target.value)}
                                                placeholder="Buscar cliente..."
                                                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                                            />
                                        </div>
                                        <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                                                    <tr>
                                                        <th className="py-2.5 px-3">Nombre</th>
                                                        <th className="py-2.5 px-3">Empresa</th>
                                                        <th className="py-2.5 px-3">Teléfono</th>
                                                        <th className="py-2.5 px-3">Correo</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-800/70">
                                                    {filteredClientes.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={4} className="py-8 text-center text-slate-500">
                                                                Sin clientes registrados.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        filteredClientes.map((c) => (
                                                            <tr key={c.id} className="hover:bg-slate-800/30">
                                                                <td className="py-2.5 px-3 text-slate-100 font-medium">
                                                                    {c.nombre || '—'}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-slate-300">
                                                                    {c.empresa || '—'}
                                                                </td>
                                                                <td className="py-2.5 px-3 font-mono text-slate-300">
                                                                    {c.telefono || '—'}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-slate-400">
                                                                    {c.email || c.correo || '—'}
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* NOTAS DE VENTA */}
                                {detailTab === 'notas' && (
                                    <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                                                <tr>
                                                    <th className="py-2.5 px-3">Folio</th>
                                                    <th className="py-2.5 px-3">Cliente</th>
                                                    <th className="py-2.5 px-3">Fecha</th>
                                                    <th className="py-2.5 px-3">Estado</th>
                                                    <th className="py-2.5 px-3 text-right">Total</th>
                                                    <th className="py-2.5 px-3 text-right">Ver</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-800/70">
                                                {(detailData.notas_venta || []).length === 0 ? (
                                                    <tr>
                                                        <td colSpan={6} className="py-8 text-center text-slate-500">
                                                            Sin notas de venta registradas.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    (detailData.notas_venta || []).map((n) => (
                                                        <tr
                                                            key={n.id}
                                                            onClick={() => setActiveDoc({ type: 'nota', record: n })}
                                                            className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                                                        >
                                                            <td className="py-2.5 px-3 font-mono text-emerald-400 font-bold">
                                                                #{n.folio || '—'}
                                                            </td>
                                                            <td className="py-2.5 px-3 text-slate-100 font-medium">
                                                                {n.cliente_nombre || n.nombre_cliente || n.cliente || '—'}
                                                            </td>
                                                            <td className="py-2.5 px-3 text-slate-400">
                                                                {n.fecha || formatShortDate(n.created_at)}
                                                            </td>
                                                            <td className="py-2.5 px-3 text-slate-300">
                                                                {n.metodo_pago || n.estado || '—'}
                                                            </td>
                                                            <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                                                {formatMoney(n.total)}
                                                            </td>
                                                            <td className="py-2.5 px-3 text-right">
                                                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">
                                                                    <Eye className="w-3.5 h-3.5" /> Ver
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {/* PRODUCTOS */}
                                {detailTab === 'productos' && (
                                    <div className="space-y-3">
                                        <div className="relative max-w-sm">
                                            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                value={innerSearch}
                                                onChange={(e) => setInnerSearch(e.target.value)}
                                                placeholder="Buscar producto..."
                                                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                                            />
                                        </div>
                                        <div className="overflow-x-auto border border-slate-800 rounded-xl">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                                                    <tr>
                                                        <th className="py-2.5 px-3">Producto</th>
                                                        <th className="py-2.5 px-3">Categoría / Código</th>
                                                        <th className="py-2.5 px-3 text-right">Precio</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-800/70">
                                                    {filteredProductos.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={3} className="py-8 text-center text-slate-500">
                                                                Sin productos registrados.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        filteredProductos.map((p) => (
                                                            <tr key={p.id} className="hover:bg-slate-800/30">
                                                                <td className="py-2.5 px-3">
                                                                    <div className="text-slate-100 font-medium">
                                                                        {p.nombre || p.descripcion || '—'}
                                                                    </div>
                                                                    {p.descripcion && p.nombre && (
                                                                        <div className="text-[10px] text-slate-400 truncate max-w-md">
                                                                            {p.descripcion}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-slate-400">
                                                                    {[p.categoria, p.codigo || p.sku]
                                                                        .filter(Boolean)
                                                                        .join(' · ') || '—'}
                                                                </td>
                                                                <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                                                    {formatMoney(p.precio ?? p.precio_unitario ?? 0)}
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* CITAS Y GARANTÍAS */}
                                {detailTab === 'citas_garantias' && (
                                    <div className="space-y-5">
                                        <div>
                                            <h4 className="text-xs font-bold text-slate-200 mb-2 flex items-center gap-1.5">
                                                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                                                Citas ({(detailData.citas || []).length})
                                            </h4>
                                            {(detailData.citas || []).length === 0 ? (
                                                <p className="text-xs text-slate-500">Sin citas registradas.</p>
                                            ) : (
                                                <div className="space-y-2">
                                                    {(detailData.citas || []).map((c) => (
                                                        <div
                                                            key={c.id}
                                                            className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-xs flex flex-wrap justify-between gap-2"
                                                        >
                                                            <div>
                                                                <div className="font-semibold text-white">
                                                                    {c.titulo || c.nombre_cliente || c.cliente || 'Cita'}
                                                                </div>
                                                                <div className="text-[11px] text-slate-400">
                                                                    {c.descripcion || c.notas || c.direccion || '—'}
                                                                </div>
                                                            </div>
                                                            <div className="text-right text-[11px] text-sky-300 font-mono">
                                                                {c.fecha || formatShortDate(c.created_at)}{' '}
                                                                {c.hora ? `· ${c.hora}` : ''}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <div>
                                            <h4 className="text-xs font-bold text-slate-200 mb-2 flex items-center gap-1.5">
                                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                                Garantías de Dispositivos ({(detailData.garantias || []).length})
                                            </h4>
                                            {(detailData.garantias || []).length === 0 ? (
                                                <p className="text-xs text-slate-500">Sin garantías registradas.</p>
                                            ) : (
                                                <div className="space-y-2">
                                                    {(detailData.garantias || []).map((g) => (
                                                        <div
                                                            key={g.id}
                                                            className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-xs flex flex-wrap justify-between gap-2"
                                                        >
                                                            <div>
                                                                <div className="font-semibold text-white">
                                                                    {[g.marca, g.modelo].filter(Boolean).join(' ') || 'Dispositivo'}
                                                                </div>
                                                                <div className="text-[11px] text-slate-400 font-mono">
                                                                    S/N: {g.numero_serie || '—'} · {g.tipo_servicio || ''}
                                                                </div>
                                                            </div>
                                                            <div className="text-right text-[11px] text-emerald-300">
                                                                {g.fecha_fin_garantia
                                                                    ? `Vence: ${formatShortDate(g.fecha_fin_garantia)}`
                                                                    : formatShortDate(g.created_at)}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : null}
                </div>
            </div>

            <SupabaseDocumentModal
                doc={activeDoc}
                empresa={selectedUser?.empresa}
                fotos={detailData.fotos || []}
                onClose={() => setActiveDoc(null)}
            />
        </div>
    );
}
