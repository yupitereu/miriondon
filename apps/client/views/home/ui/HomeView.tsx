import { LandingAiSection } from './LandingAiSection';
import { LandingFamilySection } from './LandingFamilySection';
import { LandingFeatures, LandingFunds } from './LandingFeatures';
import { LandingFooter } from './LandingFooter';
import { LandingHeader } from './LandingHeader';
import { LandingHero } from './LandingHero';
import { LandingInstallSection } from './LandingInstallSection';
import { LandingPricingSection } from './LandingPricingSection';
import { LandingTrustSections } from './LandingTrustSections';

import type { ProfileHint } from '@/shared/lib';

export const HomeView = ({ hasSessionHint = true, profileHint }: { hasSessionHint?: boolean; profileHint?: ProfileHint }) => (
  <div className="min-h-dvh bg-background text-foreground">
    <LandingHeader hasSessionHint={hasSessionHint} profileHint={profileHint} />
    <main>
      <LandingHero />
      <LandingAiSection />
      <LandingFunds />
      <LandingFeatures />
      <LandingFamilySection />
      <LandingInstallSection />
      <LandingPricingSection />
      <LandingTrustSections />
    </main>
    <LandingFooter hasSessionHint={hasSessionHint} />
  </div>
);
