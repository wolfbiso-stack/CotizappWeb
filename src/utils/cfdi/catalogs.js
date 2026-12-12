// Catálogos SAT CFDI 4.0 (Anexo 20)
// Fuente de datos centralizada y actualizable en satUsoCfdiCatalog.json
import satCatalogData from './satUsoCfdiCatalog.json' with { type: 'json' };

export const SAT_CATALOG_META = {
    version: satCatalogData.version,
    fuente: satCatalogData.fuente,
    ultimaActualizacion: satCatalogData.ultimaActualizacion
};

export const TIPOS_COMPROBANTE = {
    I: { label: 'Ingreso', docTitle: 'FACTURA DE INGRESO' },
    E: { label: 'Egreso', docTitle: 'COMPROBANTE DE EGRESO' },
    P: { label: 'Pago', docTitle: 'COMPLEMENTO DE PAGO' },
    T: { label: 'Traslado', docTitle: 'COMPROBANTE DE TRASLADO' },
    N: { label: 'Nómina', docTitle: 'COMPROBANTE DE NÓMINA' }
};

export const REGIMENES_FISCALES_LIST = satCatalogData.regimenesFiscales;
export const USOS_CFDI_LIST = satCatalogData.usosCfdi;

export const REGIMENES_FISCALES = Object.fromEntries(
    REGIMENES_FISCALES_LIST.map((item) => [item.code, item.name])
);

export const USOS_CFDI = Object.fromEntries(
    USOS_CFDI_LIST.map((item) => [item.code, item.name])
);

export const METODOS_PAGO = {
    PUE: 'Pago en una sola exhibición',
    PPD: 'Pago en parcialidades o diferido'
};

export const FORMAS_PAGO = {
    '01': 'Efectivo',
    '02': 'Cheque nominativo',
    '03': 'Transferencia electrónica de fondos',
    '04': 'Tarjeta de crédito',
    '05': 'Monedero electrónico',
    '06': 'Dinero electrónico',
    '08': 'Vales de despensa',
    '12': 'Dación en pago',
    '13': 'Pago por subrogación',
    '14': 'Pago por consignación',
    '15': 'Condonación',
    '17': 'Compensación',
    '23': 'Novación',
    '24': 'Confusión',
    '25': 'Remisión de deuda',
    '26': 'Prescripción o caducidad',
    '27': 'A satisfacción del acreedor',
    '28': 'Tarjeta de débito',
    '29': 'Tarjeta de servicios',
    '30': 'Aplicación de anticipos',
    '31': 'Intermediario pagos',
    '99': 'Por definir'
};

export const EXPORTACION = {
    '01': 'No aplica',
    '02': 'Definitiva con clave A1',
    '03': 'Temporal',
    '04': 'Definitiva con clave distinta a A1'
};

export const IMPUESTOS = {
    '001': 'ISR',
    '002': 'IVA',
    '003': 'IEPS'
};

export const OBJETO_IMP = {
    '01': 'No objeto de impuesto',
    '02': 'Sí objeto de impuesto',
    '03': 'Sí objeto del impuesto y no obligado al desglose',
    '04': 'Sí objeto del impuesto y no causa impuesto'
};

export const describeCatalog = (catalog, code) => {
    if (!code) return '';
    const key = String(code).trim();
    const desc = catalog[key];
    return desc ? `${key} - ${desc}` : key;
};
