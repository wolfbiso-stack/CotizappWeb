
export const generateToken = (length = 8) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
};

export const isValidServiceToken = (token) => {
    if (token === null || token === undefined) return false;
    const trimmed = String(token).trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    return lower !== 'null' && lower !== 'undefined';
};

export const getValidServiceToken = (service) => {
    if (!service) return '';
    const candidate = service.token ?? service.original?.token ?? '';
    return isValidServiceToken(candidate) ? String(candidate).trim() : '';
};

export const resolveServiceTableName = (service) => {
    if (!service) return null;
    if (service.tableName) return service.tableName;

    const src = service.original || service;
    const type = String(service.type || src.tipo_servicio || src.sistema_tipo || '').toLowerCase();
    const folio = String(src.orden_numero || src.servicio_numero || service.folio || '').toUpperCase();

    if (src.servicio_numero !== undefined || src.tipo_grabador !== undefined || src.ip_grabador !== undefined || type.includes('cctv')) {
        return 'servicios_cctv';
    }
    if (type.includes('cerco') || folio.startsWith('CE-') || src.sistema_tipo === 'Cercos Electricos') {
        return 'servicios_cercos_electricos';
    }
    if (src.wifi_ssid !== undefined || src.wifi_gateway_ip !== undefined || type.includes('red') || folio.startsWith('R-')) {
        return 'servicios_redes';
    }
    if (src.equipo_contador !== undefined || src.estado_consumibles !== undefined || type.includes('impresora') || folio.startsWith('I-')) {
        return 'servicios_impresoras';
    }
    if (src.equipo_imei !== undefined || src.equipo_pass !== undefined || type.includes('celular') || folio.startsWith('C-')) {
        return 'servicios_celulares';
    }
    if (type === 'pc' || folio.startsWith('PC-') || folio.startsWith('P-') || src.diagnostico_tecnico !== undefined) {
        return 'servicios_pc';
    }
    return null;
};

export const ensureServiceToken = async (service, supabaseClient) => {
    const existing = getValidServiceToken(service);
    if (existing) return existing;

    if (!service) return '';

    const tableName = resolveServiceTableName(service);
    const recordId = service.id ?? service.original?.id;
    const newToken = generateToken(8);

    if (supabaseClient && tableName && recordId !== undefined && recordId !== null) {
        try {
            const { data, error } = await supabaseClient
                .from(tableName)
                .update({ token: newToken })
                .eq('id', recordId)
                .select('token')
                .single();

            const finalToken = !error && isValidServiceToken(data?.token) ? String(data.token).trim() : newToken;
            if (!error) {
                service.token = finalToken;
                if (service.original) service.original.token = finalToken;
                return finalToken;
            }
            console.warn(`No se pudo guardar token en ${tableName}:`, error.message);
        } catch (err) {
            console.warn('Error al asegurar token del servicio:', err);
        }
    }

    return '';
};

