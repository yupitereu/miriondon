import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mixpanelMock = {
  init: vi.fn(),
  track: vi.fn(),
  track_pageview: vi.fn(),
  start_session_recording: vi.fn(),
  stop_session_recording: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn()
};

vi.mock('mixpanel-browser', () => ({ default: mixpanelMock }));

describe('analytics', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MIXPANEL_TOKEN', 'test-token');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('allows session replay only on public routes', async () => {
    const { isPublicReplayRoute } = await import('./analytics');
    expect(isPublicReplayRoute('/')).toBe(true);
    expect(isPublicReplayRoute('/auth')).toBe(true);
    expect(isPublicReplayRoute('/guides')).toBe(true);
    expect(isPublicReplayRoute('/guides/card-budget')).toBe(true);
    expect(isPublicReplayRoute('/onboarding/assets')).toBe(false);
    expect(isPublicReplayRoute('/settlement/monthly')).toBe(false);
    expect(isPublicReplayRoute('/expenses')).toBe(false);
  });

  it('tracks landing view with UTM params and toggles replay across public/private routes', async () => {
    const { trackPageView, syncSessionReplayForRoute } = await import('./analytics');

    trackPageView('/', '?utm_source=instagram&utm_campaign=ep02&ignored=1');
    expect(mixpanelMock.init).toHaveBeenCalledWith(
      'test-token',
      expect.objectContaining({
        api_host: '/mp',
        recorder_src: '/mp/lib/mixpanel-recorder.min.js',
        record_sessions_percent: 0,
        record_heatmap_data: true,
        record_mask_all_inputs: true
      })
    );
    expect(mixpanelMock.track_pageview).toHaveBeenCalledWith({
      page_path: '/',
      utm_source: 'instagram',
      utm_campaign: 'ep02'
    });
    expect(mixpanelMock.track).toHaveBeenCalledWith('landing_view', {
      referrer: undefined,
      utm_source: 'instagram',
      utm_campaign: 'ep02'
    });

    syncSessionReplayForRoute('/');
    expect(mixpanelMock.start_session_recording).toHaveBeenCalledTimes(1);

    syncSessionReplayForRoute('/settlement/monthly');
    expect(mixpanelMock.stop_session_recording).toHaveBeenCalledTimes(1);

    trackPageView('/settlement/monthly');
    expect(mixpanelMock.track).toHaveBeenCalledWith('settlement_view', { period_type: 'monthly' });

    trackPageView('/settlement/annual');
    expect(mixpanelMock.track).toHaveBeenCalledWith('settlement_view', { period_type: 'annual' });
  });

  it('deduplicates identify and resets cleanly on logout', async () => {
    const { identifyAnalyticsUser, resetAnalyticsUser, syncSessionReplayForRoute } = await import('./analytics');

    identifyAnalyticsUser('user-1');
    identifyAnalyticsUser('user-1');
    expect(mixpanelMock.identify).toHaveBeenCalledTimes(1);

    syncSessionReplayForRoute('/auth');
    resetAnalyticsUser();
    expect(mixpanelMock.stop_session_recording).toHaveBeenCalledTimes(1);
    expect(mixpanelMock.reset).toHaveBeenCalledTimes(1);
  });

  it('stays no-op when token is missing', async () => {
    vi.stubEnv('NEXT_PUBLIC_MIXPANEL_TOKEN', '');
    const { trackEvent } = await import('./analytics');

    trackEvent('cta_click', { location: 'header_login' });
    expect(mixpanelMock.init).not.toHaveBeenCalled();
    expect(mixpanelMock.track).not.toHaveBeenCalled();
  });
});
