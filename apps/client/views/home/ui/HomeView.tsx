import { LandingFeatures } from './LandingFeatures';
import { LandingFooter } from './LandingFooter';
import { LandingHeader } from './LandingHeader';
import { LandingHero } from './LandingHero';
import { LandingPainPoints } from './LandingPainPoints';
import { LandingTrustSections } from './LandingTrustSections';

export const HomeView = () => (
  <div className="min-h-dvh bg-background text-foreground">
    <LandingHeader />
    <main>
      <LandingHero />
      <LandingPainPoints />
      <LandingFeatures />
      <LandingTrustSections />
    </main>
    <LandingFooter />
  </div>
);
