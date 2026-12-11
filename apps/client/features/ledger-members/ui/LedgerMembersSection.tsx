'use client';

import { Badge, Button, Popover, PopoverContent, PopoverTrigger, cn, useIsMobileView } from '@repo/ui-core';
import { ChevronRight, CircleHelp, Plus } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';

import { MemberTaxBadges } from './MemberTaxFields';

import { MemberAvatar, type LedgerMember, type LedgerOutsider, type MemberTaxProfile } from '@/entities/ledger';

type LedgerMembersSectionProps = {
  members: readonly LedgerMember[];
  outsiders: readonly LedgerOutsider[];
  taxEnabled: boolean;
  taxProfilesByKey: Record<string, MemberTaxProfile>;
  currentUserId?: string;
  canManageSettings?: boolean;
  onOpenInvite?: () => void;
  onOpenAddOutsider: () => void;
  onManageMember: (member: LedgerMember) => void;
  onManageOutsider: (person: LedgerOutsider) => void;
  sectionRef?: RefObject<HTMLElement | null>;
  showHeading?: boolean;
  emptyOutsiderText?: string;
  pendingLabel?: string;
};

const ROLE_BADGE_VARIANT = {
  소유자: 'wine',
  관리자: 'income',
  구성원: 'neutral'
} as const;

export const LedgerMembersSection = ({
  members,
  outsiders,
  taxEnabled,
  taxProfilesByKey,
  currentUserId = 'me',
  canManageSettings = true,
  onOpenInvite,
  onOpenAddOutsider,
  onManageMember,
  onManageOutsider,
  sectionRef,
  showHeading = true,
  emptyOutsiderText = '등록된 미참여 구성원이 없어요.',
  pendingLabel = '초대중'
}: LedgerMembersSectionProps) => {
  const isMobile = useIsMobileView();
  const participants = members.filter((member) => !member.pending);
  const pending = members.filter((member) => member.pending);
  const orderedMembers = participants;

  const renderManageRow = ({
    rowKey,
    label,
    canManage = true,
    onManage,
    className,
    children
  }: {
    rowKey: string;
    label: string;
    canManage?: boolean;
    onManage: () => void;
    className: string;
    children: (action: ReactNode) => ReactNode;
  }) => {
    const action = canManage ? (
      isMobile ? (
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={onManage}>
          관리
        </Button>
      )
    ) : null;

    if (isMobile && canManage) {
      return (
        <button
          key={rowKey}
          type="button"
          aria-label={`${label} 관리`}
          onClick={onManage}
          className={cn(
            className,
            'w-full cursor-pointer text-left transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30 active:bg-muted/50'
          )}
        >
          {children(action)}
        </button>
      );
    }

    return (
      <div key={rowKey} className={className}>
        {children(action)}
      </div>
    );
  };

  return (
    <section ref={sectionRef} className="rounded-xl border border-border bg-card p-4 sm:p-5">
      {showHeading ? <h2 className="mb-3 text-base font-bold">구성원</h2> : null}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <h3 className="text-sm font-semibold whitespace-nowrap">
              참여 구성원 <span className="text-primary tabular-nums">{orderedMembers.length}</span>
            </h3>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="참여 구성원 안내"
                  className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
                가계부에 직접 로그인해 함께 기록·조회하는 구성원이에요.
              </PopoverContent>
            </Popover>
          </div>
          {canManageSettings && onOpenInvite ? (
            <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onOpenInvite}>
              <Plus /> 초대
            </Button>
          ) : null}
        </div>

        <div className="overflow-hidden rounded-lg border border-border">
          <div
            className={cn(
              'hidden items-center gap-3 border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold text-muted-foreground md:grid',
              taxEnabled ? 'md:grid-cols-[minmax(0,1fr)_5rem_10.5rem_4.25rem]' : 'md:grid-cols-[minmax(0,1fr)_5rem_4.25rem]'
            )}
          >
            <span>구성원</span>
            <span className="text-center">권한</span>
            {taxEnabled ? <span className="text-center">세무 설정</span> : null}
            <span className="sr-only">관리</span>
          </div>
          <div className="divide-y divide-border">
            {orderedMembers.map((member) =>
              renderManageRow({
                rowKey: member.id,
                label: member.name,
                canManage: member.pending ? canManageSettings : member.id === currentUserId || (canManageSettings && member.role !== '소유자'),
                onManage: () => onManageMember(member),
                className: cn(
                  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 px-3 py-3',
                  taxEnabled ? 'md:grid-cols-[minmax(0,1fr)_5rem_10.5rem_4.25rem] md:gap-x-3' : 'md:grid-cols-[minmax(0,1fr)_5rem_4.25rem] md:gap-x-3'
                ),
                children: (action) => (
                  <>
                    <span className="flex min-w-0 items-center gap-3">
                      <MemberAvatar name={member.name} src={member.avatarSrc} color={member.avatarColor} size="md" mode="icon" className="!size-9 !text-sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <strong className="truncate text-sm">
                            {member.name}
                            {!member.pending && member.id === currentUserId ? <span className="ml-1 font-normal text-muted-foreground">(나)</span> : null}
                          </strong>
                          {member.pending ? <Badge variant="warning">{member.invitationExpired ? '초대 만료' : pendingLabel}</Badge> : null}
                          {member.linkedPersonName ? <Badge variant="wine">{member.linkedPersonName} 연결 예정</Badge> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{member.pending && member.invitationExpired ? '이메일 확인 필요' : member.email}</span>
                      </span>
                    </span>
                    <span className="col-span-full grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 border-t border-border/60 pt-2.5 md:contents">
                      <span className="text-[11px] font-medium whitespace-nowrap text-muted-foreground md:hidden">권한</span>
                      <span className="flex items-center md:justify-center">
                        <Badge variant={ROLE_BADGE_VARIANT[member.role] ?? 'neutral'}>{member.role}</Badge>
                      </span>
                      {taxEnabled ? (
                        <>
                          <span className="text-[11px] font-medium whitespace-nowrap text-muted-foreground md:hidden">세무</span>
                          <span className="flex flex-wrap items-center gap-1.5 md:justify-center">
                            <MemberTaxBadges profile={taxProfilesByKey[member.id]} enabled={taxEnabled} emptyLabel="본인 관리" />
                          </span>
                        </>
                      ) : null}
                    </span>
                    <span className="col-start-2 row-start-1 justify-self-end md:col-start-auto md:row-start-auto">{action}</span>
                  </>
                )
              })
            )}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <h3 className="text-sm font-semibold whitespace-nowrap">
              미참여 구성원 <span className="text-muted-foreground tabular-nums">{outsiders.length + pending.length}</span>
            </h3>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="미참여 구성원 안내"
                  className="-my-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
                가계부에 로그인하지 않는 가족·지인이에요. 지출의 실사용자나 받을 돈 상대로 기록할 수 있고, 나중에 초대해 참여 구성원으로 연결할 수도 있어요.
              </PopoverContent>
            </Popover>
          </div>
          {canManageSettings ? (
            <Button type="button" variant="outline" size="sm" onClick={onOpenAddOutsider}>
              <Plus /> 추가
            </Button>
          ) : null}
        </div>

        {outsiders.length + pending.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground break-keep">{emptyOutsiderText}</p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border">
            <div
              className={cn(
                'hidden items-center gap-3 border-b border-border bg-muted/40 px-3 py-2 text-xs font-semibold text-muted-foreground md:grid',
                taxEnabled ? 'md:grid-cols-[minmax(0,1fr)_10.5rem_4.25rem]' : 'md:grid-cols-[minmax(0,1fr)_4.25rem]'
              )}
            >
              <span>구성원</span>
              {taxEnabled ? <span className="text-center">세무 설정</span> : null}
              <span className="sr-only">관리</span>
            </div>
            <div className="divide-y divide-border">
              {[
                ...outsiders.map((person) => ({ person, member: undefined as LedgerMember | undefined })),
                ...pending.map((member) => ({
                  person: { id: member.linkedPersonId ?? member.id, name: member.linkedPersonName ?? member.name, avatarColor: member.avatarColor },
                  member
                }))
              ].map(({ person, member }) => {
                return renderManageRow({
                  rowKey: member?.id ?? person.id,
                  label: person.name,
                  canManage: canManageSettings,
                  onManage: () => (member ? onManageMember(member) : onManageOutsider(person)),
                  className: cn(
                    'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 px-3 py-3',
                    taxEnabled ? 'md:grid-cols-[minmax(0,1fr)_10.5rem_4.25rem] md:gap-x-3' : 'md:grid-cols-[minmax(0,1fr)_4.25rem] md:gap-x-3'
                  ),
                  children: (action) => (
                    <>
                      <span className="flex min-w-0 items-center gap-3">
                        <MemberAvatar name={person.name} color={person.avatarColor} isNonMember size="md" mode="icon" className="!size-9 !text-sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{person.name}</span>
                          {member ? (
                            <span className="block truncate text-xs text-primary">
                              <Badge variant="warning">{member.invitationExpired ? '초대 만료' : pendingLabel}</Badge> {member.invitationExpired ? '이메일 확인 필요' : member.email}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      {taxEnabled ? (
                        <span className="col-span-full grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-3 border-t border-border/60 pt-2.5 md:contents">
                          <span className="text-[11px] font-medium whitespace-nowrap text-muted-foreground md:hidden">세무</span>
                          <span className="flex flex-wrap items-center gap-1.5 md:justify-center">
                            <MemberTaxBadges profile={member ? taxProfilesByKey[member.id] : taxProfilesByKey[`outsider:${person.id}`]} enabled={taxEnabled} />
                          </span>
                        </span>
                      ) : null}
                      <span className="col-start-2 row-start-1 justify-self-end md:col-start-auto md:row-start-auto">{action}</span>
                    </>
                  )
                });
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
