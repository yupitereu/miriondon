import { assistantGuides } from './assistant-guides';
import { GUIDES_TRUST_META, type GuideArticle } from './guide-types';
import { installGuide } from './install-guide';
import { paymentsGuides } from './payments-guides';
import { recordingGuides } from './recording-guides';
import { reviewGuides } from './review-guides';
import { sharingGuides } from './sharing-guides';
import { startGuides } from './start-guides';
export { GUIDES_TRUST_META, type GuideArticle, type GuideSlug } from './guide-types';

export const GUIDE_GROUPS = [
  { name: '시작하기', articles: startGuides },
  { name: '예산과 기록', articles: recordingGuides },
  { name: '카드와 정산', articles: paymentsGuides },
  { name: '월별 결산과 잔액', articles: reviewGuides },
  { name: '가족과 사용하기', articles: sharingGuides },
  { name: 'AI 비서 꿀이', articles: assistantGuides },
  { name: '앱 설치', articles: [installGuide] }
];
export const GUIDE_ARTICLES: readonly GuideArticle[] = GUIDE_GROUPS.flatMap((group) =>
  group.articles.map((article) => ({
    ...article,
    author: GUIDES_TRUST_META.author,
    publishedAt: GUIDES_TRUST_META.publishedAt,
    updatedAt: GUIDES_TRUST_META.updatedAt
  }))
);
export const getGuideArticleBySlug = (slug: string) => GUIDE_ARTICLES.find((article) => article.slug === slug);
