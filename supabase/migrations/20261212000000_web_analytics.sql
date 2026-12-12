-- ==============================================================================
-- MIGRACIÓN: ANALÍTICA WEB PRIVADA (cubiservicios.lat /info)
-- Registra visitas, ubicación aproximada, dispositivo, origen, duración, scroll
-- y eventos de interacción. Acceso estrictamente cerrado por RLS (solo service_role).
-- ==============================================================================

-- 1. Tabla principal de visitas
CREATE TABLE IF NOT EXISTS public.web_visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    -- Identificadores anónimos de visitante y sesión
    visitor_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    is_returning BOOLEAN NOT NULL DEFAULT false,

    -- Página visitada
    hostname TEXT,
    path TEXT NOT NULL,
    full_url TEXT,
    page_title TEXT,

    -- Origen del tráfico y UTMs
    referrer TEXT,
    referrer_domain TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    utm_content TEXT,
    utm_term TEXT,

    -- Red y ubicación aproximada (resuelta en servidor)
    ip_address TEXT,
    country TEXT,
    country_code TEXT,
    region TEXT,
    city TEXT,
    isp TEXT,

    -- Dispositivo y navegador
    user_agent TEXT,
    device_type TEXT NOT NULL DEFAULT 'desktop',
    os TEXT,
    browser TEXT,
    screen_resolution TEXT,
    viewport TEXT,
    language TEXT,
    timezone TEXT,
    connection_type TEXT,

    -- Engagement
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    max_scroll_pct SMALLINT NOT NULL DEFAULT 0,
    is_bot BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT chk_web_visits_device_type
        CHECK (device_type IN ('mobile', 'tablet', 'desktop', 'bot')),
    CONSTRAINT chk_web_visits_duration
        CHECK (duration_seconds >= 0 AND duration_seconds <= 86400),
    CONSTRAINT chk_web_visits_scroll
        CHECK (max_scroll_pct >= 0 AND max_scroll_pct <= 100)
);

-- 2. Tabla de eventos de interacción (clics en WhatsApp, teléfono, cotizador, etc.)
CREATE TABLE IF NOT EXISTS public.web_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    visit_id UUID REFERENCES public.web_visits(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    event_label TEXT,
    path TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 3. Índices para consultas rápidas del panel /info
CREATE INDEX IF NOT EXISTS idx_web_visits_created_at ON public.web_visits (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_web_visits_visitor_id ON public.web_visits (visitor_id);
CREATE INDEX IF NOT EXISTS idx_web_visits_session_id ON public.web_visits (session_id);
CREATE INDEX IF NOT EXISTS idx_web_visits_path ON public.web_visits (path);
CREATE INDEX IF NOT EXISTS idx_web_visits_is_bot_created_at ON public.web_visits (is_bot, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_web_events_created_at ON public.web_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_web_events_visit_id ON public.web_events (visit_id);
CREATE INDEX IF NOT EXISTS idx_web_events_event_type ON public.web_events (event_type);

-- 4. Trigger de updated_at en web_visits
CREATE OR REPLACE FUNCTION public.set_web_visits_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_web_visits_updated_at ON public.web_visits;
CREATE TRIGGER trg_web_visits_updated_at
    BEFORE UPDATE ON public.web_visits
    FOR EACH ROW
    EXECUTE FUNCTION public.set_web_visits_updated_at();

-- 5. Seguridad estricta: RLS habilitado sin políticas públicas.
-- Nadie puede leer ni escribir directamente con anon/authenticated;
-- solo las Edge Functions autenticadas con service_role tienen acceso.
ALTER TABLE public.web_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.web_visits FROM anon, authenticated;
REVOKE ALL ON TABLE public.web_events FROM anon, authenticated;
