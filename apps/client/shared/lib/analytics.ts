import mixpanel, { type Dict } from 'mixpanel-browser';

const MIXPANEL_TOKEN = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN?.trim() ?? '';
const MIXPANEL_ENABLED = Boolean(MIXPANEL_TOKEN) && process.env.NODE_ENV !== 'test';

const PUBLIC_REPLAY_ROUTES = new Set(['/', '/auth', '/guides']);

let initialized = false;
let identifiedUserId: string | null = null;
let replayActive = false;

const isBrowser = () => typeof window !== 'undefined';

export const isPublicReplayRoute = (pathname: string) => PUBLIC_REPLAY_ROUTES.has(pathname) || pathname.startsWith('/guides/');

export const initAnalytics = () => {
  if (!MIXPANEL_ENABLED || !isBrowser() || initialized) return false;
  mixpanel.init(MIXPANEL_TOKEN, {
    api_host: '/mp',
    recorder_src: '/mp/lib/mixpanel-recorder.min.js',
    track_pageview: false,
    persistence: 'localStorage',
    ignore_dnt: false,
    record_sessions_percent: 0,
    record_heatmap_data: true,
    record_mask_all_inputs: true,
    record_mask_all_text: false
  });
  initialized = true;
  return true;
};

export const trackEvent = (eventName: string, properties?: Dict) => {
  if (!MIXPANEL_ENABLED || !isBrowser()) return;
  if (!initialized) initAnalytics();
  if (!initialized) return;
  mixpanel.track(eventName, properties);
};

export const trackPageView = (pathname: string, search?: string) => {
  if (!MIXPANEL_ENABLED || !isBrowser()) return;
  if (!initialized) initAnalytics();
  if (!initialized) return;

  const params = new URLSearchParams(search ?? '');
  const utmProps: Dict = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = params.get(key);
    if (value) utmProps[key] = value;
  }

  mixpanel.track_pageview({
    page_path: pathname,
    ...utmProps
  });

  if (pathname === '/') {
    mixpanel.track('landing_view', {
      referrer: document.referrer || undefined,
      ...utmProps
    });
  } else if (pathname === '/settlement/monthly' || pathname === '/settlement/annual') {
    mixpanel.track('settlement_view', {
      period_type: pathname === '/settlement/monthly' ? 'monthly' : 'annual'
    });
  }
};

export const syncSessionReplayForRoute = (pathname: string) => {
  if (!MIXPANEL_ENABLED || !isBrowser()) return;
  if (!initialized) initAnalytics();
  if (!initialized) return;

  const shouldRecord = isPublicReplayRoute(pathname);
  if (shouldRecord && !replayActive) {
    mixpanel.start_session_recording();
    replayActive = true;
  } else if (!shouldRecord && replayActive) {
    mixpanel.stop_session_recording();
    replayActive = false;
  }
};

export const identifyAnalyticsUser = (userId: string) => {
  if (!MIXPANEL_ENABLED || !isBrowser() || !userId) return;
  if (!initialized) initAnalytics();
  if (!initialized || identifiedUserId === userId) return;
  mixpanel.identify(userId);
  identifiedUserId = userId;
};

export const resetAnalyticsUser = () => {
  if (!MIXPANEL_ENABLED || !isBrowser() || !initialized) return;
  if (replayActive) {
    mixpanel.stop_session_recording();
    replayActive = false;
  }
  mixpanel.reset();
  identifiedUserId = null;
};
