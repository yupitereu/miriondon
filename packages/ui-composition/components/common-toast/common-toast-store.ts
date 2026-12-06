import type { ToastActionElement } from '@repo/ui-core';
import type { ReactNode } from 'react';

export type ToastVariant = 'default' | 'destructive';

export type ToastOptions = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
  icon?: ReactNode;
  action?: ToastActionElement;
};

export type CommonToastItem = ToastOptions & {
  id: string;
  open: boolean;
};

const TOAST_LIMIT = 5;
const TOAST_REMOVE_DELAY_MS = 300;
const DEFAULT_DURATION_MS = 3500;

let sequence = 0;
let toasts: CommonToastItem[] = [];
const listeners = new Set<() => void>();
const removeTimers = new Map<string, ReturnType<typeof setTimeout>>();

const emit = () => {
  listeners.forEach((listener) => listener());
};

const scheduleRemove = (id: string) => {
  if (removeTimers.has(id)) return;
  const timer = setTimeout(() => {
    removeTimers.delete(id);
    toasts = toasts.filter((item) => item.id !== id);
    emit();
  }, TOAST_REMOVE_DELAY_MS);
  removeTimers.set(id, timer);
};

export const commonToastStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot() {
    return toasts;
  },
  show(options: ToastOptions): string {
    sequence += 1;
    const id = `toast-${sequence}`;
    const item: CommonToastItem = {
      id,
      open: true,
      variant: options.variant ?? 'default',
      duration: options.duration ?? DEFAULT_DURATION_MS,
      title: options.title,
      description: options.description,
      icon: options.icon,
      action: options.action
    };
    toasts = [item, ...toasts].slice(0, TOAST_LIMIT);
    emit();
    return id;
  },
  dismiss(id?: string) {
    toasts = toasts.map((item) => {
      if (id === undefined || item.id === id) {
        scheduleRemove(item.id);
        return { ...item, open: false };
      }
      return item;
    });
    emit();
  }
};

type ToastFunction = ((options: ToastOptions) => string) & {
  show: (options: ToastOptions) => string;
  destructive: (options: Omit<ToastOptions, 'variant'>) => string;
  dismiss: (id?: string) => void;
};

export const toast: ToastFunction = Object.assign((options: ToastOptions) => commonToastStore.show(options), {
  show: (options: ToastOptions) => commonToastStore.show(options),
  destructive: (options: Omit<ToastOptions, 'variant'>) => commonToastStore.show({ ...options, variant: 'destructive' }),
  dismiss: (id?: string) => commonToastStore.dismiss(id)
});
