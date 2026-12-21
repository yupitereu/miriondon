'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { initAnalytics, syncSessionReplayForRoute, trackPageView } from '@/shared/lib';

export const AnalyticsTracker = () => {
  const pathname = usePathname();

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    if (!pathname) return;
    trackPageView(pathname, window.location.search);
    syncSessionReplayForRoute(pathname);
  }, [pathname]);

  return null;
};
