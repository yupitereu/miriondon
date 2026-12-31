'use client';

import { ProfileAvatar, type ProfileAvatarColor } from '@repo/ui-composition';
import { cn } from '@repo/ui-core';

import { useLedgerMemberProfile } from '../model/member-profile';

import { apiAssetUrl } from '@/shared/api';

const AVATAR_SIZE_CLASS = {
  xs: 'size-4 text-[9px]',
  sm: 'size-5 text-[10px]',
  md: 'size-6 text-xs'
} as const;

export type MemberAvatarSize = keyof typeof AVATAR_SIZE_CLASS;
export type MemberAvatarVariant = 'avatar' | 'compact' | 'default' | 'description' | 'form';

const AVATAR_TEXT_CLASS: Record<Exclude<MemberAvatarVariant, 'avatar'>, string> = {
  compact: 'text-xs font-medium text-muted-foreground',
  default: 'text-sm font-semibold text-foreground',
  description: 'text-xs font-normal text-muted-foreground',
  form: 'text-sm font-normal text-foreground'
};

/** 가계부 프로필을 공통 캐시에서 읽어 아바타·이름·선택적 이메일을 표시한다. */
export const MemberAvatar = ({
  ledgerId,
  memberId,
  size = 'sm',
  variant = 'default',
  showEmail = false,
  className
}: {
  ledgerId: string;
  memberId: string;
  size?: MemberAvatarSize;
  variant?: MemberAvatarVariant;
  showEmail?: boolean;
  className?: string;
}) => {
  const profile = useLedgerMemberProfile(ledgerId, memberId);
  const name = profile.name ?? '구성원';
  const sizeClass = AVATAR_SIZE_CLASS[size];
  const avatarVariant = profile.isNonMember ? 'non-member' : 'member';
  const avatarColor = profile.avatarColor as ProfileAvatarColor | undefined;

  const avatar = (
    <ProfileAvatar name={name} src={apiAssetUrl(profile.avatarSrc)} color={avatarColor} variant={avatarVariant} showNameOnHover={variant === 'avatar'} className={cn(sizeClass, className, 'cursor-default')} />
  );

  if (variant === 'avatar') return avatar;

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {avatar}
      <span className="flex min-w-0 flex-col">
        <span className={cn('truncate', AVATAR_TEXT_CLASS[variant])}>{name}</span>
        {showEmail && profile.email ? <span className="truncate text-xs text-muted-foreground">{profile.email}</span> : null}
      </span>
    </span>
  );
};
