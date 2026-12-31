import type { AssetKind } from '@repo/domain';
import {
  BadgePercent,
  Banknote,
  Bitcoin,
  BookText,
  Building2,
  Car,
  ChartCandlestick,
  CircleDollarSign,
  CircleDot,
  CircleHelp,
  Coins,
  DoorOpen,
  FileInput,
  FileMinus2,
  Gift,
  Globe,
  HandCoins,
  Handshake,
  Home,
  IdCard,
  KeyRound,
  Package,
  Palette,
  PiggyBank,
  ReceiptText,
  Shapes,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Umbrella,
  Vault,
  Wallet,
  Watch,
  type LucideIcon
} from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

import { GoldBarIcon, SilverBarIcon } from '../ui/AssetBullionIcons';

export type AssetIconComponent = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

export type AssetIconMeta = {
  icon: AssetIconComponent;
  colorClass: string;
};

export const ASSET_KIND_ICON_META: Record<AssetKind, AssetIconMeta> = {
  cash_account: { icon: Wallet, colorClass: 'text-primary' },
  savings_deposit: { icon: PiggyBank, colorClass: 'text-positive' },
  investment: { icon: TrendingUp, colorClass: 'text-income' },
  real_estate: { icon: Building2, colorClass: 'text-brand-secondary' },
  other_asset: { icon: Shapes, colorClass: 'text-primary' },
  receivable_deposit: { icon: FileInput, colorClass: 'text-warning' },
  liability: { icon: TrendingDown, colorClass: 'text-destructive' }
};

export const ASSET_SUBTYPE_ICON_META: Record<string, AssetIconMeta> = {
  bank_account: { icon: BookText, colorClass: 'text-primary' },
  cash: { icon: Banknote, colorClass: 'text-primary' },
  savings: { icon: BadgePercent, colorClass: 'text-positive' },
  stock_bond_fund: { icon: ChartCandlestick, colorClass: 'text-income' },
  pension: { icon: ShieldCheck, colorClass: 'text-positive' },
  insurance: { icon: Umbrella, colorClass: 'text-brand-secondary' },
  foreign_currency_account: { icon: Globe, colorClass: 'text-income' },
  foreign_cash: { icon: CircleDollarSign, colorClass: 'text-warning' },
  gold_account: { icon: Coins, colorClass: 'text-amber-600 dark:text-amber-400' },
  physical_gold: { icon: GoldBarIcon, colorClass: 'text-amber-600 dark:text-amber-400' },
  silver_account: { icon: CircleDot, colorClass: 'text-slate-500 dark:text-slate-300' },
  physical_silver: { icon: SilverBarIcon, colorClass: 'text-slate-500 dark:text-slate-300' },
  metal_account: { icon: Coins, colorClass: 'text-amber-600 dark:text-amber-400' },
  physical_metal: { icon: GoldBarIcon, colorClass: 'text-amber-600 dark:text-amber-400' },
  digital_asset: { icon: Bitcoin, colorClass: 'text-warning' },
  real_estate: { icon: Home, colorClass: 'text-brand-secondary' },
  luxury_goods: { icon: Watch, colorClass: 'text-primary' },
  vehicle: { icon: Car, colorClass: 'text-brand-secondary' },
  collectible: { icon: Palette, colorClass: 'text-primary' },
  membership: { icon: IdCard, colorClass: 'text-income' },
  gift_card: { icon: Gift, colorClass: 'text-expense' },
  other_asset: { icon: Package, colorClass: 'text-muted-foreground' },
  rental_deposit_asset: { icon: KeyRound, colorClass: 'text-warning' },
  loan_receivable: { icon: HandCoins, colorClass: 'text-warning' },
  loan_payable: { icon: ReceiptText, colorClass: 'text-destructive' },
  borrowed_money: { icon: Handshake, colorClass: 'text-destructive' },
  rental_deposit_liability: { icon: DoorOpen, colorClass: 'text-destructive' },
  other_liability: { icon: FileMinus2, colorClass: 'text-destructive' }
};

export const getAssetKindIconMeta = (kind: string): AssetIconMeta => ASSET_KIND_ICON_META[kind as AssetKind] ?? { icon: CircleHelp, colorClass: 'text-muted-foreground' };

export const getAssetSubtypeIconMeta = (subtype: string, kind?: string): AssetIconMeta => {
  // 같은 '입출금 계좌(bank_account)'·'현금(cash)'이라도 생활 자금과 저축·예비 자금을 색상(및 계좌 아이콘)으로 구분한다.
  if (subtype === 'bank_account') {
    if (kind === 'savings_deposit') return { icon: Vault, colorClass: 'text-positive' };
    return { icon: BookText, colorClass: 'text-primary' };
  }
  if (subtype === 'cash' && kind === 'savings_deposit') {
    return { icon: Banknote, colorClass: 'text-positive' };
  }
  return ASSET_SUBTYPE_ICON_META[subtype] ?? { icon: CircleHelp, colorClass: 'text-muted-foreground' };
};

export const getAssetKindIcon = (kind: string): AssetIconComponent => getAssetKindIconMeta(kind).icon;
export const getAssetSubtypeIcon = (subtype: string, kind?: string): AssetIconComponent => getAssetSubtypeIconMeta(subtype, kind).icon;
