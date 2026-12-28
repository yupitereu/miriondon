'use client';

import { dialog, MemberTaxSettingsPanel, type MemberTaxStatusValue } from '@repo/ui-composition';
import { Badge, Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@repo/ui-core';
import { ArrowLeft } from 'lucide-react';
import { useId, useState } from 'react';

import type { BusinessVatType, LedgerTaxStatus, MemberBusinessRecord, MemberTaxProfile } from '@/entities/ledger';
import { showValidationAlert } from '@/shared/lib';
import { useUnsavedChanges } from '@/shared/ui';

const BUSINESS_VAT_TYPES: readonly BusinessVatType[] = ['간이과세자', '일반과세자', '면세사업자'];
const TAX_STATUS_TO_VALUE: Record<LedgerTaxStatus, MemberTaxStatusValue> = {
  '해당 없음': 'none',
  근로자: 'worker',
  '근로자의 부양가족': 'dependent'
};
const TAX_VALUE_TO_STATUS: Record<MemberTaxStatusValue, LedgerTaxStatus> = {
  none: '해당 없음',
  worker: '근로자',
  dependent: '근로자의 부양가족'
};

export const getMemberTaxSummaryBadges = (profile: MemberTaxProfile | undefined): string[] => {
  if (!profile) return ['미설정'];
  const badges: string[] = [];
  if (profile.taxStatus) badges.push(profile.taxStatus);
  if (profile.isFreelancer) badges.push('프리랜서');
  const activeBusinesses = profile.businesses.filter((item) => item.active);
  if (activeBusinesses.length > 0) {
    badges.push(`사업자 ${activeBusinesses.length}개`);
  }
  return badges.length > 0 ? badges : ['미설정'];
};

export const MemberTaxBadges = ({ profile, enabled, emptyLabel = '미설정' }: { profile: MemberTaxProfile | undefined; enabled: boolean; emptyLabel?: string }) => {
  if (!enabled) return null;
  const labels = profile ? getMemberTaxSummaryBadges(profile) : [emptyLabel];
  return (
    <>
      {labels.map((label) => {
        if (label === '미설정' || label === emptyLabel) {
          return (
            <Badge key={label} variant="neutral" className="border border-dashed border-border-strong bg-transparent text-muted-foreground">
              {label}
            </Badge>
          );
        }
        const variant = label === '근로자' ? 'positive' : label === '근로자의 부양가족' ? 'income' : label.startsWith('사업자') ? 'warning' : 'neutral';
        return (
          <Badge key={label} variant={variant}>
            {label}
          </Badge>
        );
      })}
    </>
  );
};

export const useMemberBusinessSubView = ({
  taxProfile,
  onSaveBusiness,
  onDeleteBusiness,
  variant = 'member'
}: {
  taxProfile: MemberTaxProfile;
  onSaveBusiness: (business: MemberBusinessRecord) => void;
  onDeleteBusiness: (businessId: string) => void;
  variant?: 'member' | 'profile';
}) => {
  const [editing, setEditing] = useState<{ id: string | null; name: string; businessNumber: string; vatType: BusinessVatType | ''; active: boolean } | null>(null);
  const [nameInvalid, setNameInvalid] = useState(false);
  const [numberInvalid, setNumberInvalid] = useState(false);
  const [vatTypeInvalid, setVatTypeInvalid] = useState(false);
  const nameId = useId();
  const numberId = useId();
  const vatTypeId = useId();

  const openAdd = () => {
    setNameInvalid(false);
    setNumberInvalid(false);
    setVatTypeInvalid(false);
    setEditing({ id: null, name: '', businessNumber: '', vatType: '', active: true });
  };

  const openEdit = (business: MemberBusinessRecord) => {
    setNameInvalid(false);
    setNumberInvalid(false);
    setVatTypeInvalid(false);
    setEditing({ id: business.id, name: business.name, businessNumber: business.businessNumber ?? '', vatType: business.vatType ?? '', active: business.active });
  };

  const reset = () => {
    setNameInvalid(false);
    setNumberInvalid(false);
    setVatTypeInvalid(false);
    setEditing(null);
  };

  const originalBusiness = editing?.id ? taxProfile.businesses.find((item) => item.id === editing.id) : undefined;
  const hasChanges = Boolean(
    editing &&
    (!editing.id ||
      !originalBusiness ||
      editing.name.trim() !== originalBusiness.name ||
      editing.businessNumber.replace(/\D/g, '') !== (originalBusiness.businessNumber?.replace(/\D/g, '') ?? '') ||
      editing.vatType !== (originalBusiness.vatType ?? '') ||
      editing.active !== originalBusiness.active)
  );
  useUnsavedChanges(Boolean(editing && (editing.id ? hasChanges : editing.name.trim() || editing.businessNumber.trim() || editing.vatType || editing.active !== true)));

  const handleSave = () => {
    if (!editing) return;
    if (editing.id && !hasChanges) {
      reset();
      return;
    }
    const trimmed = editing.name.trim();
    const number = editing.businessNumber.replace(/\D/g, '');
    if (variant === 'profile') {
      const nameError = !trimmed
        ? '사업자명을 입력해 주세요.'
        : taxProfile.businesses.some((item) => item.id !== editing.id && item.name.toLowerCase() === trimmed.toLowerCase())
          ? '같은 이름의 사업자가 있어요.'
          : '';
      const numberError =
        number.length !== 10
          ? '사업자 번호 10자리를 입력해 주세요.'
          : taxProfile.businesses.some((item) => item.id !== editing.id && item.businessNumber?.replace(/\D/g, '') === number)
            ? '같은 사업자 번호가 있어요.'
            : '';
      if (nameError || numberError) {
        setNameInvalid(Boolean(nameError));
        setNumberInvalid(Boolean(numberError));
        void showValidationAlert([nameError, numberError].filter(Boolean));
        return;
      }
    }
    if (variant === 'member' && number && number.length !== 10) {
      setNumberInvalid(true);
      void showValidationAlert(['사업자 번호 10자리를 입력해 주세요.']);
      return;
    }
    if (!trimmed) {
      setNameInvalid(true);
      void showValidationAlert(['사업자 상호를 입력해 주세요.']);
      return;
    }
    const vatType = editing.vatType;
    if (!vatType) {
      setVatTypeInvalid(true);
      void showValidationAlert(['부가가치세 유형을 선택해 주세요.']);
      return;
    }
    const nextBusiness: MemberBusinessRecord = {
      id: editing.id ?? crypto.randomUUID(),
      name: trimmed,
      businessNumber: editing.businessNumber.trim() || undefined,
      vatType,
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
      <span>{variant === 'profile' ? (editing.id ? '개인사업자 수정' : '개인사업자 등록') : editing.id ? '사업자 수정' : '사업자 추가'}</span>
    </span>
  ) : null;

  const bodyContent = editing ? (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={nameId} className="text-xs font-semibold text-foreground">
          {variant === 'profile' ? '사업자명' : '상호명'}
        </label>
        <Input
          id={nameId}
          maxLength={50}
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
          {variant === 'profile' ? (
            '사업자 번호'
          ) : (
            <>
              사업자등록번호 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
            </>
          )}
        </label>
        <Input
          id={numberId}
          inputMode="numeric"
          maxLength={12}
          placeholder={variant === 'profile' ? '000-00-00000' : '예: 123-45-67890'}
          value={editing.businessNumber}
          invalid={numberInvalid}
          onChange={(event) => {
            const raw = event.target.value;
            const digits = raw.replace(/\D/g, '').slice(0, 10);
            const formatted = digits.length <= 3 ? digits : digits.length <= 5 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
            setNumberInvalid(false);
            setEditing({ ...editing, businessNumber: formatted });
          }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={vatTypeId} className="text-xs font-semibold text-foreground">
          부가가치세 유형
        </label>
        <Select
          value={editing.vatType}
          onValueChange={(value) => {
            setVatTypeInvalid(false);
            setEditing({ ...editing, vatType: BUSINESS_VAT_TYPES.find((type) => type === value) ?? '' });
          }}
        >
          <SelectTrigger id={vatTypeId} invalid={vatTypeInvalid}>
            <SelectValue placeholder="유형 선택" />
          </SelectTrigger>
          <SelectContent>
            {BUSINESS_VAT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {type}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {editing.id ? <Switch checked={editing.active} onCheckedChange={(active) => setEditing({ ...editing, active })} label={editing.active ? '사용 중' : '사용 중지'} /> : null}
    </div>
  ) : null;

  const footerContent = editing ? (
    <>
      {editing.id ? (
        <Button
          type="button"
          variant="ghost"
          className="mr-auto text-destructive"
          onClick={async () => {
            if (!editing.id) return;
            if (
              variant === 'profile' &&
              !(await dialog.confirm({ title: '사업자 정보를 삭제할까요?', description: `${editing.name} 정보를 삭제해요.`, confirmText: '삭제', cancelText: '취소', variant: 'destructive' }))
            )
              return;
            onDeleteBusiness(editing.id);
            reset();
          }}
        >
          삭제
        </Button>
      ) : null}
      <Button type="button" variant="outline" onClick={reset}>
        취소
      </Button>
      <Button type="button" variant="primary" disabled={Boolean(editing.id) && !hasChanges} onClick={handleSave}>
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
  onIsFreelancerChange,
  onAddBusiness,
  onEditBusiness
}: {
  taxProfile: MemberTaxProfile;
  onTaxStatusChange: (status: LedgerTaxStatus) => void;
  onIsFreelancerChange?: (isFreelancer: boolean) => void;
  onAddBusiness: () => void;
  onEditBusiness: (business: MemberBusinessRecord) => void;
}) => {
  return (
    <MemberTaxSettingsPanel
      taxStatus={taxProfile.taxStatus ? TAX_STATUS_TO_VALUE[taxProfile.taxStatus] : undefined}
      isFreelancer={taxProfile.isFreelancer}
      businesses={taxProfile.businesses}
      onTaxStatusChange={(status) => onTaxStatusChange(TAX_VALUE_TO_STATUS[status])}
      onIsFreelancerChange={onIsFreelancerChange}
      onAddBusiness={onAddBusiness}
      onEditBusiness={onEditBusiness}
    />
  );
};
