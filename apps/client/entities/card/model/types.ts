import type { ReactNode } from 'react';

export type CardBenefitGuideItem = {
  title: string;
  description: string;
  details?: { label: string; value: string }[];
};

export type CardTierItem = {
  step: number;
  threshold: number;
  benefits: { name: string; limit: string }[];
};

export type CardPerformanceRuleProgress = {
  id: string;
  title: string;
  periodCaption?: string;
  isNoCondition?: boolean;
  applied?: {
    title: string;
    basisLabel: string;
    amount: number | null;
    amountNote?: string;
  };
  currentAmount: number | null;
  rollingAverageMonths?: 3 | 6;
  tiers: CardTierItem[];
};

export type CardPerformanceItem = {
  id: string;
  name: string;
  issuer?: string;
  last4?: string;
  plateColor?: string | null;
  plateOrientation?: 'vertical' | 'horizontal';
  plateLabel?: string | null;
  kind?: 'credit' | 'debit';
  totalAmount: number | null;
  meta: ReactNode;
  needsReview?: boolean;
  tiers: CardTierItem[];
  rules?: CardPerformanceRuleProgress[];
  benefitGuide?: CardBenefitGuideItem[];
  benefitDescription?: string | null;
  officialUrl?: string;
};
