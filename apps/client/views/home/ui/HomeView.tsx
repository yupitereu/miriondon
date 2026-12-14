import { LandingFeatures } from './LandingFeatures';
import { LandingFooter } from './LandingFooter';
import { LandingHeader } from './LandingHeader';
import { LandingHero } from './LandingHero';
import { LandingPainPoints } from './LandingPainPoints';
import { LandingTrustSections } from './LandingTrustSections';

import type { ProfileHint } from '@/shared/lib';

export const HomeView = ({ hasSessionHint = true, profileHint }: { hasSessionHint?: boolean; profileHint?: ProfileHint }) => (
  <div className="min-h-dvh bg-background text-foreground">
    <LandingHeader hasSessionHint={hasSessionHint} profileHint={profileHint} />
    <main>
      <LandingHero />
      <LandingPainPoints />
      <LandingFeatures />
      <LandingTrustSections />
    </main>
    <LandingFooter hasSessionHint={hasSessionHint} />
  </div>
);
