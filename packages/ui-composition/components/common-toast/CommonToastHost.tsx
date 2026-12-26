'use client';

import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from '@repo/ui-core';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import { commonToastStore, type CommonToastItem } from './common-toast-store';

const EMPTY_TOASTS: CommonToastItem[] = [];

export const CommonToastHost = () => {
  const toasts = useSyncExternalStore(commonToastStore.subscribe, commonToastStore.getSnapshot, () => EMPTY_TOASTS);

  return (
    <ToastProvider>
      {toasts.map(({ id, title, description, icon, action, ...props }) => (
        <Toast
          key={id}
          {...props}
          onOpenChange={(open) => {
            if (!open) commonToastStore.dismiss(id);
          }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span aria-hidden="true" className="shrink-0">
              {icon ?? (props.variant === 'destructive' ? <AlertCircle className="size-4 text-destructive-foreground" /> : <CheckCircle2 className="size-4 text-emerald-400" />)}
            </span>
            <div className="grid min-w-0 gap-0.5 wrap-anywhere">
              <ToastTitle>{title}</ToastTitle>
              {description ? <ToastDescription>{description}</ToastDescription> : null}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {action}
            <ToastClose />
          </div>
        </Toast>
      ))}
      <ToastViewport />
    </ToastProvider>
  );
};
