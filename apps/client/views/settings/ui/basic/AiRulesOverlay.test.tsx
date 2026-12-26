import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { AiRulesOverlay } from './AiRulesOverlay';

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('@/shared/api', () => ({ apiClient: { get, patch } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([true, false])('AI 규칙의 편집 권한과 저장 범위를 확인한다 (관리 권한 %s)', async (canManage) => {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: !canManage, media, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  const revision = 'b'.repeat(64);
  get.mockResolvedValue({ data: { shared: '식비 기준', personal: '한 줄', revision, maxLength: 1000 } });
  patch.mockResolvedValue({ data: { ok: true } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AiRulesOverlay ledgerId="ledger" memberId="member" canManage={canManage} onClose={onClose} />
    </QueryClientProvider>
  );
  const shared = screen.getByLabelText('공통 규칙') as HTMLTextAreaElement;
  expect(screen.queryByRole('status')).toBeNull();
  expect(shared.disabled).toBe(true);
  await waitFor(() => expect(shared.disabled).toBe(false));
  expect(shared.value).toBe('식비 기준');
  expect(shared.hasAttribute('readonly')).toBe(!canManage);
  const save = screen.getByRole('button', { name: '저장' });
  expect(save.hasAttribute('disabled')).toBe(true);
  if (canManage) fireEvent.change(shared, { target: { value: '새 규칙' } });
  fireEvent.change(screen.getByLabelText('내 규칙'), { target: { value: '  ' } });
  fireEvent.click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(patch).toHaveBeenCalledWith('/ledgers/ledger/ai/rules', { personal: '', revision, ...(canManage ? { shared: '새 규칙' } : {}) }, { errorNotice: 'handled' });
});
