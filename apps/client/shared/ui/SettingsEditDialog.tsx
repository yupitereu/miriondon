import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import type { ComponentProps, ReactNode } from 'react';

import { useDeferredOverlayClose } from './useDeferredOverlayClose';

export const SettingsEditDialog = ({
  title,
  description,
  saving,
  saveDisabled = false,
  size,
  secondaryAction,
  children,
  onClose,
  onSave
}: {
  title: string;
  description?: string;
  saving: boolean;
  saveDisabled?: boolean;
  size?: ComponentProps<typeof ResponsiveOverlayContent>['size'];
  secondaryAction?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  onSave: () => void;
}) => {
  const { open, requestClose } = useDeferredOverlayClose(onClose);

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) requestClose();
      }}
    >
      <ResponsiveOverlayContent size={size} preventOutsideDismiss {...(description ? {} : { 'aria-describedby': undefined })}>
        <form
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving && !saveDisabled) onSave();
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
            <Button type="button" variant="outline" disabled={saving} onClick={requestClose}>
              취소
            </Button>
            <Button type="submit" disabled={saving || saveDisabled}>
              {saving ? '저장 중…' : '저장'}
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

export const SettingsTextField = ({ label, id, ...input }: ComponentProps<typeof Input> & { label: string }) => (
  <FormField label={label} id={id}>
    {(fieldId) => <Input {...input} id={fieldId} />}
  </FormField>
);

export const SettingsSelectField = ({
  label,
  help,
  value,
  options,
  placeholder,
  invalid,
  disabled,
  renderOption,
  onChange
}: {
  label: string;
  help?: ReactNode;
  value: string;
  options: ReadonlyArray<{ value: string; label: string; description?: string }>;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  renderOption?: (option: { value: string; label: string; description?: string }) => ReactNode;
  onChange?: (value: string) => void;
}) => (
  <FormField label={label} help={help}>
    {(id) => (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label={label} invalid={invalid}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {renderOption ? renderOption(option) : <span>{option.label}</span>}
            {option.description ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{option.description}</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
    )}
  </FormField>
);
