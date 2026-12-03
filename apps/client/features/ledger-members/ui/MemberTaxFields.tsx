'use client';

import { Badge, Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { ArrowLeft, Plus } from 'lucide-react';
import { useId, useState } from 'react';

import type { LedgerTaxStatus, MemberBusinessRecord, MemberTaxProfile } from '@/entities/ledger';
import { showValidationAlert } from '@/shared/lib';

const TAX_STATUS_OPTIONS: readonly LedgerTaxStatus[] = ['해당 없음', '근로자', '사업자', '기타'] as const;

export const getMemberTaxSummaryBadges = (profile: MemberTaxProfile | undefined): string[] => {
  if (!profile) return ['미설정'];
  const badges: string[] = [];
  if (profile.taxStatus) badges.push(profile.taxStatus);
  const activeBusinesses = profile.businesses.filter((item) => item.active);
  if (activeBusinesses.length > 0 && profile.taxStatus !== '사업자') {
    badges.push(`사업자 ${activeBusinesses.length}개`);
  }
  return badges.length > 0 ? badges : ['미설정'];
};

export const MemberTaxBadges = ({ profile, enabled }: { profile: MemberTaxProfile | undefined; enabled: boolean }) => {
  if (!enabled) return null;
  const labels = getMemberTaxSummaryBadges(profile);
  return (
    <>
      {labels.map((label) => (
        <Badge key={label} variant={label === '미설정' ? 'warning' : 'neutral'}>
          {label}
        </Badge>
      ))}
    </>
  );
};

export const useMemberBusinessSubView = ({
  taxProfile,
  onSaveBusiness,
  onDeleteBusiness
}: {
  taxProfile: MemberTaxProfile;
  onSaveBusiness: (business: MemberBusinessRecord) => void;
  onDeleteBusiness: (businessId: string) => void;
}) => {
  const [editing, setEditing] = useState<{ id: string | null; name: string; businessNumber: string; active: boolean } | null>(null);
  const [nameInvalid, setNameInvalid] = useState(false);
  const nameId = useId();
  const numberId = useId();

  const openAdd = () => {
    setNameInvalid(false);
    setEditing({ id: null, name: '', businessNumber: '', active: true });
  };

  const openEdit = (business: MemberBusinessRecord) => {
    setNameInvalid(false);
    setEditing({ id: business.id, name: business.name, businessNumber: business.businessNumber ?? '', active: business.active });
  };

  const reset = () => {
    setNameInvalid(false);
    setEditing(null);
  };

  const handleSave = () => {
    if (!editing) return;
    const trimmed = editing.name.trim();
    if (!trimmed) {
      setNameInvalid(true);
      void showValidationAlert(['사업자 상호를 입력해 주세요.']);
      return;
    }
    const nextBusiness: MemberBusinessRecord = {
      id: editing.id ?? `biz-${Date.now()}`,
      name: trimmed,
      businessNumber: editing.businessNumber.trim() || undefined,
      active: editing.active
    };
    onSaveBusiness(nextBusiness);
    reset();
  };

  const titleContent = editing ? (
    <span className="flex items-center gap-2">
      <button
        type="button"
        aria-label="이전으로"
        onClick={reset}
        className="-ml-1 inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
      </button>
      <span>{editing.id ? '사업자 수정' : '사업자 추가'}</span>
    </span>
  ) : null;

  const bodyContent = editing ? (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-xs font-semibold text-foreground">
          상호명
        </label>
        <Input
          id={nameId}
          maxLength={40}
          placeholder="예: 미리온 스튜디오"
          value={editing.name}
          invalid={nameInvalid}
          onChange={(event) => {
            setEditing({ ...editing, name: event.target.value });
            if (nameInvalid) setNameInvalid(false);
          }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={numberId} className="text-xs font-semibold text-foreground">
          사업자등록번호 (선택)
        </label>
        <Input id={numberId} maxLength={20} placeholder="예: 123-45-67890" value={editing.businessNumber} onChange={(event) => setEditing({ ...editing, businessNumber: event.target.value })} />
      </div>
    </div>
  ) : null;

  const footerContent = editing ? (
    <>
      {editing.id ? (
        <Button
          type="button"
          variant="ghost"
          className="mr-auto text-destructive"
          onClick={() => {
            onDeleteBusiness(editing.id!);
            reset();
          }}
        >
          삭제
        </Button>
      ) : null}
      <Button type="button" variant="outline" onClick={reset}>
        취소
      </Button>
      <Button type="button" variant="primary" onClick={handleSave}>
        저장
      </Button>
    </>
  ) : null;

  return {
    editing: Boolean(editing),
    openAdd,
    openEdit,
    reset,
    titleContent,
    bodyContent,
    footerContent,
    businesses: taxProfile.businesses
  };
};

export const MemberTaxFields = ({
  taxProfile,
  onTaxStatusChange,
  onAddBusiness,
  onEditBusiness
}: {
  taxProfile: MemberTaxProfile;
  onTaxStatusChange: (status: LedgerTaxStatus) => void;
  onAddBusiness: () => void;
  onEditBusiness: (business: MemberBusinessRecord) => void;
}) => {
  const selectId = useId();

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={selectId} className="text-sm font-semibold text-foreground">
          세무 구분
        </label>
        <Select value={taxProfile.taxStatus ?? ''} onValueChange={(next) => onTaxStatusChange(next as LedgerTaxStatus)}>
          <SelectTrigger id={selectId}>
            <SelectValue placeholder="세무 구분 선택" />
          </SelectTrigger>
          <SelectContent>
            {TAX_STATUS_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted-foreground">사업자 정보 ({taxProfile.businesses.length})</span>
          <Button type="button" size="sm" variant="outline" onClick={onAddBusiness}>
            <Plus className="size-3.5" /> 추가
          </Button>
        </div>
        {taxProfile.businesses.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-3 text-center text-xs text-muted-foreground break-keep">
            개인사업자·프리랜서 경비를 기록할 때 사업자를 추가할 수 있어요.
          </p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {taxProfile.businesses.map((business) => (
              <button
                key={business.id}
                type="button"
                onClick={() => onEditBusiness(business)}
                className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/35"
              >
                <span className="min-w-0">
                  <strong className="block truncate font-semibold text-foreground">{business.name}</strong>
                  {business.businessNumber ? <span className="block text-[11px] text-muted-foreground tabular-nums">{business.businessNumber}</span> : null}
                </span>
                <Badge variant={business.active ? 'income' : 'neutral'}>{business.active ? '사용 중' : '중지'}</Badge>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
