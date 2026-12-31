export const GUIDES_TRUST_META = { author: '미리온돈 팀', publishedAt: '2026-12-18', updatedAt: '2026-12-30', contactEmail: 'miriondon.support@gmail.com' } as const;
export type GuideSlug =
  | 'install'
  | 'no-bank-link-budget'
  | 'assets'
  | 'card-setup'
  | 'card-search'
  | 'monthly-budget'
  | 'expense'
  | 'account-expense'
  | 'income'
  | 'categories'
  | 'fixed-expenses'
  | 'fixed-income'
  | 'card-budget'
  | 'card-performance'
  | 'card-benefits'
  | 'installments'
  | 'installment-prepayment'
  | 'split-bill'
  | 'monthly-summary'
  | 'balances'
  | 'next-month'
  | 'data-integrity-vs-auto-input'
  | 'family-records'
  | 'shared-ledger'
  | 'private-assets'
  | 'ai-assistant'
  | 'ai-voice'
  | 'excel-import'
  | 'ai-rules'
  | 'ai-credits';
export type GuideTutorialStep = {
  menuPath: string;
  title: string;
  instructions: readonly string[];
  check: string;
  screen: string;
  // 모바일 캡처의 CSS 픽셀 기준 위치. 확대해도 설명 번호와 표시 위치가 일치해야 한다.
  targets: readonly { label: string; rect: readonly [number, number, number, number] }[];
};
export type GuideContent = {
  slug: GuideSlug;
  badge: string;
  shortTitle: string;
  title: string;
  summary: string;
  seoTitle?: string;
  seoDescription?: string;
  tldr: string;
  tutorialSteps: readonly GuideTutorialStep[];
  faqs: readonly { question: string; answer: string }[];
};
export type GuideArticle = GuideContent & { publishedAt: string; updatedAt: string; author: string };
