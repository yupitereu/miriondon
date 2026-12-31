'use client';

import { Button } from '@repo/ui-core';
import { ExternalLink } from 'lucide-react';

import type { CardBenefitGuideItem } from '../model/types';

import { CardConditionText } from './CardConditionText';

export const CardBenefitGuide = ({
  guide,
  benefitDescription,
  officialUrl,
  isExample
}: {
  isExample?: boolean;
  guide?: CardBenefitGuideItem[];
  benefitDescription?: string | null;
  officialUrl?: string;
}) => {
  const trimmedDescription = benefitDescription?.trim() || null;
  const hasGuide = Boolean(guide?.length);
  const hasContent = hasGuide || Boolean(trimmedDescription);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">카드 혜택 안내</h3>
        {officialUrl ? (
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <a href={officialUrl} target="_blank" rel="noreferrer">
              <span>카드사 사이트</span>
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </Button>
        ) : null}
      </div>
      {!hasContent && !officialUrl ? (
        <p className="rounded-xl border border-border bg-muted/30 px-3.5 py-3 text-xs text-muted-foreground break-keep">카드 혜택 요약과 공식 안내 주소를 확인하지 못했어요.</p>
      ) : (
        <>
          {hasGuide ? (
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {guide!.map((item) => (
                <div key={item.title} className="space-y-1.5 p-3.5 sm:p-4">
                  <p className="text-[13px] font-bold text-foreground">{item.title}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground break-keep">{item.description}</p>
                  {item.details?.length ? (
                    <dl className="mt-2 space-y-1.5 rounded-lg bg-muted/40 p-3 text-xs">
                      {item.details.map((detail) => (
                        <div key={detail.label} className="grid grid-cols-1 gap-0.5 sm:grid-cols-[6.5rem_1fr] sm:gap-2">
                          <dt className="font-semibold text-foreground">{detail.label}</dt>
                          <dd className="leading-relaxed text-muted-foreground break-keep">{detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
              ))}
            </div>
          ) : trimmedDescription ? (
            <div className="rounded-xl border border-border bg-card p-3.5 sm:p-4">
              <CardConditionText text={trimmedDescription} fallback="혜택 요약을 확인하지 못했어요." />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground break-keep">혜택 요약을 확인하지 못했어요.</p>
          )}
          {!officialUrl && !isExample ? <p className="text-[11px] text-muted-foreground break-keep">카드사 공식 안내 주소를 확인하지 못했어요.</p> : null}
        </>
      )}
    </section>
  );
};
