'use client';

import { dialog, MemberTaxSettingsPanel } from '@repo/ui-composition';
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@repo/ui-core';
import { ArrowLeft } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import {
  formatBusinessNumber,
  updateMemberTaxStatus,
  updatePersonalBusinesses,
  useMemberTaxStatus,
  usePersonalBusinesses,
  type BusinessVatType,
  type PersonalBusiness
} from '@/shared/design-personal-businesses';
import { showValidationAlert } from '@/shared/design-validation';

const BUSINESS_VAT_TYPES: readonly BusinessVatType[] = ['간이과세자', '일반과세자', '면세사업자'];

export interface MemberBusinessSubView {
  editing: boolean;
  openAdd: () => void;
  openEdit: (business: PersonalBusiness) => void;
  reset: () => void;
  titleContent: ReactNode;
  bodyContent: ReactNode;
  footerContent: ReactNode;
}

export const useMemberBusinessSubView = (owner: string | null): MemberBusinessSubView => {
  const targetOwner = owner ?? '';
  const taxStatus = useMemberTaxStatus(targetOwner);
  const businesses = usePersonalBusinesses().filter((item) => item.owner === targetOwner);
  const [editor, setEditor] = useState<{ id?: string; name: string; businessNumber: string; vatType: BusinessVatType | ''; active: boolean } | null>(null);
  const [prevOwner, setPrevOwner] = useState(owner);
  const [invalidName, setInvalidName] = useState(false);
  const [invalidNumber, setInvalidNumber] = useState(false);
  const [invalidVatType, setInvalidVatType] = useState(false);
  const formId = useId();
  const nameId = useId();
  const businessNumberId = useId();
  const vatTypeId = useId();

  if (prevOwner !== owner) {
    setPrevOwner(owner);
    setEditor(null);
    setInvalidName(false);
    setInvalidNumber(false);
    setInvalidVatType(false);
  }

  const openEditor = (next: typeof editor) => {
    setInvalidName(false);
    setInvalidNumber(false);
    setInvalidVatType(false);
    setEditor(next);
  };
  const reset = () => openEditor(null);
  const openAdd = () => openEditor({ name: '', businessNumber: '', vatType: '', active: true });
  const openEdit = (business: PersonalBusiness) =>
    openEditor({ id: business.id, name: business.name, businessNumber: business.businessNumber ?? '', vatType: business.vatType ?? '', active: business.active });

  const save = () => {
    if (!editor || !owner) return;
    const name = editor.name.trim();
    const digits = editor.businessNumber.replace(/\D/g, '');
    const businessNumber = formatBusinessNumber(digits);
    const nameError = !name ? '사업자명을 입력해 주세요.' : businesses.some((item) => item.id !== editor.id && item.name.toLowerCase() === name.toLowerCase()) ? '같은 이름의 사업자가 있어요.' : '';
    const numberError =
      digits.length !== 10 ? '사업자 번호 10자리를 입력해 주세요.' : businesses.some((item) => item.id !== editor.id && item.businessNumber === businessNumber) ? '같은 사업자 번호가 있어요.' : '';
    const vatType = editor.vatType;
    const vatTypeError = !vatType ? '부가가치세 유형을 선택해 주세요.' : '';
    if (nameError || numberError || !vatType) {
      setInvalidName(Boolean(nameError));
      setInvalidNumber(Boolean(numberError));
      setInvalidVatType(!vatType);
      void showValidationAlert([nameError, numberError, vatType ? '' : vatTypeError].filter(Boolean));
      return;
    }
    updatePersonalBusinesses((items) =>
      editor.id
        ? items.map((item) => (item.id === editor.id && item.owner === owner ? { ...item, name, businessNumber, vatType, active: editor.active } : item))
        : [...items, { id: crypto.randomUUID(), owner, name, businessNumber, vatType, active: true }]
    );
    if ((!editor.id || editor.active) && taxStatus === 'dependent') updateMemberTaxStatus(owner, 'none');
    reset();
  };

  const removeBusiness = async (business: PersonalBusiness) => {
    if (!owner) return;
    const confirmed = await dialog.confirm({
      title: '사업자 정보를 삭제할까요?',
      description: `${business.name}${business.businessNumber ? ` (${business.businessNumber})` : ''} 정보를 영구 삭제해요.`,
      notice: '이미 연결된 수입 내역이 있으면 사업자 지정이 해제돼요.',
      confirmText: '삭제',
      cancelText: '취소',
      variant: 'destructive'
    });
    if (!confirmed) return;
    if (editor?.id === business.id) reset();
    updatePersonalBusinesses((items) => items.filter((item) => !(item.id === business.id && item.owner === owner)));
  };

  const editingBusiness = editor?.id ? businesses.find((item) => item.id === editor.id) : undefined;
  const titleContent = (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="돌아가기"
        className="-ml-1 inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        onClick={reset}
      >
        <ArrowLeft className="size-4" />
      </button>
      <span>{editingBusiness ? '개인사업자 수정' : '개인사업자 등록'}</span>
    </span>
  );
  const bodyContent = editor ? (
    <form
      id={formId}
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor={nameId} className="text-xs font-semibold">
          사업자명
        </label>
        <Input
          id={nameId}
          maxLength={100}
          invalid={invalidName}
          value={editor.name}
          onChange={(event) => {
            setInvalidName(false);
            setEditor({ ...editor, name: event.target.value });
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={businessNumberId} className="text-xs font-semibold">
          사업자 번호
        </label>
        <Input
          id={businessNumberId}
          inputMode="numeric"
          maxLength={12}
          placeholder="000-00-00000"
          value={editor.businessNumber}
          invalid={invalidNumber}
          className="tabular-nums"
          onChange={(event) => {
            setInvalidNumber(false);
            setEditor({ ...editor, businessNumber: formatBusinessNumber(event.target.value) });
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={vatTypeId} className="text-xs font-semibold">
          부가가치세 유형
        </label>
        <Select
          value={editor.vatType}
          onValueChange={(value) => {
            setInvalidVatType(false);
            setEditor({ ...editor, vatType: BUSINESS_VAT_TYPES.find((type) => type === value) ?? '' });
          }}
        >
          <SelectTrigger id={vatTypeId} invalid={invalidVatType}>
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
      {editingBusiness ? <Switch checked={editor.active} onCheckedChange={(active) => setEditor({ ...editor, active })} label={editor.active ? '사용 중' : '사용 중지'} /> : null}
    </form>
  ) : null;
  const footerContent = editor ? (
    <>
      {editingBusiness ? (
        <Button type="button" variant="ghost" className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={() => void removeBusiness(editingBusiness)}>
          삭제
        </Button>
      ) : null}
      <Button type="button" variant="outline" onClick={reset}>
        취소
      </Button>
      <Button type="submit" form={formId}>
        저장
      </Button>
    </>
  ) : null;

  return {
    editing: Boolean(editor),
    openAdd,
    openEdit,
    reset,
    titleContent,
    bodyContent,
    footerContent
  };
};

export const MemberTaxSettings = ({ owner, onAddBusiness, onEditBusiness }: { owner: string; onAddBusiness: () => void; onEditBusiness: (business: PersonalBusiness) => void }) => {
  const taxStatus = useMemberTaxStatus(owner);
  const businesses = usePersonalBusinesses().filter((item) => item.owner === owner);
  return (
    <MemberTaxSettingsPanel
      taxStatus={taxStatus}
      businesses={businesses}
      onTaxStatusChange={(status) => updateMemberTaxStatus(owner, status)}
      onAddBusiness={onAddBusiness}
      onEditBusiness={onEditBusiness}
    />
  );
};
