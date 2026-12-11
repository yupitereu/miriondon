'use client';

import { ProfileAvatar, type ProfileAvatarColor } from '@repo/ui-composition';
import { cn } from '@repo/ui-core';

const AVATAR_SIZE_CLASS = {
  xs: 'size-4 text-[9px]',
  sm: 'size-5 text-[10px]',
  md: 'size-6 text-xs'
} as const;

export type MemberAvatarSize = keyof typeof AVATAR_SIZE_CLASS;
export type MemberAvatarMode = 'icon' | 'icon-label' | 'icon-hover';

export const MemberAvatar = ({
  name,
  isNonMember = false,
  size = 'sm',
  mode = 'icon-label',
  color,
  src,
  className
}: {
  name: string;
  isNonMember?: boolean;
  size?: MemberAvatarSize;
  mode?: MemberAvatarMode;
  color?: ProfileAvatarColor;
  src?: string | null;
  className?: string;
}) => {
  const sizeClass = AVATAR_SIZE_CLASS[size];
  const variant = isNonMember ? 'non-member' : 'member';

  if (mode === 'icon') {
    return <ProfileAvatar name={name} src={src} color={color} variant={variant} className={cn(sizeClass, className)} />;
  }

  if (mode === 'icon-hover') {
    return <ProfileAvatar name={name} src={src} color={color} variant={variant} showNameOnHover className={cn(sizeClass, className)} />;
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <ProfileAvatar name={name} src={src} color={color} variant={variant} className={cn(sizeClass, className)} />
      <span className="truncate">{name}</span>
    </span>
  );
};
