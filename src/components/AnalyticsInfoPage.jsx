import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Lock,
    Eye,
    EyeOff,
    RefreshCw,
    LogOut,
    Users,
    Activity,
    Clock,
    Globe,
    Smartphone,
    Monitor,
    Tablet,
    Bot,
    MapPin,
    ExternalLink,
    Download,
    Search,
    ChevronDown,
    ChevronUp,
    MousePointerClick,
    Phone,
    MessageCircle,
    ArrowUpRight,
    ShieldCheck,
    BarChart3,
    Layers,
    Database,
} from 'lucide-react';
import SupabaseReportsTab from './SupabaseReportsTab';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const TOKEN_STORAGE_KEY = 'cubi_info_session_token_v1';

const RANGE_OPTIONS = [
    { id: '24h', label: 'Últimas 24h' },
    { id: '7d', label: '7 días' },
    { id: '30d', label: '30 días' },
    { id: '90d', label: '90 días' },
    { id: 'all', label: 'Todo' },
];

function formatDuration(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    if (mins < 60) return `${mins}m ${rem}s`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
}

function formatDateTime(iso) {
    if (!iso) return '—';
    try {
        return new Intl.DateTimeFormat('es-MX', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        }).format(new Date(iso));
    } catch {
        return iso;
    }
}

function formatBucketLabel(bucket, range) {
    if (!bucket) return '';
    if (range === '24h') {
        // YYYY-MM-DDTHH:00 -> HH:00
        return bucket.slice(11, 16);
    }
    // YYYY-MM-DD -> DD/MM
    const parts = bucket.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
    return bucket;
}

function DeviceIcon({ type, className = 'w-4 h-4' }) {
    if (type === 'mobile') return <Smartphone className={className} />;
    if (type === 'tablet') return <Tablet className={className} />;
    if (type === 'bot') return <Bot className={className} />;
    return <Monitor className={className} />;
}

function DeviceLabel(type) {
    if (type === 'mobile') return 'Móvil';
    if (type === 'tablet') return 'Tablet';
    if (type === 'bot') return 'Bot';
    return 'Escritorio';
}

function EventLabel(type) {
    const map = {
        whatsapp_click: 'Clic WhatsApp',
        phone_click: 'Clic Teléfono',
        email_click: 'Clic Correo',
        quote_open: 'Botón Cotizar',
    };
    return map[type] || type;
}

function BreakdownCard({ title, icon: Icon, items = [], total = 0, formatLabel }) {
    const maxCount = items.length > 0 ? Math.max(...items.map((i) => i.count), 1) : 1;

    return (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col">
            <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                    <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-100">{title}</h3>
            </div>

            {items.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">Sin datos en este periodo</p>
            ) : (
                <div className="space-y-3">
                    {items.map((item) => {
                        const pctBar = Math.round((item.count / maxCount) * 100);
                        const pctTotal = total > 0 ? Math.round((item.count / total) * 100) : 0;
                        const labelText = formatLabel ? formatLabel(item.label) : item.label;
                        return (
                            <div key={item.label} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-slate-200 font-medium truncate" title={labelText}>
                                        {labelText}
                                    </span>
                                    <span className="text-slate-400 font-mono shrink-0">
                                        <strong className="text-white">{item.count}</strong>
                                        {total > 0 && <span className="text-slate-500 ml-1">({pctTotal}%)</span>}
                                    </span>
                                </div>
                                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 rounded-full transition-all duration-500"
                                        style={{ width: `${Math.max(4, pctBar)}%` }}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

async function callAnalyticsApi(payload, token = null) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error('Falta configurar VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY.');
    }

    const headers = {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    };
    if (token) {
        headers['x-info-token'] = token;
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/analytics-info`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data?.error || `Error HTTP ${res.status}`);
        err.status = res.status;
        throw err;
    }
    return data;
}

export default function AnalyticsInfoPage() {
    const [token, setToken] = useState(() => {
        try {
            return sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
        } catch {
            return '';
        }
    });
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState('');

    const [activeSection, setActiveSection] = useState('analytics'); // 'analytics' | 'supabase'
    const [range, setRange] = useState('7d');
    const [includeBots, setIncludeBots] = useState(false);
    const [stats, setStats] = useState(null);
    const [loadingStats, setLoadingStats] = useState(false);
    const [statsError, setStatsError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedVisitId, setExpandedVisitId] = useState(null);

    // Asegurar meta noindex/nofollow en esta ruta privada
    useEffect(() => {
        const prevTitle = document.title;
        document.title = token ? 'Analítica · CUBI Servicios' : 'Acceso Restringido';

        let meta = document.querySelector('meta[name="robots"]');
        const created = !meta;
        const prevContent = meta?.getAttribute('content') || '';
        if (!meta) {
            meta = document.createElement('meta');
            meta.setAttribute('name', 'robots');
            document.head.appendChild(meta);
        }
        meta.setAttribute('content', 'noindex, nofollow, noarchive');

        return () => {
            document.title = prevTitle;
            if (created && meta) {
                meta.remove();
            } else if (meta) {
                meta.setAttribute('content', prevContent);
            }
        };
    }, [token]);

    const handleLogout = useCallback(() => {
        try {
            sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {}
        setToken('');
        setStats(null);
        setPassword('');
        setStatsError('');
    }, []);

    const fetchStats = useCallback(
        async (activeToken, activeRange, activeBots) => {
            if (!activeToken) return;
            setLoadingStats(true);
            setStatsError('');
            try {
                const data = await callAnalyticsApi(
                    { action: 'stats', range: activeRange, includeBots: activeBots },
                    activeToken
                );
                setStats(data);
            } catch (err) {
                if (err.status === 401) {
                    handleLogout();
                    setAuthError('Tu sesión expiró. Ingresa la contraseña nuevamente.');
                } else {
                    setStatsError(err.message || 'No se pudieron cargar las estadísticas.');
                }
            } finally {
                setLoadingStats(false);
            }
        },
        [handleLogout]
    );

    useEffect(() => {
        if (token) {
            fetchStats(token, range, includeBots);
        }
    }, [token, range, includeBots, fetchStats]);

    const handleLogin = async (e) => {
        e.preventDefault();
        if (!password.trim()) return;
        setAuthLoading(true);
        setAuthError('');
        try {
            const data = await callAnalyticsApi({ action: 'login', password });
            if (data?.ok && data?.token) {
                try {
                    sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
                } catch {}
                setToken(data.token);
                setPassword('');
            } else {
                setAuthError('No se pudo iniciar sesión.');
            }
        } catch (err) {
            setAuthError(err.message || 'Contraseña incorrecta.');
        } finally {
            setAuthLoading(false);
        }
    };

    const filteredVisits = useMemo(() => {
        const list = stats?.recentVisits || [];
        const q = searchQuery.trim().toLowerCase();
        if (!q) return list;
        return list.filter((v) => {
            const haystack = [
                v.path,
                v.city,
                v.region,
                v.country,
                v.ip_address,
                v.isp,
                v.browser,
                v.os,
                v.device_type,
                v.referrer_domain,
                v.utm_source,
                v.utm_campaign,
                v.hostname,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [stats, searchQuery]);

    const exportCsv = () => {
        const rows = filteredVisits;
        if (!rows.length) return;
        const headers = [
            'Fecha',
            'Ruta',
            'IP',
            'Ciudad',
            'Estado',
            'Pais',
            'ISP',
            'Dispositivo',
            'SO',
            'Navegador',
            'Origen',
            'UTM Source',
            'UTM Campaign',
            'Duracion (s)',
            'Scroll (%)',
            'Recurrente',
            'Bot',
        ];
        const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
        const csvLines = [
            headers.join(','),
            ...rows.map((v) =>
                [
                    v.created_at,
                    v.path,
                    v.ip_address,
                    v.city,
                    v.region,
                    v.country,
                    v.isp,
                    v.device_type,
                    v.os,
                    v.browser,
                    v.referrer_domain || 'Directo',
                    v.utm_source || '',
                    v.utm_campaign || '',
                    v.duration_seconds,
                    v.max_scroll_pct,
                    v.is_returning ? 'Si' : 'No',
                    v.is_bot ? 'Si' : 'No',
                ]
                    .map(escapeCell)
                    .join(',')
            ),
        ];

        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cubi-visitas-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // ==================== PANTALLA DE CONTRASEÑA ====================
    if (!token) {
        return (
            <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
                <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-7 shadow-2xl">
                    <div className="flex flex-col items-center text-center mb-6">
                        <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400 mb-3">
                            <Lock className="w-6 h-6" />
                        </div>
                        <h1 className="text-lg font-bold text-white tracking-tight">Acceso Privado</h1>
                        <p className="text-xs text-slate-400 mt-1">
                            Ingresa la contraseña para consultar las estadísticas de cubiservicios.lat
                        </p>
                    </div>

                    <form onSubmit={handleLogin} className="space-y-4">
                        <div className="relative">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Contraseña"
                                autoFocus
                                autoComplete="current-password"
                                className="w-full bg-slate-950 border border-slate-700 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 rounded-xl px-4 py-3 pr-11 text-sm text-white placeholder-slate-500 outline-none transition"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
                                tabIndex={-1}
                            >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                        </div>

                        {authError && (
                            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
                                {authError}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={authLoading || !password.trim()}
                            className="w-full bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm py-3 rounded-xl transition flex items-center justify-center gap-2"
                        >
                            {authLoading ? (
                                <>
                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                    Verificando...
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="w-4 h-4" />
                                    Entrar
                                </>
                            )}
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    // ==================== DASHBOARD DE ANALÍTICA ====================
    const summary = stats?.summary || {};
    const timeline = stats?.timeline || [];
    const breakdowns = stats?.breakdowns || {};
    const maxTimelineVisits = Math.max(...timeline.map((t) => t.visits), 1);

    return (
        <div className="min-h-screen bg-slate-950 text-slate-100 pb-16">
            {/* Header */}
            <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur border-b border-slate-800/80">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-600 flex items-center justify-center text-white shadow-lg shadow-sky-500/20">
                            <BarChart3 className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                                    Analítica · cubiservicios.lat
                                </h1>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                    <span
                                        className={`w-1.5 h-1.5 rounded-full bg-emerald-400 ${
                                            summary.activeLast15m > 0 ? 'animate-pulse' : 'opacity-40'
                                        }`}
                                    />
                                    {summary.activeLast15m || 0} activos (15m)
                                </span>
                            </div>
                            <p className="text-xs text-slate-400">
                                Panel privado protegido · Actualizado{' '}
                                {stats?.generatedAt ? formatDateTime(stats.generatedAt) : '—'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {/* Pestañas principales */}
                        <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
                            <button
                                onClick={() => setActiveSection('analytics')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                                    activeSection === 'analytics'
                                        ? 'bg-sky-600 text-white shadow'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                            >
                                <BarChart3 className="w-3.5 h-3.5" />
                                Analítica Web
                            </button>
                            <button
                                onClick={() => setActiveSection('supabase')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                                    activeSection === 'supabase'
                                        ? 'bg-sky-600 text-white shadow'
                                        : 'text-slate-400 hover:text-slate-200'
                                }`}
                            >
                                <Database className="w-3.5 h-3.5" />
                                Informes Supabase
                            </button>
                        </div>

                        {activeSection === 'analytics' && (
                            <>
                                {/* Selector de rango */}
                                <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
                                    {RANGE_OPTIONS.map((opt) => (
                                        <button
                                            key={opt.id}
                                            onClick={() => setRange(opt.id)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                                range === opt.id
                                                    ? 'bg-sky-600 text-white shadow'
                                                    : 'text-slate-400 hover:text-slate-200'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>

                                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={includeBots}
                                        onChange={(e) => setIncludeBots(e.target.checked)}
                                        className="rounded border-slate-600 bg-slate-800 text-sky-500 focus:ring-0"
                                    />
                                    <Bot className="w-3.5 h-3.5 text-slate-400" />
                                    Bots
                                </label>

                                <button
                                    onClick={() => fetchStats(token, range, includeBots)}
                                    disabled={loadingStats}
                                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
                                    title="Actualizar datos"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin text-sky-400' : ''}`} />
                                    Actualizar
                                </button>

                                <button
                                    onClick={exportCsv}
                                    disabled={!filteredVisits.length}
                                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
                                    title="Exportar visitas a CSV"
                                >
                                    <Download className="w-3.5 h-3.5" />
                                    CSV
                                </button>
                            </>
                        )}

                        <button
                            onClick={handleLogout}
                            className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-300 flex items-center gap-1.5 transition"
                        >
                            <LogOut className="w-3.5 h-3.5" />
                            Salir
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
                {activeSection === 'supabase' ? (
                    <SupabaseReportsTab
                        token={token}
                        callAnalyticsApi={callAnalyticsApi}
                        onUnauthorized={() => {
                            handleLogout();
                            setAuthError('Tu sesión expiró. Ingresa la contraseña nuevamente.');
                        }}
                    />
                ) : (
                    <>
                        {statsError && (
                    <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
                        {statsError}
                    </div>
                )}

                {/* KPIs */}
                <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Visitas totales</span>
                            <Activity className="w-4 h-4 text-sky-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {summary.totalVisits ?? 0}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                            Hoy: <strong className="text-sky-400">{summary.todayVisits ?? 0}</strong>
                        </div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Personas únicas</span>
                            <Users className="w-4 h-4 text-emerald-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {summary.uniqueVisitors ?? 0}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                            Recurrentes: <strong className="text-emerald-400">{summary.returningPct ?? 0}%</strong>
                        </div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Sesiones</span>
                            <Layers className="w-4 h-4 text-indigo-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {summary.uniqueSessions ?? 0}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                            Rebote aprox: <strong className="text-slate-200">{summary.bounceRatePct ?? 0}%</strong>
                        </div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Tiempo promedio</span>
                            <Clock className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {formatDuration(summary.avgDurationSeconds)}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">Por página vista</div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Scroll promedio</span>
                            <ArrowUpRight className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {summary.avgScrollPct ?? 0}%
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">Profundidad leída</div>
                    </div>

                    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
                        <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                            <span>Clics WhatsApp</span>
                            <MessageCircle className="w-4 h-4 text-green-400" />
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-white mt-2">
                            {summary.whatsappClicks ?? 0}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                            Cotizar: <strong className="text-slate-200">{summary.quoteClicks ?? 0}</strong> · Tel:{' '}
                            <strong className="text-slate-200">{summary.phoneClicks ?? 0}</strong>
                        </div>
                    </div>
                </div>

                {/* Gráfica temporal */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h2 className="text-sm font-bold text-white">
                                Visitas por {range === '24h' ? 'hora' : 'día'}
                            </h2>
                            <p className="text-xs text-slate-400">
                                Barra azul: visitas totales · Punto esmeralda: visitantes únicos
                            </p>
                        </div>
                    </div>

                    {timeline.length === 0 ? (
                        <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                            Aún no hay visitas registradas en este rango.
                        </div>
                    ) : (
                        <div className="overflow-x-auto pb-2">
                            <div className="flex items-end gap-2 h-48 min-w-[420px] pt-6">
                                {timeline.map((item) => {
                                    const barPct = Math.max(6, Math.round((item.visits / maxTimelineVisits) * 100));
                                    return (
                                        <div
                                            key={item.bucket}
                                            className="flex-1 flex flex-col items-center justify-end h-full group min-w-[28px]"
                                        >
                                            <div className="text-[10px] font-mono text-slate-300 mb-1 opacity-80 group-hover:opacity-100">
                                                {item.visits}
                                            </div>
                                            <div className="w-full max-w-[36px] flex-1 flex items-end justify-center relative">
                                                <div
                                                    className="w-full rounded-t-lg bg-gradient-to-t from-sky-600 to-cyan-400 group-hover:from-sky-500 group-hover:to-cyan-300 transition-all relative"
                                                    style={{ height: `${barPct}%` }}
                                                    title={`${item.bucket}: ${item.visits} visitas, ${item.uniqueVisitors} personas únicas`}
                                                >
                                                    <span className="sr-only">{item.visits} visitas</span>
                                                </div>
                                            </div>
                                            <div className="text-[10px] text-slate-500 mt-2 truncate max-w-full">
                                                {formatBucketLabel(item.bucket, range)}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* Desgloses */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <BreakdownCard
                        title="Páginas más visitadas"
                        icon={Globe}
                        items={breakdowns.pages}
                        total={summary.totalVisits}
                    />
                    <BreakdownCard
                        title="Orígenes y Campañas (UTM)"
                        icon={ExternalLink}
                        items={breakdowns.referrers}
                        total={summary.totalVisits}
                    />
                    <BreakdownCard
                        title="Ubicaciones (Ciudad / Estado)"
                        icon={MapPin}
                        items={breakdowns.locations}
                        total={summary.totalVisits}
                    />
                    <BreakdownCard
                        title="Dispositivos"
                        icon={Smartphone}
                        items={breakdowns.devices}
                        total={summary.totalVisits}
                        formatLabel={DeviceLabel}
                    />
                    <BreakdownCard
                        title="Navegadores"
                        icon={Monitor}
                        items={breakdowns.browsers}
                        total={summary.totalVisits}
                    />
                    <BreakdownCard
                        title="Sistemas Operativos"
                        icon={Layers}
                        items={breakdowns.operatingSystems}
                        total={summary.totalVisits}
                    />
                </div>

                {/* Segunda fila de desgloses: Eventos, Idiomas, Resoluciones */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <BreakdownCard
                        title="Acciones e Interacciones"
                        icon={MousePointerClick}
                        items={breakdowns.events}
                        total={summary.totalEvents}
                        formatLabel={EventLabel}
                    />
                    <BreakdownCard
                        title="Países"
                        icon={Globe}
                        items={breakdowns.countries}
                        total={summary.totalVisits}
                    />
                    <BreakdownCard
                        title="Resoluciones de pantalla"
                        icon={Monitor}
                        items={breakdowns.screens}
                        total={summary.totalVisits}
                    />
                </div>

                {/* Tabla de visitas recientes */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden">
                    <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <h2 className="text-sm font-bold text-white">
                                Visitas recientes ({filteredVisits.length})
                            </h2>
                            <p className="text-xs text-slate-400">
                                Haz clic en cualquier visita para ver todos los detalles técnicos
                            </p>
                        </div>
                        <div className="relative w-full sm:w-72">
                            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Filtrar por ciudad, IP, ruta, navegador..."
                                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                            />
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                                    <th className="py-3 px-4">Fecha / Hora</th>
                                    <th className="py-3 px-4">Página</th>
                                    <th className="py-3 px-4">Ubicación / IP</th>
                                    <th className="py-3 px-4">Dispositivo</th>
                                    <th className="py-3 px-4">Origen</th>
                                    <th className="py-3 px-4">Engagement</th>
                                    <th className="py-3 px-4 text-right">Detalle</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70 text-xs">
                                {filteredVisits.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-10 text-center text-slate-500">
                                            No hay visitas que coincidan con el filtro.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredVisits.map((v) => {
                                        const isExpanded = expandedVisitId === v.id;
                                        const locationText = [v.city, v.region, v.country_code]
                                            .filter(Boolean)
                                            .join(', ');

                                        return (
                                            <React.Fragment key={v.id}>
                                                <tr
                                                    onClick={() => setExpandedVisitId(isExpanded ? null : v.id)}
                                                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                                                >
                                                    <td className="py-3 px-4 whitespace-nowrap text-slate-300">
                                                        <div>{formatDateTime(v.created_at)}</div>
                                                        <div className="flex items-center gap-1 mt-0.5">
                                                            {v.is_returning && (
                                                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold">
                                                                    Recurrente
                                                                </span>
                                                            )}
                                                            {v.is_bot && (
                                                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-semibold">
                                                                    Bot
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-4 max-w-[200px]">
                                                        <div className="font-mono text-sky-300 truncate" title={v.path}>
                                                            {v.path}
                                                        </div>
                                                        {v.events?.length > 0 && (
                                                            <div className="flex flex-wrap gap-1 mt-1">
                                                                {v.events.slice(0, 3).map((ev, idx) => (
                                                                    <span
                                                                        key={idx}
                                                                        className="px-1.5 py-0.5 rounded bg-green-500/15 text-green-300 text-[10px] font-semibold"
                                                                    >
                                                                        {EventLabel(ev.event_type)}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-4">
                                                        <div className="text-slate-200 font-medium">
                                                            {locationText || 'Ubicación desconocida'}
                                                        </div>
                                                        <div className="text-[11px] font-mono text-slate-500">
                                                            {v.ip_address || '—'}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-4">
                                                        <div className="flex items-center gap-1.5 text-slate-200">
                                                            <DeviceIcon type={v.device_type} className="w-3.5 h-3.5 text-slate-400" />
                                                            <span>{v.browser || '—'}</span>
                                                        </div>
                                                        <div className="text-[11px] text-slate-500">{v.os || '—'}</div>
                                                    </td>
                                                    <td className="py-3 px-4 max-w-[160px] truncate text-slate-300">
                                                        {v.utm_source ? (
                                                            <span className="text-cyan-300">
                                                                UTM: {v.utm_source}
                                                                {v.utm_campaign ? ` / ${v.utm_campaign}` : ''}
                                                            </span>
                                                        ) : (
                                                            v.referrer_domain || 'Directo'
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-4 whitespace-nowrap">
                                                        <div className="text-slate-200 font-mono">
                                                            {formatDuration(v.duration_seconds)}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500">
                                                            Scroll {v.max_scroll_pct ?? 0}%
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-4 text-right text-slate-400">
                                                        {isExpanded ? (
                                                            <ChevronUp className="w-4 h-4 inline" />
                                                        ) : (
                                                            <ChevronDown className="w-4 h-4 inline" />
                                                        )}
                                                    </td>
                                                </tr>

                                                {isExpanded && (
                                                    <tr className="bg-slate-950/70">
                                                        <td colSpan={7} className="p-4">
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px]">
                                                                <div>
                                                                    <span className="text-slate-500 block">URL completa</span>
                                                                    <span className="text-slate-200 break-all font-mono">
                                                                        {v.full_url || v.path}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">Referrer completo</span>
                                                                    <span className="text-slate-200 break-all">
                                                                        {v.referrer || 'Directo (sin referrer)'}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">Proveedor / ISP</span>
                                                                    <span className="text-slate-200">{v.isp || '—'}</span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">Pantalla / Viewport</span>
                                                                    <span className="text-slate-200 font-mono">
                                                                        {v.screen_resolution || '—'} / {v.viewport || '—'}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">Idioma / Zona horaria</span>
                                                                    <span className="text-slate-200">
                                                                        {v.language || '—'} · {v.timezone || '—'}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">Conexión / Host</span>
                                                                    <span className="text-slate-200">
                                                                        {v.connection_type || '—'} · {v.hostname || '—'}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">ID Visitante</span>
                                                                    <span className="text-slate-400 font-mono break-all">
                                                                        {v.visitor_id}
                                                                    </span>
                                                                </div>
                                                                <div>
                                                                    <span className="text-slate-500 block">ID Sesión</span>
                                                                    <span className="text-slate-400 font-mono break-all">
                                                                        {v.session_id}
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            {v.events?.length > 0 && (
                                                                <div className="mt-3 pt-3 border-t border-slate-800">
                                                                    <span className="text-[11px] font-semibold text-slate-400 block mb-1.5">
                                                                        Eventos en esta visita:
                                                                    </span>
                                                                    <div className="flex flex-wrap gap-2">
                                                                        {v.events.map((ev, i) => (
                                                                            <span
                                                                                key={i}
                                                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                                                                            >
                                                                                <strong className="text-emerald-400">
                                                                                    {EventLabel(ev.event_type)}
                                                                                </strong>
                                                                                {ev.event_label && (
                                                                                    <span className="text-slate-400">
                                                                                        · {ev.event_label}
                                                                                    </span>
                                                                                )}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
                    </>
                )}
            </main>
        </div>
    );
}
