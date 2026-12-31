import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InstallGuide } from './InstallGuide';

const mockUsePwaInstall = vi.fn();

vi.mock('@/features/pwa-install', () => ({
  usePwaInstall: () => mockUsePwaInstall()
}));

describe('InstallGuide', () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/guides/install');
    vi.clearAllMocks();
  });

  it('현재 기기(안드로이드)에 맞는 탭만 기본 노출하고 다른 기기는 숨긴다', () => {
    mockUsePwaInstall.mockReturnValue({ platform: 'android' });
    render(<InstallGuide />);

    expect(screen.getByRole('tab', { name: /안드로이드 · Chrome/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: /안드로이드 · Chrome/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /아이폰 · Safari · Chrome/ })).toBeNull();
    expect(screen.queryByRole('heading', { name: /PC · Chrome/ })).toBeNull();
  });

  it('랜딩에서 특정 기기 해시(#ios)로 진입하면 기기 감지와 무관하게 해당 탭을 우선 선택한다', async () => {
    mockUsePwaInstall.mockReturnValue({ platform: 'other' });
    window.history.replaceState(null, '', '/guides/install#ios');
    render(<InstallGuide />);

    await waitFor(() => expect(screen.getByRole('tab', { name: /아이폰 · Safari · Chrome/ }).getAttribute('aria-selected')).toBe('true'));
    expect(screen.getByRole('heading', { name: /아이폰 · Safari · Chrome/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /PC · Chrome/ })).toBeNull();
  });

  it('다른 기기 탭을 클릭하면 해당 기기 안내만 전환해 노출한다', () => {
    mockUsePwaInstall.mockReturnValue({ platform: 'other' });
    render(<InstallGuide />);

    expect(screen.getByRole('heading', { name: /PC · Chrome/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /아이폰 · Safari · Chrome/ }));
    expect(screen.getByRole('tab', { name: /아이폰 · Safari · Chrome/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: /아이폰 · Safari · Chrome/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /PC · Chrome/ })).toBeNull();
  });
});
