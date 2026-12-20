import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  SIGNUP_PASS_BANNER_DISMISSED_KEY,
  resetSignupPassBannerStateForTest,
  useSignupPassNotice
} from '../model/signupPassNotice';

import { SignupPassBanner } from './SignupPassBanner';

import type { ProfilePassDto } from '@/shared/types';

const makePass = (overrides: Partial<ProfilePassDto> = {}): ProfilePassDto => ({
  id: 'pass-beta-1',
  name: '베타테스터 플러스 무료 체험',
  benefitKind: 'signup_trial',
  targetPlan: 'plus',
  durationMonths: 6,
  status: 'available',
  expiresAt: '2027-01-20T01:00:00.000Z',
  ...overrides
});

const Harness = ({
  passes,
  pathname = '/settlement/monthly',
  hasOwnedLedger = true,
  onOpenProfile
}: {
  passes: readonly ProfilePassDto[] | undefined;
  pathname?: string | null;
  hasOwnedLedger?: boolean;
  onOpenProfile?: () => void;
}) => {
  const notice = useSignupPassNotice({ passes, pathname });
  if (!notice.canShow || !notice.pass) return null;
  return (
    <SignupPassBanner
      pass={notice.pass}
      isUrgent={notice.isUrgent}
      hasOwnedLedger={hasOwnedLedger}
      onOpenProfile={onOpenProfile}
      onDismiss={notice.dismiss}
    />
  );
};

describe('SignupPassBanner', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetSignupPassBannerStateForTest();
    vi.useRealTimers();
  });

  it('shows the signup pass banner with expiry date and dismisses until the urgent window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T01:00:00.000Z'));

    const pass = makePass({ expiresAt: '2027-01-20T01:00:00.000Z' });
    const { rerender } = render(<Harness passes={[pass]} />);

    expect(screen.getByRole('region', { name: '이용권 안내' })).toBeTruthy();
    expect(screen.getByText('플러스 6개월 무료 체험 이용권이 발급됐어요')).toBeTruthy();
    expect(screen.getByText('2027.01.20까지 가계부 설정에서 바로 사용할 수 있어요')).toBeTruthy();
    expect(screen.getByRole('link', { name: '사용하러 가기' }).getAttribute('href')).toBe('/settings/ledger');

    fireEvent.click(screen.getByRole('button', { name: '이용권 안내 닫기' }));
    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();
    expect(window.localStorage.getItem(SIGNUP_PASS_BANNER_DISMISSED_KEY)).toBe(
      JSON.stringify({ passId: 'pass-beta-1', stage: 'initial' })
    );

    // 만료 7일 이내에 진입하면 한 번 다시 노출된다.
    vi.setSystemTime(new Date('2027-01-15T01:00:00.000Z'));
    rerender(<Harness passes={[pass]} />);
    expect(screen.getByText('플러스 6개월 무료 체험 이용권 만료 임박')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '이용권 안내 닫기' }));
    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();
  });

  it('hides on /settings/ledger and when pass is used or already expired', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T01:00:00.000Z'));

    const { rerender } = render(<Harness passes={[makePass()]} pathname="/settings/ledger" />);
    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();

    rerender(<Harness passes={[makePass({ status: 'used' })]} pathname="/settlement/monthly" />);
    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();

    rerender(<Harness passes={[makePass({ expiresAt: '2026-12-19T23:59:59.000Z' })]} pathname="/settlement/monthly" />);
    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();
  });

  it('opens profile instead of ledger settings when the user has no owned ledger', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T01:00:00.000Z'));
    const onOpenProfile = vi.fn();

    render(<Harness passes={[makePass()]} hasOwnedLedger={false} onOpenProfile={onOpenProfile} />);
    expect(screen.getByText('2027.01.20까지 내 무료 가계부에서 사용할 수 있어요')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '이용권 보기' }));
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });
});
