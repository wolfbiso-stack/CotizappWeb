import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
    ChevronDown,
    Search,
    Check,
    AlertTriangle,
    Info,
    Sparkles,
    X
} from 'lucide-react';
import { normalizeText } from '../utils/cfdi/usoCfdiValidator';

/**
 * Selector de Uso de CFDI con búsqueda, agrupación de usos habituales primero,
 * acceso al resto del catálogo oficial SAT compatible, sugerencias orientativas
 * y advertencia preventiva no bloqueante.
 */
const UsoCfdiSelector = ({
    id = 'uso_cfdi',
    value = '',
    onChange,
    habituales = [],
    otros = [],
    regimenFiscal = '',
    conceptSuggestions = null,
    warning = null,
    warningConfirmed = false,
    onWarningConfirmChange,
    resetNotice = ''
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [showOtherSat, setShowOtherSat] = useState(false);
    const containerRef = useRef(null);
    const searchInputRef = useRef(null);

    const allOptions = useMemo(() => [...habituales, ...otros], [habituales, otros]);
    const selectedOption = useMemo(
        () => allOptions.find((opt) => opt.code === value) || null,
        [allOptions, value]
    );

    const normalizedQuery = useMemo(() => normalizeText(searchQuery), [searchQuery]);

    const filteredHabituales = useMemo(() => {
        if (!normalizedQuery) return habituales;
        return habituales.filter(
            (opt) =>
                normalizeText(opt.code).includes(normalizedQuery) ||
                normalizeText(opt.name).includes(normalizedQuery)
        );
    }, [habituales, normalizedQuery]);

    const filteredOtros = useMemo(() => {
        if (!normalizedQuery) return otros;
        return otros.filter(
            (opt) =>
                normalizeText(opt.code).includes(normalizedQuery) ||
                normalizeText(opt.name).includes(normalizedQuery)
        );
    }, [otros, normalizedQuery]);

    // Si el usuario tiene seleccionada una clave de "otros" o está buscando, desplegar esa sección
    const shouldShowOtros = Boolean(
        showOtherSat ||
        normalizedQuery ||
        (value && otros.some((opt) => opt.code === value))
    );

    useEffect(() => {
        if (!isOpen) return;

        const handleOutsideClick = (event) => {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && searchInputRef.current) {
            searchInputRef.current.focus();
        }
        if (!isOpen) {
            setSearchQuery('');
        }
    }, [isOpen]);

    const handleSelect = (code) => {
        onChange(code);
        setIsOpen(false);
        setSearchQuery('');
    };

    const totalMatches = filteredHabituales.length + filteredOtros.length;

    return (
        <div ref={containerRef} className="space-y-2">
            {/* Botón disparador del selector */}
            <div className="relative">
                <button
                    id={id}
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    onClick={() => setIsOpen((prev) => !prev)}
                    className={`w-full text-left bg-[#F4F7FA] border-[1.5px] rounded-lg px-4 py-3 pr-11 text-[14px] outline-none transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        warning?.hasWarning
                            ? 'border-amber-400 bg-amber-50/40 focus:border-amber-500 focus:ring-4 focus:ring-amber-200/40'
                            : isOpen
                                ? 'bg-white border-[#1982C4] ring-4 ring-[#1982C4]/15'
                                : 'border-slate-300 hover:border-slate-400 focus:bg-white focus:border-[#1982C4] focus:ring-4 focus:ring-[#1982C4]/15'
                    }`}
                >
                    <span className={`truncate ${selectedOption ? 'text-[#0F2A47] font-semibold' : 'text-slate-500 font-normal'}`}>
                        {selectedOption
                            ? `${selectedOption.code} — ${selectedOption.name}`
                            : '— Selecciona el uso de CFDI —'}
                    </span>
                </button>
                <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded bg-[#0F2A47]/5 flex items-center justify-center">
                    <ChevronDown
                        className={`w-4 h-4 text-[#0F2A47] transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                </div>

                {/* Panel desplegable con búsqueda */}
                {isOpen && (
                    <div
                        role="listbox"
                        aria-labelledby={id}
                        className="absolute z-40 mt-1.5 w-full bg-white border border-slate-300 rounded-xl shadow-[0_12px_32px_rgba(15,42,71,0.16)] overflow-hidden"
                    >
                        {/* Barra de búsqueda */}
                        <div className="p-2.5 border-b border-slate-200 bg-[#F8FAFC]">
                            <div className="relative">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Buscar por clave o descripción (ej. G03, cómputo...)"
                                    className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-8 py-2 text-xs sm:text-[13px] text-[#0F2A47] placeholder:text-slate-400 focus:border-[#1982C4] focus:ring-2 focus:ring-[#1982C4]/20 outline-none"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                        aria-label="Limpiar búsqueda"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Lista de opciones */}
                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                            {totalMatches === 0 ? (
                                <div className="px-4 py-6 text-center text-xs text-slate-500">
                                    No se encontraron Usos de CFDI compatibles con &ldquo;{searchQuery}&rdquo;.
                                </div>
                            ) : (
                                <>
                                    {/* Grupo 1: Usos habituales de CUBI Servicios */}
                                    {filteredHabituales.length > 0 && (
                                        <div className="py-1.5">
                                            <div className="px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#1982C4] bg-[#F4F7FA]/70">
                                                Usos habituales
                                            </div>
                                            {filteredHabituales.map((opt) => {
                                                const isSelected = opt.code === value;
                                                return (
                                                    <button
                                                        key={opt.code}
                                                        type="button"
                                                        role="option"
                                                        aria-selected={isSelected}
                                                        onClick={() => handleSelect(opt.code)}
                                                        className={`w-full text-left px-3.5 py-2.5 text-xs sm:text-[13.5px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                                            isSelected
                                                                ? 'bg-[#1982C4]/10 text-[#0F2A47] font-semibold'
                                                                : 'text-[#0F2A47] hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <span className="leading-snug">
                                                            <span className="font-mono font-bold text-[#1982C4] mr-1.5">
                                                                {opt.code}
                                                            </span>
                                                            <span>— {opt.name}</span>
                                                        </span>
                                                        {isSelected && (
                                                            <Check className="w-4 h-4 text-[#1982C4] flex-shrink-0" />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Grupo 2: Otras claves compatibles del catálogo SAT */}
                                    {filteredOtros.length > 0 && (
                                        <div className="py-1.5">
                                            {!shouldShowOtros ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowOtherSat(true)}
                                                    className="w-full px-3.5 py-2.5 text-xs font-semibold text-[#1982C4] hover:bg-[#1982C4]/5 flex items-center justify-between transition-colors cursor-pointer"
                                                >
                                                    <span>
                                                        Ver otras claves compatibles del SAT ({filteredOtros.length})
                                                    </span>
                                                    <ChevronDown className="w-3.5 h-3.5" />
                                                </button>
                                            ) : (
                                                <>
                                                    <div className="px-3.5 py-1.5 flex items-center justify-between bg-slate-50">
                                                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                                            Otras claves compatibles del SAT
                                                        </span>
                                                        {!normalizedQuery && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowOtherSat(false)}
                                                                className="text-[11px] font-semibold text-slate-500 hover:text-[#0F2A47] cursor-pointer"
                                                            >
                                                                Ocultar
                                                            </button>
                                                        )}
                                                    </div>
                                                    {filteredOtros.map((opt) => {
                                                        const isSelected = opt.code === value;
                                                        return (
                                                            <button
                                                                key={opt.code}
                                                                type="button"
                                                                role="option"
                                                                aria-selected={isSelected}
                                                                onClick={() => handleSelect(opt.code)}
                                                                className={`w-full text-left px-3.5 py-2.5 text-xs sm:text-[13.5px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                                                    isSelected
                                                                        ? 'bg-[#1982C4]/10 text-[#0F2A47] font-semibold'
                                                                        : 'text-slate-700 hover:bg-slate-50'
                                                                }`}
                                                            >
                                                                <span className="leading-snug">
                                                                    <span className="font-mono font-bold text-slate-600 mr-1.5">
                                                                        {opt.code}
                                                                    </span>
                                                                    <span>— {opt.name}</span>
                                                                </span>
                                                                {isSelected && (
                                                                    <Check className="w-4 h-4 text-[#1982C4] flex-shrink-0" />
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Ayuda contextual por régimen fiscal */}
            {!regimenFiscal ? (
                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#1982C4] flex-shrink-0 mt-0.5" />
                    <span>
                        Selecciona primero tu <strong>Régimen Fiscal</strong> para mostrar únicamente los Usos de CFDI permitidos por el SAT.
                    </span>
                </p>
            ) : allOptions.length === 1 ? (
                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#1982C4] flex-shrink-0 mt-0.5" />
                    <span>
                        Para el régimen <strong>{regimenFiscal}</strong> en facturas de ingreso, el SAT solo permite la clave{' '}
                        <strong className="font-mono text-[#0F2A47]">{allOptions[0].code}</strong> ({allOptions[0].name}).
                    </span>
                </p>
            ) : (
                <p className="text-xs text-slate-600">
                    Mostrando únicamente claves permitidas por el SAT para el régimen <strong>{regimenFiscal}</strong> en facturas de ingreso.
                </p>
            )}

            {/* Aviso cuando se limpió una selección previa incompatible */}
            {resetNotice && (
                <div className="bg-sky-50 border border-sky-200 text-[#0F2A47] rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2">
                    <Info className="w-4 h-4 text-[#1982C4] flex-shrink-0 mt-0.5" />
                    <span>{resetNotice}</span>
                </div>
            )}

            {/* Sugerencia orientativa según los conceptos o tipo de servicio */}
            {conceptSuggestions?.matched && conceptSuggestions.suggestedUsos.length > 0 && !warning?.hasWarning && (
                <div className="bg-[#F4F7FA] border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 space-y-1.5">
                    <div className="flex items-start gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-[#1982C4] flex-shrink-0 mt-0.5" />
                        <div>
                            <span className="font-semibold text-[#0F2A47]">Sugerencia orientativa: </span>
                            <span>{conceptSuggestions.reason}</span>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pl-5">
                        {conceptSuggestions.suggestedUsos.map((sug) => {
                            const isCurrent = value === sug.code;
                            return (
                                <button
                                    key={sug.code}
                                    type="button"
                                    onClick={() => handleSelect(sug.code)}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                                        isCurrent
                                            ? 'bg-[#1982C4] text-white border-[#1982C4]'
                                            : 'bg-white text-[#0F2A47] border-slate-300 hover:border-[#1982C4] hover:text-[#1982C4]'
                                    }`}
                                >
                                    <span className="font-mono font-bold">{sug.code}</span>
                                    <span className="hidden sm:inline">— {sug.name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Advertencia preventiva (NO bloquea el timbrado si es fiscalmente válido por el SAT) */}
            {warning?.hasWarning && (
                <div
                    role="alert"
                    className="bg-amber-50 border-[1.5px] border-amber-300 text-amber-950 rounded-xl p-3.5 text-xs sm:text-[13px] space-y-2.5"
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                        <div className="space-y-1">
                            <p className="font-bold text-amber-950">Revisa tu Uso de CFDI</p>
                            <p className="leading-relaxed text-amber-900">{warning.message}</p>
                        </div>
                    </div>

                    {warning.suggestedUsos && warning.suggestedUsos.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-6">
                            <span className="text-[11.5px] font-semibold text-amber-900 mr-1">
                                Opciones habituales:
                            </span>
                            {warning.suggestedUsos.map((sug) => (
                                <button
                                    key={sug.code}
                                    type="button"
                                    onClick={() => handleSelect(sug.code)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold bg-white text-[#0F2A47] border border-amber-300 hover:border-[#1982C4] hover:text-[#1982C4] transition-colors cursor-pointer"
                                >
                                    <span className="font-mono font-bold text-[#1982C4]">{sug.code}</span>
                                    <span>— {sug.name}</span>
                                </button>
                            ))}
                        </div>
                    )}

                    {onWarningConfirmChange && (
                        <label className="flex items-start gap-2 pl-6 pt-1 border-t border-amber-200/80 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={warningConfirmed}
                                onChange={(e) => onWarningConfirmChange(e.target.checked)}
                                className="mt-0.5 rounded border-amber-400 text-[#0F2A47] focus:ring-[#1982C4]"
                            />
                            <span className="text-xs font-medium text-amber-950">
                                Confirmo que verifiqué el Uso de CFDI seleccionado y deseo continuar con él.
                            </span>
                        </label>
                    )}
                </div>
            )}
        </div>
    );
};

export default UsoCfdiSelector;
