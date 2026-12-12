// Motor de validación, filtrado y sugerencias orientativas para Uso de CFDI (SAT CFDI 4.0)
import { REGIMENES_FISCALES_LIST, USOS_CFDI_LIST } from './catalogs.js';

const REGIMEN_MAP = new Map(REGIMENES_FISCALES_LIST.map((r) => [r.code, r]));
const USO_MAP = new Map(USOS_CFDI_LIST.map((u) => [u.code, u]));

// Claves que, aun cuando puedan ser válidas fiscalmente para ciertos regímenes de Persona Física,
// resultan evidentemente ajenas a las operaciones comerciales de tecnología, seguridad electrónica
// y soporte técnico de CUBI Servicios. Generan únicamente advertencia preventiva, nunca bloqueo fiscal.
const COMMERCIAL_MISMATCH_CODES = new Set([
    'D01', // Honorarios médicos, dentales y gastos hospitalarios
    'D02', // Gastos médicos por incapacidad o discapacidad
    'D03', // Gastos funerales
    'D04', // Donativos
    'D05', // Intereses reales por créditos hipotecarios
    'D06', // Aportaciones voluntarias al SAR
    'D07', // Primas por seguros de gastos médicos
    'D08', // Gastos de transportación escolar obligatoria
    'D09', // Depósitos en cuentas para el ahorro, primas de pensiones
    'D10', // Pagos por servicios educativos (colegiaturas)
    'I01', // Construcciones
    'I03', // Equipo de transporte
    'I05', // Dados, troqueles, moldes, matrices y herramental
    'I07'  // Comunicaciones satelitales
]);

export const PREVENTIVE_WARNING_MESSAGE =
    'El Uso de CFDI seleccionado no parece corresponder con los conceptos de esta factura. Verifica que sea correcto antes de continuar.';

// Reglas orientativas basadas en el giro de CUBI Servicios (no son reglas fiscales absolutas).
const CONCEPT_SUGGESTION_RULES = [
    {
        id: 'reparacion_computo_impresoras',
        label: 'Reparación o mantenimiento de cómputo / impresoras',
        pattern: /\b(reparacion|reparar|mantenimiento|soporte|diagnostico|formateo|limpieza|servicio tecnico|falla)\b.*\b(computadora|computadoras|pc|laptop|impresora|impresoras|equipo|celular|celulares|red|redes)\b|\b(computadora|pc|laptop|impresora|celular)\b.*\b(reparacion|mantenimiento|soporte|diagnostico|formateo|limpieza)\b/,
        suggestedCodes: ['G03'],
        reason: 'Para servicios de reparación o mantenimiento suele utilizarse G03 (Gastos en general) cuando corresponde.'
    },
    {
        id: 'instalacion_cctv_seguridad',
        label: 'Instalación de CCTV / redes / cerco eléctrico',
        pattern: /\b(instalacion|instalar|configuracion|cableado|mantenimiento|reubicacion)\b.*\b(cctv|camara|camaras|videovigilancia|alarma|alarmas|cerco|cercos|control de acceso|acceso|red|redes)\b|\b(cctv|videovigilancia|cerco electrico)\b.*\b(instalacion|mantenimiento|configuracion|servicio)\b/,
        suggestedCodes: ['G03'],
        reason: 'Para servicios de instalación o mantenimiento de CCTV y seguridad suele utilizarse G03 (Gastos en general) cuando corresponde.'
    },
    {
        id: 'venta_computadora',
        label: 'Equipo de cómputo y accesorios',
        pattern: /\b(venta|compra|equipo|equipos)\b.*\b(computadora|computadoras|laptop|laptops|pc|servidor|monitor|impresora|computo|accesorios|disco duro|ssd|ram|teclado|mouse)\b|\b(computadora|laptop|notebook|desktop|workstation|servidor|impresora)\b/,
        suggestedCodes: ['I04', 'G01'],
        reason: 'Para adquisición de equipo de cómputo suele sugerirse I04 (activo fijo) o G01 (mercancía), según el uso declarado.'
    },
    {
        id: 'venta_camaras_videovigilancia',
        label: 'Cámaras de videovigilancia / CCTV',
        pattern: /\b(camara|camaras|videovigilancia|cctv|dvr|nvr|hikvision|dahua|epcom|kit de camaras)\b/,
        suggestedCodes: ['G01', 'G03'],
        reason: 'Para cámaras de videovigilancia suele sugerirse G01 o G03, según la naturaleza de la operación.'
    },
    {
        id: 'venta_controles_acceso_alarmas',
        label: 'Controles de acceso y alarmas',
        pattern: /\b(control para alarma|control de alarma|control de acceso|controles de acceso|alarma|alarmas|sensor|sensores|sirena|panel de alarma|biometrico|cerradura|cerco electrico|cercos electricos|energizador)\b/,
        suggestedCodes: ['G01', 'G03'],
        reason: 'Para controles de acceso, alarmas o seguridad electrónica suele sugerirse G01 o G03, según corresponda.'
    }
];

// Mapeo orientativo cuando la solicitud proviene de un token de orden de servicio de CUBI.
const SERVICE_TYPE_SUGGESTIONS = {
    cctv: {
        label: 'Servicio de CCTV',
        suggestedCodes: ['G03', 'G01'],
        reason: 'En órdenes de CCTV suele corresponder G03 (instalación/mantenimiento) o G01 si incluye adquisición de equipo.'
    },
    pc: {
        label: 'Servicio de PC / Cómputo',
        suggestedCodes: ['G03', 'I04'],
        reason: 'En servicios de PC suele corresponder G03 (reparación/mantenimiento) o I04 si se adquiere equipo de cómputo.'
    },
    impresora: {
        label: 'Servicio de Impresora',
        suggestedCodes: ['G03', 'I04'],
        reason: 'En reparación o mantenimiento de impresoras suele corresponder G03 (Gastos en general).'
    },
    celular: {
        label: 'Servicio de Celular',
        suggestedCodes: ['G03'],
        reason: 'En servicios de reparación suele corresponder G03 (Gastos en general) cuando aplica.'
    },
    redes: {
        label: 'Servicio de Redes',
        suggestedCodes: ['G03', 'G01'],
        reason: 'En servicios de redes suele corresponder G03 (instalación/soporte) o G01/I04 según corresponda.'
    },
    'cercos electricos': {
        label: 'Cercos Eléctricos',
        suggestedCodes: ['G03', 'G01'],
        reason: 'En cercos eléctricos suele corresponder G03 o G01, según la naturaleza de la operación.'
    }
};

export const normalizeText = (value) =>
    String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

export const inferTipoPersonaFromRfc = (rfc) => {
    const clean = String(rfc || '').trim().toUpperCase();
    if (clean === 'XAXX010101000' || clean === 'XEXX010101000') return null;
    if (clean.length === 12) return 'moral';
    if (clean.length === 13) return 'fisica';
    return null;
};

export const getAvailableRegimenes = ({ tipoPersona = null } = {}) => {
    if (tipoPersona === 'moral') {
        return REGIMENES_FISCALES_LIST.filter((r) => r.moral);
    }
    if (tipoPersona === 'fisica') {
        return REGIMENES_FISCALES_LIST.filter((r) => r.fisica);
    }
    return REGIMENES_FISCALES_LIST;
};

/**
 * Devuelve los Usos de CFDI permitidos según las reglas oficiales SAT CFDI 4.0.
 * Prioriza los usos habituales de CUBI Servicios sin eliminar las demás claves oficiales compatibles.
 */
export const getAvailableUsosCfdi = ({
    regimenFiscal = '',
    tipoPersona = null,
    tipoComprobante = 'I'
} = {}) => {
    const cleanRegimen = String(regimenFiscal || '').trim();
    const cleanTipo = String(tipoComprobante || 'I').trim().toUpperCase();

    const filtered = USOS_CFDI_LIST.filter((uso) => {
        // 1. Filtrar por tipo de comprobante (ej. CP01 solo en P, CN01 solo en N)
        if (Array.isArray(uso.tiposComprobante) && uso.tiposComprobante.length > 0) {
            if (!uso.tiposComprobante.includes(cleanTipo)) {
                return false;
            }
        }

        // 2. Filtrar por tipo de persona (Física vs Moral)
        if (tipoPersona === 'moral' && !uso.moral) return false;
        if (tipoPersona === 'fisica' && !uso.fisica) return false;

        // 3. Filtrar por matriz oficial SAT (c_UsoCFDI -> RegimenFiscalReceptor)
        if (cleanRegimen && REGIMEN_MAP.has(cleanRegimen)) {
            if (!uso.regimenesReceptor.includes(cleanRegimen)) {
                return false;
            }
        }

        return true;
    });

    // Ordenar: primero habituales de CUBI según ordenPrioridad, luego el resto del catálogo oficial
    filtered.sort((a, b) => {
        if (a.habitualCubi !== b.habitualCubi) {
            return a.habitualCubi ? -1 : 1;
        }
        return (a.ordenPrioridad ?? 999) - (b.ordenPrioridad ?? 999);
    });

    const habituales = filtered.filter((u) => u.habitualCubi);
    const otros = filtered.filter((u) => !u.habitualCubi);

    return {
        all: filtered,
        habituales,
        otros
    };
};

/**
 * Valida estrictamente la compatibilidad fiscal oficial SAT CFDI 4.0.
 * Bloquea únicamente combinaciones realmente incompatibles según el SAT.
 */
export const validateUsoCfdiCompatibility = ({
    usoCfdi = '',
    regimenFiscal = '',
    tipoPersona = null,
    tipoComprobante = 'I'
} = {}) => {
    const cleanUso = String(usoCfdi || '').trim().toUpperCase();
    const cleanRegimen = String(regimenFiscal || '').trim();
    const cleanTipo = String(tipoComprobante || 'I').trim().toUpperCase();

    if (!cleanUso) {
        return {
            valid: false,
            code: 'USO_REQUIRED',
            message: 'Por favor seleccione el Uso de CFDI.'
        };
    }

    const usoInfo = USO_MAP.get(cleanUso);
    if (!usoInfo) {
        return {
            valid: false,
            code: 'USO_UNKNOWN',
            message: `El Uso de CFDI '${cleanUso}' no existe en el catálogo oficial SAT CFDI 4.0.`
        };
    }

    if (Array.isArray(usoInfo.tiposComprobante) && !usoInfo.tiposComprobante.includes(cleanTipo)) {
        if (cleanUso === 'CP01') {
            return {
                valid: false,
                code: 'USO_INCOMPATIBLE_COMPROBANTE',
                message: 'La clave CP01 (Pagos) es exclusiva para CFDI tipo P (Complemento de Pago) y no puede utilizarse en facturas de ingreso.'
            };
        }
        if (cleanUso === 'CN01') {
            return {
                valid: false,
                code: 'USO_INCOMPATIBLE_COMPROBANTE',
                message: 'La clave CN01 (Nómina) es exclusiva para CFDI tipo N (Nómina) y no puede utilizarse en facturas de ingreso.'
            };
        }
        return {
            valid: false,
            code: 'USO_INCOMPATIBLE_COMPROBANTE',
            message: `El Uso de CFDI '${cleanUso}' no es compatible con un comprobante tipo '${cleanTipo}'.`
        };
    }

    if (tipoPersona === 'moral' && !usoInfo.moral) {
        return {
            valid: false,
            code: 'USO_INCOMPATIBLE_PERSONA',
            message: `El Uso de CFDI '${cleanUso} - ${usoInfo.name}' solo aplica para Personas Físicas según el SAT.`
        };
    }

    if (tipoPersona === 'fisica' && !usoInfo.fisica) {
        return {
            valid: false,
            code: 'USO_INCOMPATIBLE_PERSONA',
            message: `El Uso de CFDI '${cleanUso} - ${usoInfo.name}' solo aplica para Personas Morales según el SAT.`
        };
    }

    if (cleanRegimen) {
        const regimenInfo = REGIMEN_MAP.get(cleanRegimen);
        if (!regimenInfo) {
            return {
                valid: false,
                code: 'REGIMEN_UNKNOWN',
                message: `El Régimen Fiscal '${cleanRegimen}' no existe en el catálogo oficial SAT CFDI 4.0.`
            };
        }

        if (tipoPersona === 'moral' && !regimenInfo.moral) {
            return {
                valid: false,
                code: 'REGIMEN_INCOMPATIBLE_PERSONA',
                message: `El Régimen Fiscal '${cleanRegimen}' es exclusivo para Personas Físicas.`
            };
        }

        if (tipoPersona === 'fisica' && !regimenInfo.fisica) {
            return {
                valid: false,
                code: 'REGIMEN_INCOMPATIBLE_PERSONA',
                message: `El Régimen Fiscal '${cleanRegimen}' es exclusivo para Personas Morales.`
            };
        }

        if (!usoInfo.regimenesReceptor.includes(cleanRegimen)) {
            return {
                valid: false,
                code: 'USO_INCOMPATIBLE_REGIMEN',
                message: `El Uso de CFDI '${cleanUso} - ${usoInfo.name}' no es compatible con el Régimen Fiscal '${cleanRegimen} - ${regimenInfo.name}' según el catálogo oficial SAT CFDI 4.0.`
            };
        }
    }

    return {
        valid: true,
        code: 'OK',
        message: ''
    };
};

/**
 * Genera sugerencias orientativas (NO obligatorias) según los conceptos o tipo de servicio.
 * Siempre intersecta las sugerencias con los usos fiscalmente permitidos para el régimen actual.
 */
export const getConceptoSuggestions = ({
    conceptos = [],
    tipoServicio = '',
    regimenFiscal = '',
    tipoPersona = null,
    tipoComprobante = 'I'
} = {}) => {
    const list = Array.isArray(conceptos) ? conceptos : [conceptos];
    const combinedText = normalizeText(list.filter(Boolean).join(' '));
    const normalizedService = normalizeText(tipoServicio);

    const { all: allowedUsos } = getAvailableUsosCfdi({
        regimenFiscal,
        tipoPersona,
        tipoComprobante
    });
    const allowedMap = new Map(allowedUsos.map((u) => [u.code, u]));

    let matchedRule = null;

    if (combinedText) {
        matchedRule = CONCEPT_SUGGESTION_RULES.find((rule) => rule.pattern.test(combinedText)) || null;
    }

    if (!matchedRule && normalizedService) {
        const serviceKey = Object.keys(SERVICE_TYPE_SUGGESTIONS).find((k) =>
            normalizedService.includes(k)
        );
        if (serviceKey) {
            matchedRule = {
                id: `service_${serviceKey}`,
                ...SERVICE_TYPE_SUGGESTIONS[serviceKey]
            };
        }
    }

    if (!matchedRule) {
        return {
            matched: false,
            label: '',
            reason: '',
            suggestedUsos: []
        };
    }

    const suggestedUsos = matchedRule.suggestedCodes
        .map((code) => allowedMap.get(code))
        .filter(Boolean);

    return {
        matched: suggestedUsos.length > 0,
        label: matchedRule.label,
        reason: matchedRule.reason,
        suggestedUsos
    };
};

/**
 * Evalúa si el Uso de CFDI seleccionado presenta una incongruencia comercial evidente
 * respecto a los conceptos facturados o al giro de CUBI Servicios.
 * IMPORTANTE: Solo genera advertencia preventiva; nunca bloquea una combinación fiscalmente válida.
 */
export const evaluateUsoCfdiWarning = ({
    usoCfdi = '',
    conceptos = [],
    tipoServicio = '',
    regimenFiscal = '',
    tipoPersona = null,
    tipoComprobante = 'I'
} = {}) => {
    const cleanUso = String(usoCfdi || '').trim().toUpperCase();
    if (!cleanUso) {
        return { hasWarning: false, message: '', suggestedUsos: [] };
    }

    // Si es fiscalmente inválido por reglas del SAT, corresponde error fiscal, no advertencia preventiva.
    const fiscalCheck = validateUsoCfdiCompatibility({
        usoCfdi: cleanUso,
        regimenFiscal,
        tipoPersona,
        tipoComprobante
    });
    if (!fiscalCheck.valid) {
        return { hasWarning: false, message: '', suggestedUsos: [] };
    }

    const suggestions = getConceptoSuggestions({
        conceptos,
        tipoServicio,
        regimenFiscal,
        tipoPersona,
        tipoComprobante
    });

    if (COMMERCIAL_MISMATCH_CODES.has(cleanUso)) {
        const { habituales } = getAvailableUsosCfdi({
            regimenFiscal,
            tipoPersona,
            tipoComprobante
        });
        const fallbackSuggestions =
            suggestions.suggestedUsos.length > 0
                ? suggestions.suggestedUsos
                : habituales.filter((u) => ['G03', 'G01', 'I04', 'S01'].includes(u.code)).slice(0, 3);

        return {
            hasWarning: true,
            severity: 'warning',
            code: 'COMMERCIAL_MISMATCH',
            message: PREVENTIVE_WARNING_MESSAGE,
            suggestedUsos: fallbackSuggestions
        };
    }

    return {
        hasWarning: false,
        message: '',
        suggestedUsos: []
    };
};
