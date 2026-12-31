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
import { Badge, Button, Checkbox, cn } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

import { PaymentMethodIcon } from '@/entities/ledger';
import { apiAssetUrl } from '@/shared/api';
import type { FundConfirmationsDto, ConfirmTransactionsRequest, FundConfirmationDto, LedgerMemberProfileDto } from '@/shared/types';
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
const toggle = (values: Set<string>, id: string) => {
  const next = new Set(values);
  if (!next.delete(id)) next.add(id);
  return next;
};

const SpenderChip = ({ profile }: { profile: LedgerMemberProfileDto }) => (
  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground" title={profile.name}>
    <ProfileAvatar
      name={profile.name}
      src={apiAssetUrl(profile.avatarSrc)}
      color={(profile.avatarColor as ProfileAvatarColor | undefined) ?? undefined}
      variant={profile.isNonMember ? 'non-member' : 'member'}
      className="size-4 text-[9px]"
    />
    <span className="hidden truncate sm:inline">{profile.name}</span>
  </span>
);

/** 월 구분 없이 미확인 거래를 선택하고 계좌별 순증감을 검토한다. */
export function TransactionConfirmationModal({ data: { items, accounts }, memberProfiles, selectAll, pending, onClose, onDismissForToday, onSave }: Props) {
  const [selected, setSelected] = useState(() => new Set(selectAll ? items.map((item) => item.token) : []));
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [reviewOpen, setReviewOpen] = useState(false);
  const accountsById = new Map(accounts.map((account) => [account.id, account]));
  const profilesById = new Map((memberProfiles ?? []).map((profile) => [profile.id, profile]));
  const sections = (
    [
      {
        kind: 'income',
        label: '입금',
        tone: 'text-income',
        dotClass: 'bg-income',
        sectionClass: 'border-income/25',
        accentClass: 'bg-income/75',
        headerClass: 'bg-income-tint/55 border-income/15',
        badgeVariant: 'income' as const
      },
      {
        kind: 'expense',
        label: '출금',
        tone: 'text-expense',
        dotClass: 'bg-expense',
        sectionClass: 'border-expense/25',
        accentClass: 'bg-expense/75',
        headerClass: 'bg-expense-tint/55 border-expense/15',
        badgeVariant: 'expense' as const
      }
    ] as const
  ).map((section) => {
    const rows = items.filter((item) => item.kind === section.kind);
    return { ...section, rows, chosen: rows.filter((item) => selected.has(item.token)) };
  });
  const activeSections = sections.filter((section) => section.rows.length > 0);
  const toggleSection = (rows: FundConfirmationDto[], checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const row of rows) {
        if (checked) next.add(row.token);
        else next.delete(row.token);
      }
      return next;
    });
  };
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
            {activeSections.length > 1 ? (
              <dl className="grid shrink-0 grid-cols-2 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
                {activeSections.map(({ kind, label, tone, dotClass, chosen }) => (
                  <div key={kind} className="min-w-0 px-2">
                    <dt className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', dotClass)} />
                      <span>
                        선택 {label} ({chosen.length}건)
                      </span>
                    </dt>
                    <dd className={cn('mt-0.5 truncate text-xs font-extrabold sm:text-sm', chosen.length > 0 ? tone : 'text-muted-foreground')}>{won(total(chosen))}</dd>
                  </div>
                ))}
              </dl>
            ) : activeSections.length === 1 ? (
              <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-muted/40 px-3.5 py-2.5 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
                  <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', activeSections[0]!.dotClass)} />
                  <span>
                    선택 {activeSections[0]!.label} ({activeSections[0]!.chosen.length}건)
                  </span>
                </span>
                <strong className={cn('text-sm font-extrabold', activeSections[0]!.chosen.length > 0 ? activeSections[0]!.tone : 'text-muted-foreground')}>
                  {won(total(activeSections[0]!.chosen))}
                </strong>
              </div>
            ) : null}

            {activeSections.map(({ kind, label, tone, sectionClass, accentClass, headerClass, badgeVariant, rows, chosen }) => {
              const sectionCheckedState = rows.length > 0 && chosen.length === rows.length ? true : chosen.length > 0 ? 'indeterminate' : false;
              return (
              <section key={kind} className={cn('relative shrink-0 overflow-hidden rounded-xl border bg-card', sectionClass)}>
                <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-0 h-0.5', accentClass)} />
                <div className={cn('flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs font-bold sm:px-3.5', headerClass)}>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Checkbox
                      aria-label={`${label} 전체 선택`}
                      checked={sectionCheckedState}
                      onCheckedChange={(value) => toggleSection(rows, value === true)}
                    />
                    <span className={cn(tone, 'font-bold')}>{label}</span>
                    <Badge size="sm" variant={badgeVariant} className="tabular-nums">
                      {chosen.length}/{rows.length}건
                    </Badge>
                  </div>
                  <span className={cn(tone, 'shrink-0 tabular-nums')}>{won(total(rows))}</span>
                </div>
                <div className="divide-y divide-border">
                  {Array.from(
                    rows.reduce((groups, row) => {
                      const labelKey = shortDate(row.date);
                      const list = groups.get(labelKey) ?? [];
                      list.push(row);
                      groups.set(labelKey, list);
                      return groups;
                    }, new Map<string, FundConfirmationDto[]>())
                  ).map(([dateLabel, dateRows]) => (
                    <div key={dateLabel}>
                      <div className="border-b border-border/50 bg-muted/45 px-3 py-1 text-xs font-semibold text-muted-foreground tabular-nums sm:px-3.5">{dateLabel}</div>
                      <div className="divide-y divide-border">
                        {dateRows.map((row) => {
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
                    const account = accountsById.get(row.accountId);

                    return (
                      <div key={row.token} className="bg-card">
                        <div className={cn('flex items-center gap-2 px-3 py-2.5 transition-colors sm:px-3.5', isOpen && 'bg-primary-tint/30 shadow-[inset_2px_0_0_hsl(var(--primary))]')}>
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
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-tight text-muted-foreground">
                              {rowProfile ? (
                                <>
                                  <SpenderChip profile={rowProfile} />
                                  <span aria-hidden="true" className="hidden sm:inline">
                                    ·
                                  </span>
                                </>
                              ) : account ? (
                                <PaymentMethodIcon kind={account.isCash || account.subtype === 'cash' ? 'cash' : 'account'} />
                              ) : null}
                              <span className="truncate">{account?.name ?? '잔액 반영 불가'}</span>
                            </div>
                            {isExpandable ? (
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                onClick={() => setExpanded(toggle(expanded, row.token))}
                                className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                              >
                                <span>{isOpen ? `상세 접기 (${details.length}건)` : `상세 보기 (${details.length}건)`}</span>
                                <ChevronDown aria-hidden="true" className={cn('size-3 shrink-0 transition-transform duration-200', isOpen && 'rotate-180')} />
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {isExpandable ? (
                          <div
                            aria-hidden={!isOpen}
                            className={cn(
                              'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                              isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                            )}
                          >
                            <div className="min-h-0 overflow-hidden" inert={!isOpen || undefined}>
                              <ul className="divide-y divide-border/70 border-t border-border/70 bg-muted/25" aria-label={`${row.title} 상세 내역`}>
                                {details.map((detail) => {
                                  const profile = detail.userMemberId ? profilesById.get(detail.userMemberId) : undefined;
                                  const detailTone = row.kind === 'income' ? 'scheduled' : detail.status === 'needs_preparation' ? 'action' : 'waiting';
                                  const detailLabel = row.kind === 'income' ? '입금 예정' : detail.status === 'needs_preparation' ? '납부 준비' : '납부 대기';
                                  return (
                                    <li key={detail.id} className="flex items-start justify-between gap-2 px-3 py-2 text-xs sm:px-3.5">
                                      <span className="mt-0.5 min-w-touch shrink-0 text-center text-[11px] font-medium text-muted-foreground tabular-nums">{shortDate(detail.date)}</span>
                                      <div className="min-w-0 flex-1 wrap-anywhere">
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                          <span className="font-medium text-foreground break-keep">{detail.title}</span>
                                          {detail.installmentNo != null ? <span className="text-[11px] text-muted-foreground tabular-nums">{detail.installmentNo}회차</span> : null}
                                        </div>
                                        {profile || detail.memo ? (
                                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                            {profile ? <SpenderChip profile={profile} /> : null}
                                            {profile && detail.memo ? (
                                              <span aria-hidden="true" className="hidden sm:inline">
                                                ·
                                              </span>
                                            ) : null}
                                            {detail.memo ? <span className="break-keep">{detail.memo}</span> : null}
                                          </div>
                                        ) : null}
                                      </div>
                                      <span className="mt-0.5 flex shrink-0 items-center gap-1.5">
                                        <span className="text-xs font-semibold tabular-nums text-foreground">{won(BigInt(detail.amount))}</span>
                                        <PaymentStatusChip tone={detailTone} label={detailLabel} className="size-4 [&_svg]:size-2.5" />
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          </div>
                        ) : null}
                      </div>
                        );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              );
            })}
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
          items={affected.map(({ id, name, balance, isCash, subtype }) => {
            const delta = Number(changes.get(id));
            const cash = Boolean(isCash || subtype === 'cash');
            return { id, title: name, amount: delta, amountTone: 'auto', signedAmount: true, defaultChecked: true, preview: { accountId: id, accountName: name, isCash: cash, before: Number(balance), delta } };
          })}
          saving={pending}
          confirmLabel={pending ? '처리 중…' : '완료 처리'}
          unselectedNotice="입출금 내역만 완료 처리하고 계좌 잔액은 변경하지 않아요."
          onConfirm={(ids) => onSave({ tokens: Array.from(selected), accounts: affected.filter((a) => ids.includes(a.id)).map(({ id, version }) => ({ id, version })) })}
          description="계좌 잔액에 반영하지 않아도 선택한 내역의 상태는 변경돼요."
          selectAllLabel="계좌 전체 선택"
          onClose={() => setReviewOpen(false)}
          summary={
            <dl className="grid shrink-0 grid-cols-2 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
              {sections.map(({ kind, label, tone, chosen }) => (
                <div key={kind} className="min-w-0 px-2">
                  <dt className="text-[11px] font-medium text-muted-foreground">
                    {label} {chosen.length}건
                  </dt>
                  <dd className={cn('mt-0.5 truncate text-xs font-extrabold sm:text-sm', chosen.length > 0 ? tone : 'text-muted-foreground')}>{won(total(chosen))}</dd>
                </div>
              ))}
            </dl>
          }
        />
      ) : null}
    </>
  );
}
