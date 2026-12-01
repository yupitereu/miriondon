'use client';

import { Button } from '@repo/ui-core';

export type CardBenefitGuideItem = { title: string; description: string; details?: { label: string; value: string }[] };

export const CardBenefitGuide = ({ guide, officialUrl }: { guide?: CardBenefitGuideItem[]; officialUrl?: string }) => {
  const hasGuide = Boolean(guide?.length);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">카드 혜택 안내</h3>
        {officialUrl ? (
          <Button asChild variant="outline" size="sm">
            <a href={officialUrl} target="_blank" rel="noreferrer">
              카드사 사이트에서 보기
            </a>
          </Button>
        ) : null}
      </div>
      {!hasGuide && !officialUrl ? (
        <p className="text-xs text-muted-foreground break-keep">카드 혜택 요약과 공식 안내 주소를 확인하지 못했어요.</p>
      ) : (
        <>
          {hasGuide ? (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {guide!.map((item) => (
                <div key={item.title} className="space-y-1 p-3">
                  <p className="text-xs font-semibold text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                  {item.details?.length ? (
                    <dl className="space-y-2 pt-2 text-xs">
                      {item.details.map((detail) => (
                        <div key={detail.label} className="grid grid-cols-1 gap-0.5 sm:grid-cols-[6rem_1fr] sm:gap-2">
                          <dt className="font-semibold text-foreground">{detail.label}</dt>
                          <dd className="text-muted-foreground">{detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground break-keep">혜택 요약을 확인하지 못했어요.</p>
          )}
          {!officialUrl ? <p className="text-xs text-muted-foreground break-keep">카드사 공식 안내 주소를 확인하지 못했어요.</p> : null}
        </>
      )}
    </div>
  );
};
