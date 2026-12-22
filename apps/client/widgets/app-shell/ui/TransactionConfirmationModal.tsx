import {
  PaymentStatusChip,
  ProfileAvatar,
  ResponsiveOverlay,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  ResponsiveOverlayContent,
  ResponsiveOverlayBody,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  type ProfileAvatarColor
} from '@repo/ui-composition';
import { Button, Checkbox, cn } from '@repo/ui-core';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

import { apiAssetUrl } from '@/shared/api';
import type { FundConfirmationsDto, ConfirmTransactionsRequest, FundConfirmationDetailDto, FundConfirmationDto, LedgerMemberProfileDto } from '@/shared/types';
import { BalanceReflectionDialog } from '@/shared/ui';

type Props = {
  selectAll: boolean;
  data: FundConfirmationsDto;
  memberProfiles?: LedgerMemberProfileDto[];
  pending: boolean;
  onClose: () => void;
  onDismissForToday?: () => void;
  onSave: (request: ConfirmTransactionsRequest) => void;
};
const won = (amount: bigint) => amount.toLocaleString('ko-KR').replace('-', '−') + '원';
const total = (items: FundConfirmationDto[]) => items.reduce((sum, item) => sum + BigInt(item.amount), BigInt(0));
const shortDate = (date: string) => date.slice(5).replace('-', '.');
const detailPreview = (details: FundConfirmationDetailDto[]) => {
  const first = details[0]!;
  if (details.length === 1) return `${shortDate(first.date)} · ${first.title}`;
  return `${first.title} 외 ${details.length - 1}건`;
};
const toggle = (values: Set<string>, id: string) => {
  const next = new Set(values);
  if (!next.delete(id)) next.add(id);
  return next;
};

const SpenderChip = ({ profile }: { profile: LedgerMemberProfileDto }) => (
  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
    <ProfileAvatar
      name={profile.name}
      src={apiAssetUrl(profile.avatarSrc)}
      color={(profile.avatarColor as ProfileAvatarColor | undefined) ?? undefined}
      variant={profile.isNonMember ? 'non-member' : 'member'}
      className="size-4 text-[9px]"
    />
    <span className="truncate">{profile.name}</span>
  </span>
);

/** 월 구분 없이 미확인 거래를 선택하고 계좌별 순증감을 검토한다. */
export function TransactionConfirmationModal({ data: { items, accounts }, memberProfiles, selectAll, pending, onClose, onDismissForToday, onSave }: Props) {
  const [selected, setSelected] = useState(() => new Set(selectAll ? items.map((item) => item.token) : []));
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [reviewOpen, setReviewOpen] = useState(false);
  const names = new Map(accounts.map((account) => [account.id, account.name]));
  const profilesById = new Map((memberProfiles ?? []).map((profile) => [profile.id, profile]));
  const sections = (
    [
      { kind: 'income', label: '입금', statusNotice: '선택 확인 시 입금 완료로 변경', tone: 'text-income' },
      { kind: 'expense', label: '지출', statusNotice: '선택 확인 시 납부 완료로 변경', tone: 'text-expense' }
    ] as const
  ).map((section) => {
    const rows = items.filter((item) => item.kind === section.kind);
    return { ...section, rows, chosen: rows.filter((item) => selected.has(item.token)) };
  });
  const changes = new Map<string, bigint>();
  for (const item of items) {
    if (!selected.has(item.token)) continue;
    const amount = BigInt(item.amount);
    changes.set(item.accountId, (changes.get(item.accountId) ?? BigInt(0)) + (item.kind === 'income' ? amount : -amount));
  }
  const affected = accounts.filter((account) => changes.has(account.id));
  return (
    <>
      <ResponsiveOverlay
        open
        onOpenChange={(open) => {
          if (!open && !pending && !reviewOpen) onClose();
        }}
      >
        <ResponsiveOverlayContent size="lg">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>확인할 거래</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>입출금 예정일이 지난 거래 중 완료 처리할 내역을 선택해 주세요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody className="flex flex-col gap-3">
            <div className="flex shrink-0 items-center justify-between gap-3">
              <Checkbox label="전체 선택" checked={selected.size === items.length} onCheckedChange={(value) => setSelected(new Set(value === true ? items.map((item) => item.token) : []))} />
              <span className="text-xs font-medium text-muted-foreground tabular-nums">{selected.size}건 선택</span>
            </div>
            {sections.map(({ kind, label, statusNotice, tone, rows }) =>
              rows.length ? (
                <section key={kind} className="shrink-0 overflow-hidden rounded-xl border border-border bg-card">
                  <div className="flex items-center justify-between gap-2 bg-muted/40 px-3.5 py-2 text-xs font-bold">
                    <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span className={cn(tone, 'font-bold')}>
                        {label} <span className="font-medium text-muted-foreground tabular-nums">{rows.length}건</span>
                      </span>
                      <span className="text-[11px] font-normal text-muted-foreground">· {statusNotice}</span>
                    </span>
                    <span className={cn(tone, 'shrink-0 tabular-nums')}>{won(total(rows))}</span>
                  </div>
                  <div className="divide-y divide-border border-t border-border">
                    {rows.map((row) => {
                      const details = row.details ?? [];
                      const isExpandable = details.length > 1 || (details.length === 1 && details[0]!.title !== row.title);
                      const singleDetail = !isExpandable && details.length === 1 ? details[0]! : null;
                      const rowProfile = row.ownerMemberId
                        ? profilesById.get(row.ownerMemberId)
                        : singleDetail?.userMemberId
                          ? profilesById.get(singleDetail.userMemberId)
                          : undefined;
                      const singleMeta = singleDetail
                        ? [
                            singleDetail.date !== row.date ? `사용 ${shortDate(singleDetail.date)}` : null,
                            singleDetail.installmentNo != null ? `${singleDetail.installmentNo}회차` : null,
                            singleDetail.memo ?? null
                          ].filter(Boolean)
                        : [];
                      const isOpen = expanded.has(row.token);
                      const hasNeedsPrep = row.kind === 'expense' && row.preparationCount > 0;
                      const statusChipTone = row.kind === 'income' ? 'scheduled' : hasNeedsPrep ? 'action' : 'waiting';
                      const statusChipLabel =
                        row.kind === 'income'
                          ? '입금 예정'
                          : hasNeedsPrep
                            ? isExpandable && details.length > 1
                              ? `납부 준비 ${row.preparationCount}건`
                              : '납부 준비'
                            : '납부 대기';

                      return (
                        <div key={row.token} className="bg-card">
                          <div className={cn('flex items-center gap-2 px-3 py-2.5 transition-colors sm:px-3.5', isOpen && 'border-l-2 border-l-primary bg-primary-tint/35')}>
                            <Checkbox aria-label={row.title + ' 선택'} checked={selected.has(row.token)} onCheckedChange={() => setSelected(toggle(selected, row.token))} />
                            <div className="min-w-0 flex-1 py-0.5 wrap-anywhere">
                              <div className="flex min-w-0 items-center justify-between gap-2">
                                <span className="truncate text-sm font-bold text-foreground">{row.title}</span>
                                <span className="flex shrink-0 items-center gap-1.5">
                                  <strong className={cn(tone, 'text-sm font-extrabold tabular-nums')}>{won(BigInt(row.amount))}</strong>
                                  <PaymentStatusChip tone={statusChipTone} label={statusChipLabel} className="size-5 [&_svg]:size-3" />
                                </span>
                              </div>
                              {singleMeta.length > 0 ? <div className="mt-0.5 truncate text-xs leading-snug text-muted-foreground">{singleMeta.join(' · ')}</div> : null}
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium leading-tight text-muted-foreground">
                                <span className="tabular-nums">{shortDate(row.date)}</span>
                                {rowProfile ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <SpenderChip profile={rowProfile} />
                                  </>
                                ) : null}
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{names.get(row.accountId) ?? '잔액 반영 불가'}</span>
                              </div>
                              {isExpandable ? (
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  onClick={() => setExpanded(toggle(expanded, row.token))}
                                  className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                                >
                                  <span>{isOpen ? `상세 내역 접기 (${details.length}건)` : `${detailPreview(details)} · 상세 보기`}</span>
                                  {isOpen ? <ChevronUp aria-hidden="true" className="size-3 shrink-0" /> : <ChevronDown aria-hidden="true" className="size-3 shrink-0" />}
                                </button>
                              ) : null}
                            </div>
                          </div>
                          {isExpandable && isOpen ? (
                            <ul className="divide-y divide-border/70 border-t border-border/70 bg-card" aria-label={`${row.title} 상세 내역`}>
                              {details.map((detail) => {
                                const profile = detail.userMemberId ? profilesById.get(detail.userMemberId) : undefined;
                                const detailTone = row.kind === 'income' ? 'scheduled' : detail.status === 'needs_preparation' ? 'action' : 'waiting';
                                const detailLabel = row.kind === 'income' ? '입금 예정' : detail.status === 'needs_preparation' ? '납부 준비' : '납부 대기';
                                return (
                                  <li key={detail.id} className="flex items-center justify-between gap-2 py-2 pl-9 pr-3 text-xs sm:pl-10 sm:pr-3.5">
                                    <div className="min-w-0 flex-1 wrap-anywhere">
                                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                        <span className="font-medium text-foreground break-keep">{detail.title}</span>
                                        {detail.installmentNo != null ? <span className="text-[11px] text-muted-foreground tabular-nums">{detail.installmentNo}회차</span> : null}
                                      </div>
                                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                        <span className="tabular-nums">{shortDate(detail.date)}</span>
                                        {profile ? (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <SpenderChip profile={profile} />
                                          </>
                                        ) : null}
                                        {detail.memo ? (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="break-keep">{detail.memo}</span>
                                          </>
                                        ) : null}
                                      </div>
                                    </div>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                      <span className="text-xs font-semibold tabular-nums text-foreground">{won(BigInt(detail.amount))}</span>
                                      <PaymentStatusChip tone={detailTone} label={detailLabel} className="size-4 [&_svg]:size-2.5" />
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="w-full flex-row items-center justify-between gap-2">
            {onDismissForToday ? (
              <Button type="button" variant="ghost" size="sm" onClick={onDismissForToday} className="cursor-pointer px-2 text-muted-foreground hover:text-foreground">
                오늘 하루 보지 않기
              </Button>
            ) : null}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                닫기
              </Button>
              <Button type="button" disabled={!selected.size} onClick={() => setReviewOpen(true)}>
                확인
              </Button>
            </div>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {reviewOpen ? (
        <BalanceReflectionDialog
          items={affected.map(({ id, name, balance }) => {
            const delta = Number(changes.get(id));
            return { id, title: name, amount: delta, amountTone: 'auto', signedAmount: true, defaultChecked: true, preview: { accountId: id, accountName: name, before: Number(balance), delta } };
          })}
          saving={pending}
          confirmLabel={pending ? '처리 중…' : '완료 처리'}
          unselectedNotice="입출금 내역만 완료 처리하고 계좌 잔액은 변경하지 않아요."
          onConfirm={(ids) => onSave({ tokens: Array.from(selected), accounts: affected.filter((a) => ids.includes(a.id)).map(({ id, version }) => ({ id, version })) })}
          description="계좌 잔액에 반영하지 않아도 선택한 내역의 상태는 변경돼요."
          selectAllLabel="계좌 전체 선택"
          onClose={() => setReviewOpen(false)}
          summary={
            <div className="shrink-0 rounded-lg bg-muted/50 p-4">
              {sections.map(({ kind, label, tone, chosen }) => (
                <div key={kind} className="flex justify-between gap-4 py-1 text-sm">
                  <span>
                    {label} {chosen.length}건
                  </span>
                  <strong className={cn(tone, 'tabular-nums')}>{won(total(chosen))}</strong>
                </div>
              ))}
            </div>
          }
        />
      ) : null}
    </>
  );
}
