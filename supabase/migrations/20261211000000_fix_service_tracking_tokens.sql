-- ==============================================================================
-- MIGRACIÓN: Auto-generación garantizada de tokens y RPC público de seguimiento
-- Soluciona:
--   1) Servicios nuevos sin token (#/track/null) desde Web o App Móvil
--   2) RPC get_service_by_token incompleto (faltaban CCTV, Redes, Cercos, fotos)
-- ==============================================================================

-- 1. Asegurar columna `token` en todas las tablas de servicios
ALTER TABLE public.servicios_pc ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE public.servicios_impresoras ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE public.servicios_celulares ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE public.servicios_cctv ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE public.servicios_redes ADD COLUMN IF NOT EXISTS token TEXT;
ALTER TABLE public.servicios_cercos_electricos ADD COLUMN IF NOT EXISTS token TEXT;

-- 2. Función generadora de token corto (8 caracteres hex en mayúsculas)
CREATE OR REPLACE FUNCTION public.generate_service_token()
RETURNS TEXT
LANGUAGE sql
VOLATILE
AS $$
    SELECT upper(substr(md5(gen_random_uuid()::text), 1, 8));
$$;

-- 3. Default en columna `token` para inserciones que omitan el campo
ALTER TABLE public.servicios_pc ALTER COLUMN token SET DEFAULT public.generate_service_token();
ALTER TABLE public.servicios_impresoras ALTER COLUMN token SET DEFAULT public.generate_service_token();
ALTER TABLE public.servicios_celulares ALTER COLUMN token SET DEFAULT public.generate_service_token();
ALTER TABLE public.servicios_cctv ALTER COLUMN token SET DEFAULT public.generate_service_token();
ALTER TABLE public.servicios_redes ALTER COLUMN token SET DEFAULT public.generate_service_token();
ALTER TABLE public.servicios_cercos_electricos ALTER COLUMN token SET DEFAULT public.generate_service_token();

-- 4. Trigger BEFORE INSERT OR UPDATE para garantizar token incluso si el cliente envía NULL o ''
CREATE OR REPLACE FUNCTION public.ensure_service_token()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.token IS NULL
       OR btrim(NEW.token) = ''
       OR lower(btrim(NEW.token)) IN ('null', 'undefined') THEN
        NEW.token := public.generate_service_token();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_pc ON public.servicios_pc;
CREATE TRIGGER trg_ensure_token_servicios_pc
    BEFORE INSERT OR UPDATE ON public.servicios_pc
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_impresoras ON public.servicios_impresoras;
CREATE TRIGGER trg_ensure_token_servicios_impresoras
    BEFORE INSERT OR UPDATE ON public.servicios_impresoras
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_celulares ON public.servicios_celulares;
CREATE TRIGGER trg_ensure_token_servicios_celulares
    BEFORE INSERT OR UPDATE ON public.servicios_celulares
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_cctv ON public.servicios_cctv;
CREATE TRIGGER trg_ensure_token_servicios_cctv
    BEFORE INSERT OR UPDATE ON public.servicios_cctv
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_redes ON public.servicios_redes;
CREATE TRIGGER trg_ensure_token_servicios_redes
    BEFORE INSERT OR UPDATE ON public.servicios_redes
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

DROP TRIGGER IF EXISTS trg_ensure_token_servicios_cercos_electricos ON public.servicios_cercos_electricos;
CREATE TRIGGER trg_ensure_token_servicios_cercos_electricos
    BEFORE INSERT OR UPDATE ON public.servicios_cercos_electricos
    FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token();

-- 5. Backfill para todos los registros existentes sin token válido
UPDATE public.servicios_pc
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

UPDATE public.servicios_impresoras
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

UPDATE public.servicios_celulares
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

UPDATE public.servicios_cctv
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

UPDATE public.servicios_redes
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

UPDATE public.servicios_cercos_electricos
SET token = public.generate_service_token()
WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined');

-- Soporte opcional para tabla `recepciones` si existe en la BD
DO $$
BEGIN
    IF to_regclass('public.recepciones') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE public.recepciones ADD COLUMN IF NOT EXISTS token TEXT';
        EXECUTE 'ALTER TABLE public.recepciones ALTER COLUMN token SET DEFAULT public.generate_service_token()';
        EXECUTE 'DROP TRIGGER IF EXISTS trg_ensure_token_recepciones ON public.recepciones';
        EXECUTE 'CREATE TRIGGER trg_ensure_token_recepciones BEFORE INSERT OR UPDATE ON public.recepciones FOR EACH ROW EXECUTE FUNCTION public.ensure_service_token()';
        EXECUTE $u$
            UPDATE public.recepciones
            SET token = public.generate_service_token()
            WHERE token IS NULL OR btrim(token) = '' OR lower(btrim(token)) IN ('null', 'undefined')
        $u$;
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_recepciones_token ON public.recepciones(token)';
    END IF;
END $$;

-- 6. Índices para búsqueda rápida por token
CREATE INDEX IF NOT EXISTS idx_servicios_pc_token ON public.servicios_pc(token);
CREATE INDEX IF NOT EXISTS idx_servicios_impresoras_token ON public.servicios_impresoras(token);
CREATE INDEX IF NOT EXISTS idx_servicios_celulares_token ON public.servicios_celulares(token);
CREATE INDEX IF NOT EXISTS idx_servicios_cctv_token ON public.servicios_cctv(token);
CREATE INDEX IF NOT EXISTS idx_servicios_redes_token ON public.servicios_redes(token);
CREATE INDEX IF NOT EXISTS idx_servicios_cercos_electricos_token ON public.servicios_cercos_electricos(token);

-- 7. RPC público actualizado: busca en TODAS las tablas de servicios y adjunta fotos
CREATE OR REPLACE FUNCTION public.get_service_by_token(token_input TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    clean_token TEXT;
    result JSONB;
    photos JSONB;
    service_id_val BIGINT;
BEGIN
    clean_token := btrim(COALESCE(token_input, ''));
    IF clean_token = '' OR lower(clean_token) IN ('null', 'undefined') THEN
        RETURN NULL;
    END IF;

    -- 1. servicios_pc
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_pc t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_pc' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_pc'))::json;
    END IF;

    -- 2. servicios_impresoras
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_impresoras t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_impresoras' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_impresoras'))::json;
    END IF;

    -- 3. servicios_celulares
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_celulares t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_celulares' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_celulares'))::json;
    END IF;

    -- 4. servicios_cctv
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_cctv t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_cctv' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_cctv'))::json;
    END IF;

    -- 5. servicios_redes
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_redes t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_redes' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_redes'))::json;
    END IF;

    -- 6. servicios_cercos_electricos
    SELECT to_jsonb(t), t.id INTO result, service_id_val
    FROM public.servicios_cercos_electricos t
    WHERE lower(btrim(t.token)) = lower(clean_token)
    LIMIT 1;
    IF result IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(f.uri), '[]'::jsonb) INTO photos
        FROM public.servicio_fotos f
        WHERE f.servicio_id = service_id_val
          AND (f.tipo_servicio = 'servicios_cercos_electricos' OR f.tipo_servicio IS NULL);
        RETURN (result || jsonb_build_object('fotos_array', photos, 'tipo_tabla', 'servicios_cercos_electricos'))::json;
    END IF;

    -- 7. recepciones (si existe la tabla)
    IF to_regclass('public.recepciones') IS NOT NULL THEN
        EXECUTE 'SELECT to_jsonb(t) FROM public.recepciones t WHERE lower(btrim(t.token)) = lower($1) LIMIT 1'
        INTO result
        USING clean_token;
        IF result IS NOT NULL THEN
            RETURN (result || jsonb_build_object('tipo_tabla', 'recepciones'))::json;
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.get_service_by_token(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.get_service_by_token(TEXT) TO anon, authenticated, service_role;
