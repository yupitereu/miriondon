import type { ReactNode } from 'react';

import { cn } from '@repo/ui-core';

import { ProfileAvatar, type ProfileAvatarColor, type ProfileAvatarVariant } from './ProfileAvatar';

export type ProfileSummaryProps = {
  /** 표시 이름 */
  name: string;
  /** 이름 옆에 표시할 선택적 상태 배지 */
  badge?: ReactNode;
  /** 이름 아래에 표시할 부제목(이메일·안내 문구 등) */
  subtitle?: ReactNode;
  /** 이름 요소에 연결할 id (`aria-labelledby` 용도) */
  titleId?: string;
  /** 프로필 이미지 URL */
  avatarSrc?: string | null;
  /** 프로필 아바타 프리셋 색상 */
  avatarColor?: ProfileAvatarColor;
  /** 아바타 스타일 variant */
  avatarVariant?: ProfileAvatarVariant;
  /** 아바타 크기 등 추가 클래스 */
  avatarClassName?: string;
  /** 우측 액션 슬롯(수정 버튼 등) */
  action?: ReactNode;
  className?: string;
};

/**
 * 프로필 아바타·이름·상태 배지·부제목·우측 액션을 한 행으로 보여주는 공통 프로필 요약 컴포넌트.
 */
export const ProfileSummary = ({
  name,
  badge,
  subtitle,
  titleId,
  avatarSrc,
  avatarColor,
  avatarVariant = 'member',
  avatarClassName = 'size-10 shrink-0 text-sm',
  action,
  className
}: ProfileSummaryProps) => (
  <div className={cn('flex min-w-0 items-center justify-between gap-2 sm:gap-3', className)}>
    <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
      <ProfileAvatar name={name} src={avatarSrc} color={avatarColor} variant={avatarVariant} className={avatarClassName} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p id={titleId} className="truncate text-sm font-bold text-foreground">
            {name}
          </p>
          {badge}
        </div>
        {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
    </div>
    {action ? <div className="shrink-0">{action}</div> : null}
  </div>
);
