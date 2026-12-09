import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import type { ComponentProps, ReactNode } from 'react';

export const SettingsEditDialog = ({
  title,
  description,
  saving,
  size,
  secondaryAction,
  children,
  onClose,
  onSave
}: {
  title: string;
  description?: string;
  saving: boolean;
  size?: ComponentProps<typeof ResponsiveOverlayContent>['size'];
  secondaryAction?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  onSave: () => void;
}) => (
  <ResponsiveOverlay
    open
    onOpenChange={(open) => {
      if (!open && !saving) onClose();
    }}
  >
    <ResponsiveOverlayContent size={size} {...(description ? {} : { 'aria-describedby': undefined })}>
      <form
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) onSave();
        }}
      >
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
          {description ? <ResponsiveOverlayDescription>{description}</ResponsiveOverlayDescription> : null}
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
          {children}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          {secondaryAction ? <div className="mr-auto">{secondaryAction}</div> : null}
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? '저장 중…' : '저장'}
          </Button>
        </ResponsiveOverlayFooter>
      </form>
    </ResponsiveOverlayContent>
  </ResponsiveOverlay>
);

export const SettingsTextField = ({ label, ...input }: ComponentProps<typeof Input> & { label: string }) => (
  <label className="flex flex-col gap-1.5 text-sm font-semibold">
    {label}
    <Input {...input} />
  </label>
);

export const SettingsSelectField = ({
  label,
  value,
  options,
  placeholder,
  invalid,
  disabled,
  onChange
}: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string; description?: string }>;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) => (
  <div className="flex flex-col gap-1.5 text-sm font-semibold">
    <span>{label}</span>
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={label} invalid={invalid}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span>{option.label}</span>
            {option.description ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{option.description}</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </div>
);
