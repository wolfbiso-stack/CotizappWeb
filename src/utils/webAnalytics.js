// ==============================================================================
// ANALÍTICA WEB PROPIA (FIRST-PARTY) PARA CUBI SERVICIOS
// Registra visitas, cambios de ruta SPA, tiempo en página, profundidad de scroll
// y clics de conversión (WhatsApp, teléfono, correo, cotizar) hacia `track-visit`.
// ==============================================================================

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const VISITOR_KEY = 'cubi_analytics_vid_v1';
const VISITOR_FIRST_SEEN_KEY = 'cubi_analytics_first_seen_v1';
const SESSION_KEY = 'cubi_analytics_sid_v1';

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getOrCreateIdentity() {
    let visitorId = null;
    let isReturning = false;
    let sessionId = null;

    try {
        visitorId = localStorage.getItem(VISITOR_KEY);
        const firstSeen = localStorage.getItem(VISITOR_FIRST_SEEN_KEY);
        if (visitorId) {
            // Se considera recurrente si ya había visitado hace más de 30 minutos
            const elapsed = firstSeen ? Date.now() - Number(firstSeen) : 0;
            isReturning = elapsed > 30 * 60 * 1000;
        } else {
            visitorId = generateId();
            localStorage.setItem(VISITOR_KEY, visitorId);
            localStorage.setItem(VISITOR_FIRST_SEEN_KEY, String(Date.now()));
        }
    } catch {
        visitorId = generateId();
    }

    try {
        sessionId = sessionStorage.getItem(SESSION_KEY);
        if (!sessionId) {
            sessionId = generateId();
            sessionStorage.setItem(SESSION_KEY, sessionId);
        }
    } catch {
        sessionId = generateId();
    }

    return { visitorId, sessionId, isReturning };
}

function getNormalizedPath() {
    const pathname = window.location.pathname || '/';
    const hash = window.location.hash || '';
    if (hash.startsWith('#/')) {
        return hash.slice(1).split('?')[0] || '/';
    }
    return pathname;
}

function getUtmParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        utm_source: params.get('utm_source') || undefined,
        utm_medium: params.get('utm_medium') || undefined,
        utm_campaign: params.get('utm_campaign') || undefined,
        utm_content: params.get('utm_content') || undefined,
        utm_term: params.get('utm_term') || undefined,
    };
}

function getConnectionType() {
    try {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!conn) return undefined;
        return conn.effectiveType || conn.type || undefined;
    } catch {
        return undefined;
    }
}

function getTimezone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
        return undefined;
    }
}

function computeScrollPct() {
    try {
        const doc = document.documentElement;
        const scrollTop = window.scrollY || doc.scrollTop || 0;
        const viewportH = window.innerHeight || doc.clientHeight || 0;
        const totalH = Math.max(doc.scrollHeight || 0, document.body?.scrollHeight || 0);
        if (totalH <= 0) return 0;
        const pct = Math.round(((scrollTop + viewportH) / totalH) * 100);
        return Math.max(0, Math.min(100, pct));
    } catch {
        return 0;
    }
}

async function postTrack(payload, { keepalive = false } = {}) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
    try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/track-visit`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                apikey: SUPABASE_ANON_KEY,
                Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            },
            body: JSON.stringify(payload),
            keepalive,
        });
        if (!keepalive && res.ok) {
            return await res.json();
        }
    } catch {
        // Silencioso: la analítica nunca debe afectar al visitante
    }
    return null;
}

let initialized = false;

export function initWebAnalytics() {
    if (initialized || typeof window === 'undefined') return () => {};
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return () => {};

    const initialPath = getNormalizedPath();
    if (/^\/info(?:\/|$)/i.test(initialPath)) {
        return () => {};
    }

    initialized = true;
    const { visitorId, sessionId, isReturning } = getOrCreateIdentity();

    let currentVisitId = null;
    let currentPath = '';
    let pageEnteredAt = Date.now();
    let accumulatedVisibleMs = 0;
    let visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
    let maxScrollPct = computeScrollPct();
    let lastSentDuration = 0;
    let lastSentScroll = 0;

    function getCurrentDurationSeconds() {
        const liveMs = visibleSince ? Date.now() - visibleSince : 0;
        const totalMs = accumulatedVisibleMs + liveMs;
        // Fallback si nunca disparó visibility correctamente
        const wallMs = Date.now() - pageEnteredAt;
        return Math.max(0, Math.round(Math.min(totalMs || wallMs, 86400000) / 1000));
    }

    function sendHeartbeat(keepalive = true) {
        if (!currentVisitId) return;
        const duration_seconds = getCurrentDurationSeconds();
        const max_scroll_pct = Math.max(maxScrollPct, computeScrollPct());

        if (duration_seconds === lastSentDuration && max_scroll_pct === lastSentScroll) {
            return;
        }
        lastSentDuration = duration_seconds;
        lastSentScroll = max_scroll_pct;

        postTrack(
            {
                action: 'heartbeat',
                visit_id: currentVisitId,
                session_id: sessionId,
                duration_seconds,
                max_scroll_pct,
            },
            { keepalive }
        );
    }

    async function trackPageView(pathToTrack) {
        if (!pathToTrack || /^\/info(?:\/|$)/i.test(pathToTrack)) return;
        if (pathToTrack === currentPath && currentVisitId) return;

        // Cerrar visita anterior si había una
        if (currentVisitId) {
            sendHeartbeat(true);
        }

        currentPath = pathToTrack;
        currentVisitId = null;
        pageEnteredAt = Date.now();
        accumulatedVisibleMs = 0;
        visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
        maxScrollPct = computeScrollPct();
        lastSentDuration = 0;
        lastSentScroll = 0;

        const utms = getUtmParams();
        const payload = {
            action: 'pageview',
            visitor_id: visitorId,
            session_id: sessionId,
            is_returning: isReturning,
            hostname: window.location.hostname,
            path: pathToTrack,
            full_url: window.location.href,
            page_title: document.title,
            referrer: document.referrer || undefined,
            ...utms,
            screen_resolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
            viewport: `${window.innerWidth || 0}x${window.innerHeight || 0}`,
            language: navigator.language || undefined,
            timezone: getTimezone(),
            connection_type: getConnectionType(),
            max_scroll_pct: maxScrollPct,
        };

        const result = await postTrack(payload, { keepalive: false });
        if (result?.ok && result?.visit_id && currentPath === pathToTrack) {
            currentVisitId = result.visit_id;
        }
    }

    // 1. Registrar visita inicial
    trackPageView(initialPath);

    // 2. Scroll tracking (throttled)
    let scrollTimer = null;
    const onScroll = () => {
        if (scrollTimer) return;
        scrollTimer = window.setTimeout(() => {
            scrollTimer = null;
            const pct = computeScrollPct();
            if (pct > maxScrollPct) maxScrollPct = pct;
        }, 300);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // 3. Tiempo activo y envío al ocultar/salir
    const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
            if (visibleSince) {
                accumulatedVisibleMs += Date.now() - visibleSince;
                visibleSince = null;
            }
            sendHeartbeat(true);
        } else {
            visibleSince = Date.now();
        }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onPageHide = () => {
        if (visibleSince) {
            accumulatedVisibleMs += Date.now() - visibleSince;
            visibleSince = null;
        }
        sendHeartbeat(true);
    };
    window.addEventListener('pagehide', onPageHide);

    // Heartbeat periódico cada 25 segundos si la pestaña está visible
    const heartbeatInterval = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
            sendHeartbeat(false);
        }
    }, 25000);

    // 4. Detectar navegación SPA (pushState, popstate, hashchange)
    const onRouteChange = () => {
        window.setTimeout(() => {
            const nextPath = getNormalizedPath();
            if (nextPath !== currentPath) {
                trackPageView(nextPath);
            }
        }, 60);
    };

    const originalPushState = window.history.pushState;
    window.history.pushState = function (...args) {
        const ret = originalPushState.apply(this, args);
        onRouteChange();
        return ret;
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);

    // 5. Tracking automático de clics clave (WhatsApp, teléfono, correo, cotizar)
    const onClick = (ev) => {
        const target = ev.target?.closest?.('a, button');
        if (!target) return;

        const href = (target.getAttribute('href') || '').trim();
        const text = (target.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);

        let eventType = null;
        let eventLabel = text || href;

        if (/wa\.me|api\.whatsapp\.com|whatsapp\.com\/send/i.test(href)) {
            eventType = 'whatsapp_click';
            eventLabel = text || 'WhatsApp';
        } else if (/^tel:/i.test(href)) {
            eventType = 'phone_click';
            eventLabel = href.replace(/^tel:/i, '') || text;
        } else if (/^mailto:/i.test(href)) {
            eventType = 'email_click';
            eventLabel = href.replace(/^mailto:/i, '') || text;
        } else if (
            target.tagName === 'BUTTON' &&
            /cotizar|solicitar cotizaci|enviar mensaje|enviar solicitud/i.test(text)
        ) {
            eventType = 'quote_open';
            eventLabel = text;
        }

        if (eventType) {
            postTrack(
                {
                    action: 'event',
                    visit_id: currentVisitId,
                    visitor_id: visitorId,
                    session_id: sessionId,
                    event_type: eventType,
                    event_label: eventLabel,
                    path: currentPath || getNormalizedPath(),
                    metadata: href ? { href: href.slice(0, 240) } : {},
                },
                { keepalive: true }
            );
        }
    };
    document.addEventListener('click', onClick, true);

    return () => {
        initialized = false;
        window.history.pushState = originalPushState;
        window.removeEventListener('scroll', onScroll);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('popstate', onRouteChange);
        window.removeEventListener('hashchange', onRouteChange);
        document.removeEventListener('click', onClick, true);
        window.clearInterval(heartbeatInterval);
        if (scrollTimer) window.clearTimeout(scrollTimer);
    };
}
