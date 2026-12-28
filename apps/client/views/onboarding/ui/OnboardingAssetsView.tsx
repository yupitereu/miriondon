'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { Badge, Button, Input, NoticeBox, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { Landmark, Plus, Trash2 } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';

import { useOnboardingDraft } from '../model/useOnboardingDraftStore';

import { InstitutionLogo } from '@/entities/ledger';
import { InstitutionComboboxField } from '@/features/ledger-assets';
import { formatWon, showValidationAlert } from '@/shared/lib';

const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';

export const OnboardingAssetsView = () => {
  const { livingAssets, setLivingAssets, hasLivingAsset, members, outsiders } = useOnboardingDraft();
  const [assetKind, setAssetKind] = useState<'일반계좌' | '현금'>('일반계좌');
  const [assetOwner, setAssetOwner] = useState('me');
  const [assetName, setAssetName] = useState('');
  const [assetNameInvalid, setAssetNameInvalid] = useState(false);
  const [assetInstitution, setAssetInstitution] = useState('');
  const [assetMemo, setAssetMemo] = useState('');
  const [assetBalance, setAssetBalance] = useState<number | null>(0);
  const [assetBalanceInvalid, setAssetBalanceInvalid] = useState(false);

  const owners = [...members.filter((member) => member.id === 'me'), ...outsiders];
  const resolvedAssetOwner = owners.some((member) => member.id === assetOwner) ? assetOwner : 'me';

  const handleAddQuickAsset = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = assetName.trim();
    if (!trimmed) {
      setAssetNameInvalid(true);
      void showValidationAlert([assetKind === '현금' ? '현금 이름을 입력해 주세요.' : '계좌명을 입력해 주세요.']);
      return;
    }
    if (assetBalance === null || !Number.isSafeInteger(assetBalance)) {
      setAssetBalanceInvalid(true);
      void showValidationAlert(['현재 잔액을 입력해 주세요.']);
      return;
    }
    setAssetNameInvalid(false);
    setAssetBalanceInvalid(false);
    setLivingAssets((prev) => [
      ...prev,
      {
        id: `quick-asset-${Date.now()}`,
        kind: assetKind,
        name: trimmed,
        ownerMemberId: resolvedAssetOwner,
        institution: assetKind === '일반계좌' ? assetInstitution.trim() || undefined : undefined,
        memo: assetMemo.trim() || undefined,
        balance: Math.max(0, Math.trunc(assetBalance))
      }
    ]);
    setAssetName('');
    setAssetInstitution('');
    setAssetMemo('');
    setAssetBalance(0);
  };

  return (
    <div className="space-y-4">
      {!hasLivingAsset ? <NoticeBox variant="warning">생활비로 사용하는 계좌나 현금을 1개 이상 등록하면 바로 가계부를 시작할 수 있어요.</NoticeBox> : null}

      <section className={cn(sectionClass, 'space-y-4')}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Landmark aria-hidden="true" className="size-4 shrink-0 text-primary" />
            <h2 className="truncate text-sm font-bold text-foreground">생활비 계좌 · 현금 빠른 추가</h2>
          </div>
          <Button type="submit" form="quick-asset-form" variant={hasLivingAsset ? 'secondary' : 'primary'} size="sm" className="shrink-0">
            <Plus className="size-4" /> 추가
          </Button>
        </div>

        <form id="quick-asset-form" onSubmit={handleAddQuickAsset} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">구분</span>
              <Select value={assetKind} onValueChange={(next) => setAssetKind(next as '일반계좌' | '현금')}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="일반계좌">일반계좌 (입출금)</SelectItem>
                  <SelectItem value="현금">현금</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">소유자</span>
              <Select value={resolvedAssetOwner} onValueChange={setAssetOwner}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {owners.map((member) => (
                    <SelectItem key={member.id} value={member.id}>
                      {member.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="quick-asset-name" className="text-xs font-semibold text-foreground">
                {assetKind === '현금' ? '현금 이름' : '계좌명'}
              </label>
              <Input
                id="quick-asset-name"
                maxLength={30}
                placeholder={assetKind === '현금' ? '예: 지갑 현금' : '예: 국민 생활비 통장'}
                value={assetName}
                invalid={assetNameInvalid}
                onChange={(event) => {
                  setAssetName(event.target.value);
                  if (assetNameInvalid) setAssetNameInvalid(false);
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="quick-asset-balance" className="text-xs font-semibold text-foreground">
                현재 잔액
              </label>
              <NumberInput
                id="quick-asset-balance"
                suffix="원"
                value={assetBalance}
                invalid={assetBalanceInvalid}
                onValueChange={(value) => {
                  setAssetBalance(value);
                  setAssetBalanceInvalid(false);
                }}
              />
            </div>

            {assetKind === '일반계좌' ? (
              <InstitutionComboboxField
                id="quick-asset-institution"
                label="금융기관 (선택)"
                subtype="bank_account"
                maxLength={30}
                placeholder="예: KB국민은행"
                value={assetInstitution}
                onChange={setAssetInstitution}
              />
            ) : null}

            <div className={cn('flex flex-col gap-1.5', assetKind === '현금' && 'sm:col-span-2')}>
              <label htmlFor="quick-asset-memo" className="flex min-h-5 items-center text-xs font-semibold text-foreground">
                용도 · 메모 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
              </label>
              <Input id="quick-asset-memo" maxLength={80} placeholder="예: 급여 입금 · 생활비 주 계좌" value={assetMemo} onChange={(event) => setAssetMemo(event.target.value)} />
            </div>
          </div>
        </form>
      </section>

      <section className={sectionClass}>
        <div className="mb-3 flex items-center gap-1.5">
          <h2 className="text-sm font-bold text-foreground">등록한 생활비 자산</h2>
          <Badge variant="count" className="tabular-nums">
            {livingAssets.length}
          </Badge>
        </div>
        {livingAssets.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground break-keep">
            위에서 주 생활비 계좌나 현금을 1개 이상 추가해 주세요.
          </p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {livingAssets.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="truncate text-sm font-bold text-foreground">{item.name}</strong>
                    <Badge variant="wine">생활비</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <ProfileAvatar name={owners.find((member) => member.id === item.ownerMemberId)?.name ?? '?'} variant="member" className="size-4 cursor-default text-[9px]" />
                    <span>{owners.find((member) => member.id === item.ownerMemberId)?.name ?? '소유자 확인 필요'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.kind}</span>
                    {item.institution ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <InstitutionLogo name={item.institution} size="xs" showFallback={false} />
                          <span>{item.institution}</span>
                        </span>
                      </>
                    ) : null}
                  </div>
                  {item.memo ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.memo}</p> : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-bold text-foreground tabular-nums">{item.balance === null ? '잔액 미입력' : formatWon(item.balance)}</span>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`${item.name} 삭제`}
                    className="text-muted-foreground hover:bg-destructive-tint hover:text-destructive"
                    onClick={() => setLivingAssets((prev) => prev.filter((entry) => entry.id !== item.id))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground break-keep">
          보유 자산(예적금·투자·대출)·카드, 고정 수입·지출, 분류 예산은 가계부를 시작한 뒤 결산 상단의 <strong>시작 가이드</strong>에서 이어서 설정할 수 있어요.
        </p>
      </section>
    </div>
  );
};
