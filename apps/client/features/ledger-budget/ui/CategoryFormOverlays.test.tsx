import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CategoryAddOverlay } from './CategoryFormOverlays';

vi.mock('@/shared/ui', () => ({ useUnsavedChanges: vi.fn() }));

const proposal = { name: '여행', type: 'saving_investment' as const, defaultBudget: '150000' };
const onSubmit = vi.fn().mockResolvedValue(true);
const onOpenChange = vi.fn();
const props = { open: true, isPending: false, onSubmit, onOpenChange, proposal, categories: [] };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('꿀이 분류 추가', () => {
  it('미리 채운 분류를 저장하기 전까지 등록하지 않는다', async () => {
    render(<CategoryAddOverlay {...props} />);
    expect(screen.getByText('여행')).toBeTruthy();
    expect(screen.getByText('기본 예산 150,000원')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining(proposal));
  });
  it('취소하면 저장하지 않는다', () => {
    render(<CategoryAddOverlay {...props} />);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('검토 사이에 생긴 같은 이름의 분류는 다시 추가하지 않는다', async () => {
    render(<CategoryAddOverlay {...props} categories={[{ name: '여행' } as never]} />);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect((await screen.findByRole('alert')).textContent).toContain('이미');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
