import type { ProfileAvatarColor } from '@repo/ui-composition';
import { Landmark, LayoutGrid, List, Settings, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { LedgerSummary } from '@/entities/ledger';

export type AppNavKey = 'settlement' | 'expenses' | 'income' | 'assets' | 'settings';

export type AppNavSubItem = {
  label: string;
  href: string;
};

export type AppNavItem = {
  key: AppNavKey;
  pcLabel: string;
  compactLabel: string;
  icon: LucideIcon;
  href: string;
  children?: readonly AppNavSubItem[];
};

export const APP_NAV_ITEMS: readonly AppNavItem[] = [
  {
    key: 'settlement',
    pcLabel: '결산',
    compactLabel: '결산',
    icon: LayoutGrid,
    href: '/settlement',
    children: [
      { label: '월별 결산', href: '/settlement/monthly' },
      { label: '연간 결산', href: '/settlement/annual' }
    ]
  },
  { key: 'assets', pcLabel: '자산 현황', compactLabel: '자산', icon: Landmark, href: '/assets' },
  {
    key: 'income',
    pcLabel: '수입 내역',
    compactLabel: '수입',
    icon: Wallet,
    href: '/income',
    children: [{ label: '월 예산 관리', href: '/income/budget' }]
  },
  {
    key: 'expenses',
    pcLabel: '지출 내역',
    compactLabel: '지출',
    icon: List,
    href: '/expenses',
    children: [
      { label: '납부 관리', href: '/funds' },
      { label: '할부 현황', href: '/installments' },
      { label: '1/N 정산', href: '/receivables' }
    ]
  },
  {
    key: 'settings',
    pcLabel: '가계부 설정',
    compactLabel: '설정',
    icon: Settings,
    href: '/settings',
    children: [
      { label: '자산 · 카드', href: '/settings/assets' },
      { label: '고정 수입 · 지출', href: '/settings/fixed' },
      { label: '분류 · 예산', href: '/settings/budget' }
    ]
  }
];

export const MOBILE_PRIMARY_NAV_KEYS: readonly AppNavKey[] = ['settlement', 'income', 'expenses'];
export const MOBILE_OVERFLOW_NAV_KEYS: readonly AppNavKey[] = ['assets', 'settings'];
export const DEFAULT_CREATE_LEDGER_HREF = '/onboarding/basic?entry=add';

export const isRouteActive = (pathname: string | null | undefined, href: string): boolean => {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
};

export const resolveActiveNav = (pathname: string | null | undefined): AppNavKey => {
  if (!pathname) return 'settlement';

  for (const item of APP_NAV_ITEMS) {
    if (item.children?.some((sub) => isRouteActive(pathname, sub.href))) {
      return item.key;
    }
  }

  for (const item of APP_NAV_ITEMS) {
    if (isRouteActive(pathname, item.href)) {
      return item.key;
    }
  }

  return 'settlement';
};

export type AppShellBackAction = {
  label: string;
  ariaLabel?: string;
  href?: string;
  onClick?: () => void;
};

export type AppShellMobilePrimaryAction = {
  label: string;
  tone?: 'primary' | 'expense' | 'income';
  onClick: () => void;
};

export type ResolvedMobilePrimaryAction =
  | {
      kind: 'direct';
      label: string;
      tone: 'primary' | 'expense' | 'income';
      onClick: () => void;
    }
  | {
      kind: 'radial';
      label: string;
      tone: 'primary' | 'expense' | 'income';
      onAddExpense: () => void;
      onAddIncome: () => void;
    };

export type AppShellUserProfile = {
  name: string;
  email: string;
  avatarSrc?: string | null;
  avatarColor?: ProfileAvatarColor;
  avatarPriority?: boolean;
};

export type AppShellProps = {
  activeNav?: AppNavKey;
  title: string;
  back?: AppShellBackAction;
  topNotice?: ReactNode;
  beforePeriodRow?: ReactNode;
  periodControl?: ReactNode;
  desktopPeriodRow?: ReactNode;
  mobilePeriodInTitle?: boolean;
  mobilePeriodRight?: ReactNode;
  actions?: ReactNode;
  mobileActions?: ReactNode;
  desktopActions?: ReactNode;
  onAddExpense?: () => void;
  onAddIncome?: () => void;
  mobilePrimaryAction?: AppShellMobilePrimaryAction | null;
  ledgers?: readonly LedgerSummary[];
  ledgerId?: string;
  onLedgerChange?: (ledgerId: string) => void;
  createLedgerHref?: string;
  profile?: AppShellUserProfile | null;
  onOpenProfile?: () => void;
  confirmationCount?: number;
  onOpenConfirmations?: () => void;
  disableConfirmationAutoOpen?: boolean;
  overlays?: ReactNode;
  mainClassName?: string;
  children: ReactNode;
};
