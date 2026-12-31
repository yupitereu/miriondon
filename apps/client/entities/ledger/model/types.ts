import type { ProfileAvatarColor } from '@repo/ui-composition';
import { Baby, BookOpen, Briefcase, GraduationCap, Heart, Home, PiggyBank, Plane, Sparkles, User, Users, Wallet, type LucideIcon } from 'lucide-react';

export type LedgerIconKey = 'home' | 'book' | 'user' | 'users' | 'heart' | 'baby' | 'wallet' | 'piggy-bank' | 'briefcase' | 'plane' | 'graduation' | 'sparkles';

export type LedgerIconOption = {
  key: LedgerIconKey;
  label: string;
  icon: LucideIcon;
};

export const LEDGER_ICON_OPTIONS: readonly LedgerIconOption[] = [
  { key: 'home', label: '우리집', icon: Home },
  { key: 'book', label: '가계부', icon: BookOpen },
  { key: 'user', label: '개인', icon: User },
  { key: 'users', label: '공동 · 모임', icon: Users },
  { key: 'heart', label: '부부 · 커플', icon: Heart },
  { key: 'baby', label: '육아 · 가족', icon: Baby },
  { key: 'wallet', label: '생활비', icon: Wallet },
  { key: 'piggy-bank', label: '저축 · 목표', icon: PiggyBank },
  { key: 'briefcase', label: '직장 · 사업', icon: Briefcase },
  { key: 'plane', label: '여행', icon: Plane },
  { key: 'graduation', label: '교육 · 학업', icon: GraduationCap },
  { key: 'sparkles', label: '취미 · 기타', icon: Sparkles }
];

export type LedgerRole = '소유자' | '관리자' | '구성원';

export type LedgerSummary = {
  id: string;
  name: string;
  iconKey: LedgerIconKey;
  role: LedgerRole;
};

export type LedgerMember = {
  id: string;
  name: string;
  email: string;
  role: LedgerRole;
  pending?: boolean;
  invitationExpired?: boolean;
  linkedPersonId?: string;
  linkedPersonName?: string;
  avatarSrc?: string | null;
  avatarColor?: ProfileAvatarColor;
};

export type LedgerOutsider = { id: string; name: string; avatarColor?: ProfileAvatarColor };

export type LedgerTaxStatus = '해당 없음' | '근로자' | '근로자의 부양가족';

export type BusinessVatType = '간이과세자' | '일반과세자' | '면세사업자';

export type MemberBusinessRecord = {
  id: string;
  name: string;
  businessNumber?: string;
  vatType?: BusinessVatType;
  active: boolean;
};

export type MemberTaxProfile = {
  taxStatus?: LedgerTaxStatus;
  isFreelancer?: boolean;
  businesses: MemberBusinessRecord[];
};

export type QuickLivingAsset = {
  id: string;
  kind: '일반계좌' | '현금';
  name: string;
  ownerMemberId: string;
  institution?: string;
  memo?: string;
  balance: number | null;
};
