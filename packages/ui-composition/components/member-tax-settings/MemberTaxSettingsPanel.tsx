'use client';

import { Badge, Button, Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { Building2, Check, CircleHelp, Plus } from 'lucide-react';
import { useId } from 'react';

import { toast } from '../common-toast/common-toast-store';

export type MemberTaxStatusValue = 'none' | 'worker' | 'dependent';

export type MemberTaxBusinessItem = {
  id: string;
  name: string;
  businessNumber?: string;
  vatType?: '간이과세자' | '일반과세자' | '면세사업자';
  active: boolean;
};

export type MemberTaxSettingsPanelProps<TBusiness extends MemberTaxBusinessItem = MemberTaxBusinessItem> = {
  taxStatus?: MemberTaxStatusValue;
  isFreelancer?: boolean;
  businesses: readonly TBusiness[];
  onTaxStatusChange: (status: MemberTaxStatusValue) => void;
  onIsFreelancerChange?: (isFreelancer: boolean) => void;
  onAddBusiness: () => void;
  onEditBusiness: (business: TBusiness) => void;
};

export const MemberTaxSettingsPanel = <TBusiness extends MemberTaxBusinessItem>({
  taxStatus,
  isFreelancer = false,
  businesses,
  onTaxStatusChange,
  onIsFreelancerChange,
  onAddBusiness,
  onEditBusiness
}: MemberTaxSettingsPanelProps<TBusiness>) => {
  const sectionId = useId();
  const taxProfileSectionId = useId();
  const hasActiveBusiness = businesses.some((item) => item.active);
  const workerOptions = [
    {
      key: 'worker' as const,
      label: '근로자',
      checked: taxStatus === 'worker',
      blocked: false,
      onToggle: () => onTaxStatusChange(taxStatus === 'worker' ? 'none' : 'worker')
    },
    {
      key: 'dependent' as const,
      label: '근로자의 부양가족',
      checked: taxStatus === 'dependent',
      blocked: hasActiveBusiness,
      onToggle: () => {
        if (hasActiveBusiness) {
          toast({
            title: '근로자의 부양가족을 선택할 수 없어요',
            description: '사업자가 있으면 부양가족으로 설정할 수 없어요.',
            variant: 'destructive'
          });
          return;
        }
        onTaxStatusChange(taxStatus === 'dependent' ? 'none' : 'dependent');
      }
    }
  ];
  const renderCheckboxOption = (option: { key: string; label: string; checked: boolean; blocked?: boolean; onToggle: () => void }) => (
    <button
      key={option.key}
      type="button"
      role="checkbox"
      aria-checked={option.checked}
      aria-disabled={option.blocked || undefined}
      onClick={option.onToggle}
      className={cn(
        'flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
        option.blocked
          ? 'border-border bg-muted/40 opacity-60 hover:bg-muted/60'
          : option.checked
            ? 'border-primary bg-primary-tint/45'
            : 'border-border bg-card hover:bg-accent/50'
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors',
            option.checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong bg-background'
          )}
        >
          {option.checked ? <Check className="size-3 stroke-[3]" /> : null}
        </span>
        <span className="min-w-0 text-sm font-medium text-foreground">{option.label}</span>
      </span>
    </button>
  );

  return (
    <section className="grid min-w-0 gap-3 border-t border-border pt-3">
      <h3 className="text-sm font-bold text-foreground">세무 기록 설정</h3>
      <div className="grid min-w-0 gap-3.5 rounded-xl border border-border bg-muted/30 p-3.5">
        <section aria-labelledby={taxProfileSectionId} className="grid min-w-0 gap-2">
          <div className="flex items-center gap-1.5">
            <h4 id={taxProfileSectionId} className="text-xs font-semibold">
              소득 · 부양가족 구분
            </h4>
            {taxStatus === undefined && !isFreelancer ? (
              <Badge variant="neutral" className="border border-dashed border-border-strong bg-transparent text-muted-foreground">
                미설정
              </Badge>
            ) : null}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="소득 · 부양가족 구분 안내"
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <CircleHelp className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(19rem,calc(100vw-2rem))] space-y-2 p-3 text-xs leading-relaxed break-keep">
                <p>
                  <strong>근로자</strong>: 올해 본인의 근로소득이 있는 경우예요.
                </p>
                <div className="space-y-1">
                  <p>
                    <strong>근로자의 부양가족</strong>: 연 소득금액 100만 원 이하(근로소득만 있으면 총급여 500만 원 이하)이면서 근로자의 가족이에요.
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-muted-foreground">
                    <li>배우자 · 장애인: 나이 제한 없음</li>
                    <li>직계존속(부모 등): 만 60세 이상</li>
                    <li>직계비속·형제자매(자녀 등): 만 20세 이하</li>
                  </ul>
                </div>
                <p>
                  <strong>프리랜서 (3.3%)</strong>: 별도 사업자 등록 없이 3.3% 원천징수 인적용역 사업소득이 있는 경우예요. 근로자와 함께 선택할 수 있어요.
                </p>
              </PopoverContent>
            </Popover>
          </div>
          <p className="text-[11px] text-muted-foreground">해당하는 항목이 없으면 체크 없이 저장하세요.</p>
          <div role="group" aria-labelledby={taxProfileSectionId} className="grid gap-1.5">
            {workerOptions.map(renderCheckboxOption)}
          </div>
          <div className="grid gap-1.5 border-t border-border/70 pt-2.5">
            {renderCheckboxOption({
              key: 'freelancer',
              label: '프리랜서 (3.3%)',
              checked: isFreelancer,
              onToggle: () => onIsFreelancerChange?.(!isFreelancer)
            })}
          </div>
        </section>

        <section aria-labelledby={sectionId} className="grid min-w-0 gap-2.5 border-t border-border pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <h4 id={sectionId} className="text-xs font-semibold">
              개인사업자
            </h4>
            <Button type="button" size="sm" variant="outline" onClick={onAddBusiness}>
              <Plus className="size-4" /> 사업자 정보 추가
            </Button>
          </div>
          {businesses.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {businesses.map((business) => (
                <li key={business.id} className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="min-w-0 text-sm font-medium wrap-anywhere">{business.name}</span>
                      {business.vatType ? <Badge variant="neutral">{business.vatType}</Badge> : null}
                      {!business.active ? <Badge variant="neutral">사용 중지</Badge> : null}
                    </div>
                    {business.businessNumber ? <span className="text-xs text-muted-foreground tabular-nums">{business.businessNumber}</span> : null}
                  </div>
                  <Button type="button" size="sm" variant="outline" className="shrink-0" aria-label={`${business.name} 수정`} onClick={() => onEditBusiness(business)}>
                    수정
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex min-w-0 items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-background/70 px-3 py-3 text-center">
              <Building2 className="size-4 shrink-0 text-primary" />
              <span className="text-xs font-medium text-muted-foreground">등록된 사업자가 없어요</span>
            </div>
          )}
        </section>
      </div>
    </section>
  );
};
