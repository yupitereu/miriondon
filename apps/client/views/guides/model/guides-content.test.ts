import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUIDE_ARTICLES, getGuideArticleBySlug } from './guides-content';

describe('사용 가이드', () => {
  it('기존 가이드 주소를 유지하고 각 글의 주소는 중복되지 않는다', () => {
    const slugs = GUIDE_ARTICLES.map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of [
      'install',
      'no-bank-link-budget',
      'card-budget',
      'card-performance',
      'installments',
      'fixed-expenses',
      'shared-ledger',
      'split-bill',
      'ai-assistant',
      'data-integrity-vs-auto-input'
    ]) {
      expect(getGuideArticleBySlug(slug)?.slug).toBe(slug);
    }
  });
  it.each(GUIDE_ARTICLES.filter((article) => article.slug !== 'install'))('$slug의 모든 단계에 따라 할 설명과 실제 화면의 강조 위치가 있다', (article) => {
    expect(article.tutorialSteps.length).toBeGreaterThan(0);
    expect(article.faqs.length).toBeGreaterThan(0);
    expect(new Set(article.tutorialSteps.map((step) => step.title)).size).toBe(article.tutorialSteps.length);
    for (const step of article.tutorialSteps) {
      expect(step.instructions.length).toBeGreaterThan(0);
      expect(step.check.trim()).not.toBe('');
      expect(existsSync(resolve(process.cwd(), 'public/guides', step.screen + '.jpg')), step.screen).toBe(true);
      expect(step.targets.length).toBeGreaterThan(0);
      for (const {
        rect: [x, y, w, h],
        label
      } of step.targets) {
        expect(label.trim()).not.toBe('');
        expect(Math.min(x, y, w, h)).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(412);
        expect(y + h).toBeLessThanOrEqual(860);
      }
    }
  });
});
