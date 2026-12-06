'use client';

import { useSyncExternalStore } from 'react';

import {
  INITIAL_FIXED_EXPENSES,
  INITIAL_FIXED_INCOMES,
  INITIAL_LEDGER_ASSETS,
  INITIAL_LEDGER_CARDS,
  INITIAL_LEDGER_CATEGORIES,
  type FixedExpenseRuleRecord,
  type FixedIncomeRuleRecord,
  type LedgerAssetRecord,
  type LedgerCardRecord,
  type LedgerCategoryRecord
} from '@/previews/settings/settings-model';

export type SettingsRole = '소유자' | '관리자' | '구성원';
export type SettingsMember = { id: string; name: string; email: string; role: SettingsRole; pending?: boolean; invitationExpired?: boolean; linkedOutsider?: string };

export type SettingsStoreState = {
  members: SettingsMember[];
  outsiders: string[];
  expiredInvitations: string[];
  assets: LedgerAssetRecord[];
  cards: LedgerCardRecord[];
  categories: LedgerCategoryRecord[];
  fixedIncomes: FixedIncomeRuleRecord[];
  fixedExpenses: FixedExpenseRuleRecord[];
};

const INITIAL_MEMBERS: SettingsMember[] = [
  { id: 'me', name: '영수', email: 'yeongsu@example.com', role: '소유자' },
  { id: 'two', name: '영숙', email: 'yeongsuk@example.com', role: '관리자' },
  { id: 'three', name: '정숙', email: 'jeongsuk@example.com', role: '구성원' }
];

const INITIAL_STATE: SettingsStoreState = {
  members: INITIAL_MEMBERS,
  outsiders: ['광수', '옥순', '순자'],
  expiredInvitations: ['순자'],
  assets: INITIAL_LEDGER_ASSETS,
  cards: INITIAL_LEDGER_CARDS,
  categories: INITIAL_LEDGER_CATEGORIES,
  fixedIncomes: INITIAL_FIXED_INCOMES,
  fixedExpenses: INITIAL_FIXED_EXPENSES
};

const EMPTY_STATE: SettingsStoreState = {
  ...INITIAL_STATE,
  members: INITIAL_MEMBERS.filter((member) => member.id === 'me'),
  outsiders: [],
  expiredInvitations: [],
  assets: [],
  cards: [],
  fixedIncomes: [],
  fixedExpenses: []
};
let stores: Record<string, SettingsStoreState> = { home: INITIAL_STATE };
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((listener) => listener());
};

export const updateSettingsStore = (ledgerId: string, updater: (prev: SettingsStoreState) => SettingsStoreState) => {
  stores = { ...stores, [ledgerId]: updater(stores[ledgerId] ?? EMPTY_STATE) };
  emit();
};

export const useSettingsStore = (ledgerId: string): SettingsStoreState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => stores[ledgerId] ?? EMPTY_STATE,
    () => EMPTY_STATE
  );
