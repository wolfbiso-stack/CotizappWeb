import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../utils/supabase';
import { getProgressFromStatus, STATUS_OPTIONS } from '../utils/statusMapper';
import { Loader, User, Phone, Monitor, XCircle, Building2, Mail, MapPin, Wrench, CheckCircle2, Clock, Package, Image as ImageIcon, FileSearch, ClipboardCheck, X, Activity, ChevronLeft, ChevronRight } from 'lucide-react';

const PublicRepairTracking = () => {
    // Modified for Hash Routing compatibility
    const getToken = () => {
        let token = null;

        // Priority 1: Check Hash (e.g., #/track/TOKEN)
        // Some mobile browsers might encode the hash or handle it differently
        const hash = decodeURIComponent(window.location.hash);

        if (hash.includes('/track/')) {
            // Split by '/track/' and take the last part
            const parts = hash.split('/track/');
            if (parts.length > 1) {
                token = parts[1];
            }
        }

        // Priority 2: Check Pathname (e.g., /track/TOKEN)
        if (!token) {
            const path = decodeURIComponent(window.location.pathname);
            if (path.includes('/track/')) {
                const parts = path.split('/track/');
                if (parts.length > 1) {
                    token = parts[1];
                }
            }
        }


        // Clean token from query params, extra hashes, trailing slashes, and common social media tracking params
        if (token) {
            // Remove query parameters starting with ?
            token = token.split('?')[0];

            // Remove hash fragments starting with # (if any remain)
            token = token.split('#')[0];

            // Remove trailing slash
            if (token.endsWith('/')) {
                token = token.slice(0, -1);
            }

            // Remove common tracking parameters (fbclid, etc.) if they somehow got into the path
            if (token.includes('&')) {
                token = token.split('&')[0];
            }

            token = token.trim();
            if (!token || ['null', 'undefined'].includes(token.toLowerCase())) {
                token = null;
            }
        }

        // Debugging log (visible in console)
        console.log('Extracted Token:', token);

        return token;
    };

    const token = getToken();

    const [service, setService] = useState(null);
    const [company, setCompany] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [photos, setPhotos] = useState([]);
    const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(null);
    const [dragStartX, setDragStartX] = useState(null);
    const [dragOffset, setDragOffset] = useState(0);
    const [isDragging, setIsDragging] = useState(false);

    const openPhoto = useCallback((index) => {
        setSelectedPhotoIndex(index);
        setDragOffset(0);
        setDragStartX(null);
        setIsDragging(false);
    }, []);

    const closePhoto = useCallback(() => {
        setSelectedPhotoIndex(null);
        setDragOffset(0);
        setDragStartX(null);
        setIsDragging(false);
    }, []);

    const goToPrevPhoto = useCallback(() => {
        if (photos.length <= 1) return;
        setSelectedPhotoIndex((prev) => (prev === null ? null : (prev - 1 + photos.length) % photos.length));
        setDragOffset(0);
    }, [photos.length]);

    const goToNextPhoto = useCallback(() => {
        if (photos.length <= 1) return;
        setSelectedPhotoIndex((prev) => (prev === null ? null : (prev + 1) % photos.length));
        setDragOffset(0);
    }, [photos.length]);

    useEffect(() => {
        if (selectedPhotoIndex === null) return;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') closePhoto();
            else if (e.key === 'ArrowLeft') goToPrevPhoto();
            else if (e.key === 'ArrowRight') goToNextPhoto();
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [selectedPhotoIndex, closePhoto, goToPrevPhoto, goToNextPhoto]);

    const handleSwipeStart = (clientX) => {
        setDragStartX(clientX);
        setIsDragging(true);
    };

    const handleSwipeMove = (clientX) => {
        if (!isDragging || dragStartX === null) return;
        setDragOffset(clientX - dragStartX);
    };

    const handleSwipeEnd = () => {
        if (!isDragging) return;
        const swipeThreshold = 50;
        if (dragOffset > swipeThreshold) {
            goToPrevPhoto();
        } else if (dragOffset < -swipeThreshold) {
            goToNextPhoto();
        }
        setDragStartX(null);
        setDragOffset(0);
        setIsDragging(false);
    };

    useEffect(() => {
        if (token) {
            fetchData();
        } else {
            setError('Token no proporcionado en la URL');
            setLoading(false);
        }
    }, [token]);

    const fetchData = async () => {
        try {
            setLoading(true);

            // Use RPC to bypass RLS and search all tables efficiently
            // This function is defined in Supabase migrations and has SECURITY DEFINER to allow public access
            const { data, error: rpcError } = await supabase
                .rpc('get_service_by_token', { token_input: token });

            let serviceData = null;

            if (rpcError) {
                console.error('RPC Error:', rpcError);
                // Fallback to direct query if RPC fails (e.g. not deployed yet)
                const tables = [
                    'servicios_pc',
                    'servicios_impresoras',
                    'servicios_celulares',
                    'servicios_cctv',
                    'servicios_redes',
                    'servicios_cercos_electricos',
                    'recepciones'
                ];

                for (const table of tables) {
                    const { data: tableData, error: tableError } = await supabase
                        .from(table)
                        .select('*, user_id')
                        .eq('token', token)
                        .single();

                    if (tableData && !tableError) {
                        serviceData = tableData;
                        break;
                    }
                }

                if (!serviceData) throw new Error('Servicio no encontrado (Fallback)');
            } else if (!data) {
                throw new Error('Servicio no encontrado');
            } else {
                serviceData = data;
            }

            // Normalización de campos para las distintas tablas de servicios (PC, CCTV, Redes, Cercos, Recepciones, etc.)
            if (serviceData) {
                // Si no tiene orden_numero, usa servicio_numero, folio o el id
                serviceData.orden_numero = serviceData.orden_numero || serviceData.servicio_numero || serviceData.folio || serviceData.id || 'N/A';
                // Cercos usa 'estatus' y recepciones no tiene columna status
                serviceData.status = serviceData.status || serviceData.estatus || 'recibido';
                // tecnico viene como 'tecnico' en lugar de 'tecnico_nombre'
                serviceData.tecnico_nombre = serviceData.tecnico_nombre || serviceData.tecnico || 'Pendiente';
                // Campos de diagnóstico/falla (CCTV guarda algunos en contenido_dinamico)
                serviceData.problema_reportado = serviceData.problema_reportado || serviceData.falla_reportada || serviceData.contenido_dinamico?.problema_reportado;
                serviceData.diagnostico_tecnico = serviceData.diagnostico_tecnico || serviceData.diagnostico || serviceData.contenido_dinamico?.diagnostico_tecnico;
                serviceData.trabajo_realizado = serviceData.trabajo_realizado || serviceData.contenido_dinamico?.trabajo_realizado;
                serviceData.equipo_tipo = serviceData.equipo_tipo || serviceData.sistema_tipo || serviceData.tipo_servicio || 'Equipo';
                serviceData.equipo_modelo = serviceData.equipo_modelo || serviceData.sistema_modelo || serviceData.marca_principal || 'N/A';
                serviceData.equipo_serie = serviceData.equipo_serie || serviceData.equipo_imei || 'No reg.';
            }

            setService(serviceData);

            // Fetch company info using the found service data
            if (serviceData && serviceData.user_id) {
                try {
                    const { data: companyDataArray, error: companyError } = await supabase
                        .from('configuracion_empresa')
                        .select('*')
                        .eq('user_id', serviceData.user_id);

                    if (companyDataArray && companyDataArray.length > 0) {
                        setCompany(companyDataArray[0]);
                    }
                } catch (err) {
                    console.log('No company data available', err);
                }

                const normalizePhotos = (items) => {
                    if (!Array.isArray(items)) return [];
                    return items
                        .map((item) => (typeof item === 'string' ? item : item?.uri || item?.url || ''))
                        .filter((uri) => typeof uri === 'string' && uri.trim() !== '');
                };

                // Fetch photos - Now handled by the updated get_service_by_token RPC!
                if (serviceData && Array.isArray(serviceData.fotos_array)) {
                    setPhotos(normalizePhotos(serviceData.fotos_array));
                } else {
                    // Fallback in case they haven't run the SQL script yet
                    try {
                        const { data: photosData, error: photosError } = await supabase
                            .from('servicio_fotos')
                            .select('uri')
                            .eq('servicio_id', serviceData.id);

                        if (photosData && !photosError) {
                            setPhotos(normalizePhotos(photosData));
                        }
                    } catch (err) {
                        console.log('Error fetching photos', err);
                    }
                }
            }
        } catch (err) {
            console.error('Error fetching service:', err);
            setError('No se pudo encontrar el servicio. Verifica el código QR.');
        } finally {
            setLoading(false);
        }
    };

    const formatCurrency = (amount) => {
        return new Intl.NumberFormat('es-MX', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount || 0);
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-100 via-slate-50 to-slate-100 flex items-center justify-center p-4">
                <div className="bg-white/80 backdrop-blur-xl p-8 rounded-2xl shadow-xl border border-white/50 text-center">
                    <Loader className="w-12 h-12 animate-spin text-blue-600 mx-auto mb-4" />
                    <p className="text-slate-600 font-medium animate-pulse">Cargando información del servicio...</p>
                    {/* Debugging info visible during loading */}
                    <div className="mt-4 p-2 bg-slate-100 rounded text-[10px] text-slate-500 font-mono text-left max-w-xs overflow-auto max-h-32">
                        <p>Token: {token || 'null'}</p>
                        <p>Hash: {window.location.hash}</p>
                        <p>Path: {window.location.pathname}</p>
                    </div>
                </div>
            </div>
        );
    }

    if (error || !service) {
        return (
            <div className="min-h-screen bg-slate-50 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-red-50 via-slate-50 to-slate-100 flex items-center justify-center p-4">
                <div className="bg-white/80 backdrop-blur-xl rounded-2xl shadow-2xl p-10 text-center max-w-md border border-white/50">
                    <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
                        <XCircle className="w-10 h-10 text-red-500" />
                    </div>
                    <h1 className="text-2xl font-bold text-slate-800 mb-2">Servicio No Encontrado</h1>
                    <p className="text-slate-600 mb-8 leading-relaxed">{error || 'No pudimos encontrar la información de este servicio. Verifica que el enlace sea correcto.'}</p>

                    {/* Debugging Section for User */}
                    <div className="mb-6 p-3 bg-red-50 border border-red-100 rounded-lg text-left">
                        <p className="text-xs font-bold text-red-800 mb-1">Información de Depuración:</p>
                        <div className="text-[10px] font-mono text-slate-600 space-y-1 break-all">
                            <p><span className="font-bold">Token Intentado:</span> {token || 'No detectado'}</p>
                            <p><span className="font-bold">URL Hash:</span> {window.location.hash}</p>
                            <p><span className="font-bold">URL Path:</span> {window.location.pathname}</p>
                        </div>
                    </div>

                    <button
                        onClick={() => window.location.href = '/'}
                        className="w-full px-6 py-3.5 bg-slate-900 text-white rounded-xl font-bold shadow-lg shadow-slate-900/20 hover:shadow-xl hover:-translate-y-0.5 transition-all"
                    >
                        Volver al Inicio
                    </button>
                </div>
            </div>
        );
    }

    const currentProgress = getProgressFromStatus(service.status);
    const currentStatusIndex = STATUS_OPTIONS.findIndex(s => s.value === service.status?.toLowerCase());
    const displayStatuses = STATUS_OPTIONS.filter(s => s.value !== 'no_reparable').slice(0, 4);

    const getFormattedList = (text) => {
        if (!text) return [];
        try {
            if (typeof text === 'string' && text.trim().startsWith('[') && text.trim().endsWith(']')) {
                const parsed = JSON.parse(text);
                if (Array.isArray(parsed)) {
                    return parsed.filter(s => typeof s === 'string' && s.trim() !== '').map(s => s.trim());
                }
            }
        } catch (e) {
            // Ignore parse errors
        }
        return String(text)
            .split(/[,.\n]+/)
            .filter(s => s.trim() !== '')
            .map(s => s.trim());
    };

    return (
        <div className="min-h-screen bg-slate-50 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-100 via-slate-50 to-slate-100 py-4 px-3 sm:py-8 sm:px-6 lg:px-8 font-sans text-slate-800 pb-20">
            {/* Main Container */}
            <div className="max-w-5xl mx-auto space-y-4 sm:space-y-8">

                {/* Header Card (Glass) - Company Info & Order Number */}
                <div className="bg-white/70 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-xl border border-white/40 overflow-hidden relative group hover:bg-white/80 transition-all duration-500">
                    {/* Decorative top gradient line */}
                    <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500"></div>

                    <div className="p-6 sm:p-10 flex flex-col items-center relative z-10">
                        {/* Company Logo */}
                        {company?.logo_uri ? (
                            <div className="w-24 h-24 sm:w-32 sm:h-32 bg-white rounded-3xl shadow-xl p-3 flex items-center justify-center flex-shrink-0 border border-slate-100 mb-5 relative group-hover:scale-105 transition-transform duration-500">
                                <img src={company.logo_uri} alt="Logo" className="w-full h-full object-contain" />
                            </div>
                        ) : (
                            <div className="w-24 h-24 sm:w-32 sm:h-32 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-3xl shadow-xl shadow-blue-500/30 flex items-center justify-center flex-shrink-0 text-white mb-5 relative group-hover:scale-105 transition-transform duration-500">
                                <Building2 className="w-12 h-12 sm:w-16 sm:h-16" />
                            </div>
                        )}

                        {/* Company Details */}
                        <div className="text-center w-full mb-8">
                            <h1 className="text-2xl sm:text-4xl font-black text-slate-800 tracking-tight leading-tight mb-4">
                                {company?.nombre || 'Centro de Reparaciones'}
                            </h1>
                            
                            <div className="flex flex-col items-center gap-2 sm:gap-3 text-sm sm:text-base text-slate-600 font-medium">
                                {company?.direccion && (
                                    <div className="flex items-center gap-2">
                                        <div className="p-1.5 bg-blue-100 rounded-full text-blue-600"><MapPin className="w-3.5 h-3.5" /></div>
                                        {company.direccion}
                                    </div>
                                )}
                                {company?.telefono && (
                                    <div className="flex items-center gap-2">
                                        <div className="p-1.5 bg-blue-100 rounded-full text-blue-600"><Phone className="w-3.5 h-3.5" /></div>
                                        {company.telefono}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Order Number Badge */}
                        <div className="bg-slate-50/80 backdrop-blur-md px-8 py-4 sm:px-12 sm:py-6 rounded-2xl border border-slate-200/80 text-center shadow-sm w-full max-w-sm">
                            <p className="text-[11px] sm:text-sm font-bold text-slate-400 uppercase tracking-widest mb-1 sm:mb-2">Orden de Servicio</p>
                            <p className="text-4xl sm:text-6xl font-black text-slate-800 tracking-tight">#{service.orden_numero}</p>
                        </div>
                    </div>
                </div>

                {/* Status Timeline - Horizontal */}
                <div className="bg-white/70 backdrop-blur-xl rounded-2xl sm:rounded-3xl shadow-lg border border-white/40 p-5 sm:p-10">
                    {service.status === 'no_reparable' ? (
                        <h2 className="text-lg sm:text-xl font-bold text-red-600 mb-6 sm:mb-10 flex items-center gap-3">
                            <div className="p-2 sm:p-2.5 bg-red-100 rounded-xl text-red-600 shadow-sm">
                                <XCircle className="w-5 h-5 sm:w-6 sm:h-6" />
                            </div>
                            NO se pudo reparar
                        </h2>
                    ) : (
                        <h2 className="text-lg sm:text-xl font-bold text-slate-800 mb-6 sm:mb-10 flex items-center gap-3">
                            <div className="p-2 sm:p-2.5 bg-green-100 rounded-xl text-green-600 shadow-sm">
                                <Clock className="w-5 h-5 sm:w-6 sm:h-6" />
                            </div>
                            Estado del Servicio
                        </h2>
                    )}

                    <div className="relative py-2 sm:py-4">
                        {/* Background Track */}
                        <div className="absolute top-1/2 left-0 right-0 h-2 sm:h-3 bg-slate-100 rounded-full -translate-y-1/2 z-0"></div>

                        {/* Progress Fill */}
                        <div
                            className={`absolute top-1/2 left-0 h-2 sm:h-3 rounded-full -translate-y-1/2 z-0 transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(34,197,94,0.4)] ${service.status === 'no_reparable' ? 'bg-red-500 shadow-red-500/40' : 'bg-green-500 shadow-green-500/40'}`}
                            style={{ width: `${currentProgress}%` }}
                        ></div>

                        <div className="flex justify-between items-center relative z-10 w-full">
                            {displayStatuses.map((status, index) => {
                                const isCompleted = currentProgress >= status.progress;
                                const isCurrent = currentStatusIndex === STATUS_OPTIONS.findIndex(s => s.value === status.value);
                                const isUnrepairable = service.status === 'no_reparable';

                                return (
                                    <div key={status.value} className="flex flex-col items-center gap-2 sm:gap-3 relative group flex-1">
                                        {/* Status Node */}
                                        <div className={`w-8 h-8 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-all duration-500 z-10 border-2 sm:border-4 ${isCompleted
                                            ? isUnrepairable ? 'bg-red-500 border-red-500 shadow-md scale-110' : 'bg-green-500 border-green-500 shadow-md scale-110'
                                            : 'bg-white border-slate-200'
                                            }`}>
                                            {isCompleted ? (
                                                isUnrepairable ? <XCircle className="w-5 h-5 sm:w-8 sm:h-8 text-white" strokeWidth={3} /> : <CheckCircle2 className="w-5 h-5 sm:w-8 sm:h-8 text-white" strokeWidth={3} />
                                            ) : (
                                                <div className="w-2 h-2 sm:w-4 sm:h-4 rounded-full bg-slate-200"></div>
                                            )}
                                        </div>

                                        {/* Label */}
                                        <div className={`text-center transition-all duration-300 absolute top-full mt-2 sm:mt-4 w-20 sm:w-32 ${isCompleted ? 'opacity-100' : 'opacity-40'}`}>
                                            <p className={`font-bold text-[10px] sm:text-sm uppercase tracking-wide leading-tight ${isCurrent ? (isUnrepairable ? 'text-red-600' : 'text-green-600') : 'text-slate-500'}`}>
                                                {status.label}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="mt-8 space-y-4 sm:space-y-8">
                    {/* Main Details */}
                    <div className="space-y-4 sm:space-y-8">
                        {/* Equipment Card */}
                        <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-xl border border-white/40 overflow-hidden hover:shadow-2xl transition-shadow duration-300">
                            <div className="bg-slate-50/50 px-8 py-5 border-b border-white/50 flex items-center justify-between">
                                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-3">
                                    <div className="p-2 bg-blue-100 rounded-lg text-blue-600">
                                        <Monitor className="w-5 h-5" />
                                    </div>
                                    Información del Equipo
                                </h2>
                                <span className="px-3 py-1 bg-slate-200/50 text-slate-600 text-xs font-bold rounded-full uppercase tracking-wide">
                                    ID: {service.id}
                                </span>
                            </div>
                            <div className="p-8">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
                                    <div className="space-y-1">
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Tipo</p>
                                        <p className="text-lg font-bold text-slate-800">{service.equipo_tipo}</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Modelo</p>
                                        <p className="text-lg font-bold text-slate-800">{service.equipo_modelo}</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">N/S</p>
                                        <p className="text-lg font-bold text-slate-800 font-mono bg-slate-100 inline-block px-2 py-0.5 rounded text-sm">{service.equipo_serie || 'No reg.'}</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Parts Used Section */}
                        {service.repuestos_descripcion && service.repuestos_descripcion.startsWith('[') && (
                            <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-xl border border-white/40 overflow-hidden hover:shadow-2xl transition-shadow duration-300">
                                <div className="bg-slate-50/50 px-8 py-5 border-b border-white/50">
                                    <h2 className="text-lg font-bold text-slate-800 flex items-center gap-3">
                                        <div className="p-2 bg-slate-100 rounded-lg text-slate-600">
                                            <Package className="w-5 h-5" />
                                        </div>
                                        Repuestos Utilizados
                                    </h2>
                                </div>
                                <div className="p-8">
                                    <div className="w-full">
                                        <div className="flex text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-200 pb-2 mb-2">
                                            <div className="w-16 text-center">Cant</div>
                                            <div className="flex-1">Artículo</div>
                                        </div>
                                        <div className="space-y-1">
                                            {JSON.parse(service.repuestos_descripcion).map((part, i) => (
                                                <div key={i} className="flex items-center text-sm py-2 border-b border-slate-100 last:border-0">
                                                    <div className="w-16 text-center text-slate-500 font-bold">{part.cantidad || 1}</div>
                                                    <div className="flex-1 text-slate-700 font-medium">{part.producto || part.descripcion}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Two Columns Grid for Client/Tech */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            {/* Client */}
                            <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-xl border border-white/40 p-6 flex items-start gap-5 hover:shadow-2xl transition-shadow duration-300 group">
                                <div className="w-14 h-14 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-500/20 text-white group-hover:scale-110 transition-transform">
                                    <User className="w-7 h-7" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Propietario</p>
                                    <p className="text-lg font-bold text-slate-800 truncate mb-1">{service.cliente_nombre}</p>
                                    <div className="flex items-center gap-2 text-slate-500 text-sm font-medium">
                                        <Phone className="w-3.5 h-3.5" />
                                        {service.cliente_telefono}
                                    </div>
                                </div>
                            </div>

                            {/* Technician */}
                            <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-xl border border-white/40 p-6 flex items-start gap-5 hover:shadow-2xl transition-shadow duration-300 group">
                                <div className="w-14 h-14 bg-gradient-to-br from-orange-400 to-amber-500 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-orange-500/20 text-white group-hover:scale-110 transition-transform">
                                    <Wrench className="w-7 h-7" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Técnico Asignado</p>
                                    <p className="text-lg font-bold text-slate-800 truncate mb-1">{service.tecnico_nombre || 'Pendiente'}</p>
                                    {service.tecnico_celular && (
                                        <div className="flex items-center gap-2 text-slate-500 text-sm font-medium">
                                            <Phone className="w-3.5 h-3.5" />
                                            {service.tecnico_celular}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Reported Failure */}
                        {service.problema_reportado && (
                            <div className="bg-white/80 backdrop-blur-xl rounded-3xl shadow-xl border border-red-100 overflow-hidden relative group">
                                <div className="absolute left-0 top-0 bottom-0 w-2 bg-red-400 group-hover:w-3 transition-all"></div>
                                <div className="p-8 pl-10">
                                    <h3 className="text-sm font-bold text-red-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                                        <XCircle className="w-4 h-4" />
                                        Reporte de Falla
                                    </h3>
                                    <div className="text-slate-700 text-lg leading-relaxed font-medium">
                                        <ul className="list-disc pl-5 space-y-2 marker:text-red-500">
                                            {getFormattedList(service.problema_reportado).map((sentence, idx) => (
                                                <li key={idx} className="italic">
                                                    {sentence}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Physical Status */}
                        {service.estado_fisico && (
                            <div className="bg-white/80 backdrop-blur-xl rounded-3xl shadow-xl border border-orange-100 overflow-hidden relative group">
                                <div className="absolute left-0 top-0 bottom-0 w-2 bg-orange-400 group-hover:w-3 transition-all"></div>
                                <div className="p-8 pl-10">
                                    <h3 className="text-sm font-bold text-orange-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                                        <Activity className="w-4 h-4" />
                                        Estado Físico del Equipo
                                    </h3>
                                    <div className="text-slate-700 text-lg leading-relaxed font-medium">
                                        <ul className="list-disc pl-5 space-y-2 marker:text-orange-500">
                                            {getFormattedList(service.estado_fisico).map((sentence, idx) => (
                                                <li key={idx} className="italic">
                                                    {sentence}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Diagnostics & Work Done */}
                        {(service.diagnostico || service.trabajo_realizado) && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                {service.diagnostico && (
                                    <div className="bg-white/80 backdrop-blur-xl rounded-3xl shadow-xl border border-blue-100 overflow-hidden relative group">
                                        <div className="absolute left-0 top-0 bottom-0 w-2 bg-blue-400 group-hover:w-3 transition-all"></div>
                                        <div className="p-8 pl-10">
                                            <h3 className="text-sm font-bold text-blue-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                                                <FileSearch className="w-4 h-4" />
                                                Diagnóstico Realizado
                                            </h3>
                                            <div className="text-slate-700 text-lg leading-relaxed font-medium">
                                                <ul className="list-disc pl-5 space-y-2 marker:text-blue-500">
                                                    {getFormattedList(service.diagnostico).map((sentence, idx) => (
                                                        <li key={idx}>
                                                            {sentence}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {service.trabajo_realizado && (
                                    <div className="bg-white/80 backdrop-blur-xl rounded-3xl shadow-xl border border-green-100 overflow-hidden relative group">
                                        <div className="absolute left-0 top-0 bottom-0 w-2 bg-green-400 group-hover:w-3 transition-all"></div>
                                        <div className="p-8 pl-10">
                                            <h3 className="text-sm font-bold text-green-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                                                <ClipboardCheck className="w-4 h-4" />
                                                Trabajo Realizado
                                            </h3>
                                            <div className="text-slate-700 text-lg leading-relaxed font-medium">
                                                <ul className="list-disc pl-5 space-y-2 marker:text-green-500">
                                                    {getFormattedList(service.trabajo_realizado).map((sentence, idx) => (
                                                        <li key={idx}>
                                                            {sentence}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Photos Gallery */}
                        {photos && photos.length > 0 && (
                            <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-xl border border-white/40 overflow-hidden">
                                <div className="bg-slate-50/50 px-8 py-5 border-b border-white/50 flex items-center justify-between">
                                    <h2 className="text-lg font-bold text-slate-800 flex items-center gap-3">
                                        <div className="p-2 bg-purple-100 rounded-lg text-purple-600">
                                            <ImageIcon className="w-5 h-5" />
                                        </div>
                                        Evidencia Fotográfica
                                    </h2>
                                    <span className="px-3 py-1 bg-purple-100/80 text-purple-700 text-xs font-bold rounded-full">
                                        {photos.length} {photos.length === 1 ? 'foto' : 'fotos'}
                                    </span>
                                </div>
                                <div className="p-6 sm:p-8">
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                                        {photos.map((uri, idx) => (
                                            <button
                                                type="button"
                                                key={idx}
                                                className="group relative aspect-square rounded-xl overflow-hidden shadow-sm cursor-pointer hover:shadow-md hover:scale-[1.03] transition-all border border-slate-200 bg-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500"
                                                onClick={() => openPhoto(idx)}
                                            >
                                                <img
                                                    src={uri}
                                                    alt={`Evidencia ${idx + 1}`}
                                                    loading="lazy"
                                                    className="w-full h-full object-cover"
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Footer Info */}
                        <div className="text-center text-slate-400 text-sm font-medium pt-8 pb-12">
                            <p>Esta es una página pública de seguimiento. No requiere inicio de sesión.</p>
                            <p className="mt-2 text-xs opacity-60">© {new Date().getFullYear()} Sistema de CUBI Servicios</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Photo Modal */}
            {selectedPhotoIndex !== null && photos[selectedPhotoIndex] && (
                <div
                    className="fixed inset-0 z-[500] flex flex-col items-center justify-center bg-black/95 select-none animate-in fade-in duration-200"
                    onClick={closePhoto}
                >
                    {/* Top Bar: Counter & Close */}
                    <div
                        className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 py-4 sm:px-6 sm:py-5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur-md text-white text-sm font-semibold tracking-wide">
                            {selectedPhotoIndex + 1}/{photos.length}
                        </div>
                        <button
                            type="button"
                            onClick={closePhoto}
                            aria-label="Cerrar"
                            className="p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
                        >
                            <X className="w-6 h-6" />
                        </button>
                    </div>

                    {/* Previous Button */}
                    {photos.length > 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                goToPrevPhoto();
                            }}
                            aria-label="Foto anterior"
                            className="hidden sm:flex absolute left-4 z-20 p-3 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
                        >
                            <ChevronLeft className="w-7 h-7" />
                        </button>
                    )}

                    {/* Swipeable Image Container */}
                    <div
                        className="w-full h-full flex items-center justify-center p-4 sm:p-16 touch-pan-y overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                        onTouchStart={(e) => handleSwipeStart(e.touches[0].clientX)}
                        onTouchMove={(e) => handleSwipeMove(e.touches[0].clientX)}
                        onTouchEnd={handleSwipeEnd}
                        onTouchCancel={handleSwipeEnd}
                        onMouseDown={(e) => handleSwipeStart(e.clientX)}
                        onMouseMove={(e) => handleSwipeMove(e.clientX)}
                        onMouseUp={handleSwipeEnd}
                        onMouseLeave={handleSwipeEnd}
                    >
                        <img
                            src={photos[selectedPhotoIndex]}
                            alt={`Evidencia ${selectedPhotoIndex + 1} de ${photos.length}`}
                            draggable={false}
                            style={{
                                transform: `translateX(${dragOffset}px)`,
                                transition: isDragging ? 'none' : 'transform 200ms ease-out'
                            }}
                            className="max-w-full max-h-[82vh] object-contain rounded-lg shadow-2xl cursor-grab active:cursor-grabbing"
                        />
                    </div>

                    {/* Next Button */}
                    {photos.length > 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                goToNextPhoto();
                            }}
                            aria-label="Foto siguiente"
                            className="hidden sm:flex absolute right-4 z-20 p-3 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
                        >
                            <ChevronRight className="w-7 h-7" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default PublicRepairTracking;
