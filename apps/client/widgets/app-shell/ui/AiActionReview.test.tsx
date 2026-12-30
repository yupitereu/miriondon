import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';

import { AiActionReview, type ReviewItem } from './AiActionReview';

import { useAssistantReview } from '@/shared/lib';

const { push, post, patch, confirm } = vi.hoisted(() => ({ push: vi.fn(), post: vi.fn(), patch: vi.fn(), confirm: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/income', useRouter: () => ({ push }) }));
vi.mock('@/shared/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/shared/api')>()), apiClient: { post, patch } }));
vi.mock('@repo/ui-composition', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repo/ui-composition')>()), dialog: { confirm } }));

const action: ReviewItem = { kind: 'assetBalance', label: '예시 부채', targetId: 'loan', before: '500 원', after: '300', unit: '원', mode: 'subtract', month: null, value: '200', version: '3' };
const onChange = vi.fn();
const onClose = vi.fn();
const renderReview = (items: ReviewItem[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AiActionReview ledgerId="ledger" items={items} onChange={onChange} onClose={onClose} />
    </QueryClientProvider>
  );
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('꿀이 작업 검토', () => {
  it.each([
    ['assetEdit', 'active', '사용 중지 → 다시 사용'],
    ['cardEdit', 'inactive', '사용 중 → 사용 중지'],
    ['ruleEdit', 'paused', '사용 중 → 일시 중지'],
    ['incomeEdit', 'pending', '입금 예정']
  ] as const)('상태 코드 대신 %s의 변경 의미를 표시한다', (kind, value, label) => {
    renderReview([{ ...action, kind, field: 'status', value, before: undefined, after: undefined }]);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText(value)).toBeNull();
  });
  it('이전 대화에서 필드가 빠진 자산 상태 코드도 한국어로 표시한다', () => {
    renderReview([{ ...action, kind: 'assetEdit', value: 'active', label: '자산·부채 수정 · 골드바', before: undefined, after: undefined }]);
    expect(screen.getByText('골드바')).toBeTruthy();
    expect(screen.getByText('사용 중지 → 다시 사용')).toBeTruthy();
  });
  it('자산 등록 검토에 표시한 금융기관·단위·수량을 재검사에도 전달한다', async () => {
    const item: ReviewItem = {
      kind: 'assetCreate',
      label: '자산·부채 추가',
      targetId: null,
      month: null,
      mode: null,
      unit: 'g',
      value: '골드투자통장',
      assetDraft: { kind: 'investment', subtype: 'gold_account', institution: '국민은행', quantity: '0.43', balance: null, memo: null }
    };
    post.mockResolvedValue({ data: item });
    renderReview([item]);
    for (const text of ['자산 추가', '골드투자통장', '국민은행 · 금 통장', '0.43 g']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('button', { name: '자산 현황에서 검토하기' })).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('자산 현황에서 검토하기'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/assets'));
    expect(post).toHaveBeenCalledWith('/ledgers/ledger/ai/actions/review', expect.objectContaining({ assetDraft: item.assetDraft, unit: 'g' }), expect.anything());
    expect(patch).not.toHaveBeenCalled();
  });
  it('분류 기본 예산과 월별 변경 전후 금액, 초대 대상과 이메일을 구분한다', () => {
    const base = { targetId: null, month: null, unit: null, mode: null };
    renderReview([
      { ...base, kind: 'categoryCreate', label: '분류 추가', value: '여행', categoryType: 'saving_investment', defaultBudget: '120000' },
      { ...base, kind: 'monthlyBudget', label: '월별 예산 변경 · 식비', month: '2026-12', before: '100000 원', after: '90000', value: '90000', unit: '원' },
      { ...base, kind: 'invite', label: '구성원 초대', value: '하나', inviteEmail: 'hana@example.com' }
    ]);
    expect(screen.getByText('하나')).toBeTruthy();
    expect(screen.getByText('hana@example.com')).toBeTruthy();
    expect(screen.getByRole('button', { name: '월 예산 관리에서 검토하기' })).toBeTruthy();
    for (const text of ['여행', '저축성 · 기본 예산', '120,000원', '식비', '2026-12', '변경 전 100,000원', '90,000원']) expect(screen.getByText(text)).toBeTruthy();
  });
  it('여러 기본 예산 변경은 일괄 모달 대신 분류 관리 페이지에서 한 번에 검토한다', async () => {
    const base = { targetId: null, month: null, unit: '원', mode: null };
    const items: ReviewItem[] = [
      { ...base, kind: 'defaultBudget', targetId: 'cat-1', label: '기본 예산 변경 · 생활', before: '100000', after: '1500000', value: '1500000' },
      { ...base, kind: 'defaultBudget', targetId: 'cat-2', label: '기본 예산 변경 · 저축', before: '586800', after: '2500000', value: '2500000' }
    ];
    post.mockImplementation((_url: string, body: { targetId?: string }) => Promise.resolve({ data: items.find((item) => item.targetId === body.targetId) }));
    renderReview(items);
    fireEvent.click(screen.getByRole('button', { name: '분류·기본 예산에서 한 번에 검토하기 (2건)' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/settings/budget'));
    expect(patch).not.toHaveBeenCalled();
  });
  it('연결 계좌는 식별자 대신 확인된 이름을 보여준다', () => {
    renderReview([{ ...action, kind: 'cardEdit', label: '카드 수정 · 생활카드 → 급여통장', field: 'paymentAssetId', value: 'secret-id', before: undefined, after: undefined }]);
    expect(screen.getByText('생활카드 → 급여통장')).toBeTruthy();
    expect(screen.queryByText(/secret-id/)).toBeNull();
  });
  it('입금일과 상태를 함께 비교하고 같은 날짜를 재검사와 편집기에 전달한다', async () => {
    const item: ReviewItem = {
      kind: 'incomeEdit',
      label: '수입 수정 · 테스트건',
      targetId: 'income',
      month: '2026-12',
      unit: null,
      mode: null,
      field: 'status',
      value: 'received',
      payer: '테스트 회사',
      previousPaymentDate: '2026-12-25',
      paymentDate: '2026-12-18',
      previousStatus: 'pending',
      netAmount: '95000'
    };
    const open = vi.fn();
    const Receiver = () => {
      useAssistantReview('ledger', ['incomeEdit'], open);
      return null;
    };
    render(<Receiver />);
    post.mockResolvedValue({ data: item });
    renderReview([item]);
    for (const text of ['테스트건', '테스트 회사', '95,000원', '입금일', '2026-12-25', '2026-12-18', '입금 예정', '입금 완료']) expect(screen.getByText(text)).toBeTruthy();
    fireEvent.click(screen.getByText('검토하기'));
    await waitFor(() => expect(open).toHaveBeenCalledWith(expect.objectContaining(item)));
    expect(post).toHaveBeenCalledWith('/ledgers/ledger/ai/actions/review', expect.objectContaining({ paymentDate: '2026-12-18', value: 'received' }), expect.anything());
    expect(patch).not.toHaveBeenCalled();
  });
  it('현재 화면·채팅 안에서 검토하거나 이미 처리한 항목에는 이동 안내를 붙이지 않는다', () => {
    renderReview([action, { ...action, kind: 'incomeEdit' }, { ...action, kind: 'assetDelete', reason: '삭제할 수 없어요.' }, { ...action, kind: 'cardEdit', outcome: 'skipped' }]);
    expect(screen.queryByText(/에서 .*검토하기/)).toBeNull();
  });
  it('단건 요청에는 검토하기만 표시한다', () => {
    renderReview([action]);
    expect(screen.getByRole('button').textContent).toBe('검토하기');
  });
  it('개별 작업 카드에 건너뛰기 버튼을 노출하지 않는다', () => {
    renderReview([
      { ...action, kind: 'expenseEdit', targetId: 'exp-1' },
      { ...action, kind: 'expenseEdit', targetId: 'exp-2' }
    ]);
    expect(screen.queryByRole('button', { name: '건너뛰기' })).toBeNull();
    expect(screen.getAllByRole('button', { name: '지출 내역에서 검토하기' })).toHaveLength(2);
  });
  it('재검사에서 삭제가 막히면 화면을 열지 않는다', async () => {
    const deletion = { ...action, kind: 'assetDelete' as const };
    post.mockResolvedValue({ data: { ...deletion, reason: '연결된 카드가 있어요.' } });
    renderReview([deletion]);
    fireEvent.click(screen.getByText(/검토하기/));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
  it('잔액이 바뀌면 갱신된 제안을 다시 확인할 때까지 저장하지 않는다', async () => {
    post.mockResolvedValue({ data: { ...action, version: '4', before: '600 원', after: '400' } });
    renderReview([action]);
    fireEvent.click(screen.getByText(/검토하기/));
    await screen.findByRole('alert');
    expect(confirm).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
  it('보유량 확인창에는 대상과 단위가 포함된 변경 전후 값만 표시한다', async () => {
    const { CommonDialogHost, dialog } = await vi.importActual<typeof import('@repo/ui-composition')>('@repo/ui-composition');
    confirm.mockImplementationOnce(dialog.confirm);
    render(<CommonDialogHost />);
    const gold = { ...action, label: '자산·부채 잔액 또는 보유량 변경 · 골드바', quantity: true, before: '3 돈', after: '4', unit: '돈', value: '4', mode: 'set' } as const;
    post.mockResolvedValue({ data: gold });
    renderReview([gold]);
    fireEvent.click(screen.getByText('검토하기'));
    const modal = await screen.findByRole('dialog', { name: '골드바 보유량을 변경할까요?' });
    const description = document.getElementById(modal.getAttribute('aria-describedby')!);
    expect(description?.textContent).toBe('변경 전3돈변경 후4돈');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(patch).not.toHaveBeenCalled();
  });
  it.each([true, false])('잔액 변경 최종 확인 결과 %s에 따라 버전을 포함해 한 번만 저장한다', async (approved) => {
    post.mockResolvedValue({ data: action });
    confirm.mockResolvedValue(approved);
    patch.mockResolvedValue({ data: { id: 'loan', version: '4', balance: '300' } });
    renderReview([action]);
    const button = screen.getByText('검토하기');
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '예시 부채 잔액을 변경할까요?', confirmText: '잔액 변경' }));
    const { container } = render(confirm.mock.calls[0]![0].description);
    expect(container.textContent).toContain('변경 전500원변경 후300원');
    expect(container.textContent).toContain('수입이나 지출로 기록되지 않아요.');
    expect(patch).toHaveBeenCalledTimes(approved ? 1 : 0);
    if (approved) {
      expect(patch).toHaveBeenCalledWith('/ledgers/ledger/assets/loan/balance', { balance: '300', version: '3' });
      expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ outcome: 'saved' })]);
    }
  });
  it('가계부 삭제는 같은 가계부의 전용 확인 절차에 한 번만 전달한다', async () => {
    const deletion: ReviewItem = { kind: 'ledgerDelete', label: '가계부 삭제', targetId: null, month: null, mode: null, unit: null, value: null };
    const correct = vi.fn();
    const other = vi.fn();
    const Receiver = () => {
      useAssistantReview('other', ['ledgerDelete'], other);
      useAssistantReview('ledger', ['ledgerDelete'], correct);
      return null;
    };
    post.mockResolvedValue({ data: deletion });
    render(<Receiver />);
    renderReview([deletion]);
    fireEvent.click(screen.getByText(/검토하기/));
    await waitFor(() => expect(correct).toHaveBeenCalledTimes(1));
    expect(other).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/settings/ledger');
    expect(patch).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('일괄 적용 가능한 항목이 2건 이상이면 한 번에 검토 모달로 일괄 적용한다', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });
    const batchItems: ReviewItem[] = [
      { kind: 'categoryEdit', label: '분류 수정 · 식비', targetId: 'cat-1', month: null, field: 'name', value: '식품/외식', mode: null, unit: null },
      { kind: 'categoryCreate', label: '분류 추가', targetId: null, month: null, field: 'name', value: '보험/대출', categoryType: 'consumption', defaultBudget: '0', mode: null, unit: null }
    ];
    post.mockResolvedValueOnce({
      data: {
        appliedCount: 2,
        failedCount: 0,
        results: [
          { index: 0, kind: 'categoryEdit', ok: true },
          { index: 1, kind: 'categoryCreate', ok: true }
        ]
      }
    });
    renderReview(batchItems);

    fireEvent.click(screen.getByRole('button', { name: '한 번에 검토하기 (2건)' }));
    expect(await screen.findByRole('dialog', { name: '변경 작업 일괄 검토' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '선택한 2건 적용' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ledgers/ledger/ai/actions/apply', expect.objectContaining({ actions: expect.any(Array) }), { errorNotice: 'handled' }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith([
        expect.objectContaining({ kind: 'categoryEdit', outcome: 'saved' }),
        expect.objectContaining({ kind: 'categoryCreate', outcome: 'saved' })
      ])
    );
  });

  it('완료된 작업이 2건 이상이면 개별 카드 대신 단일 요약 카드로 정리하고 5건 초과 시 펼치기를 제공한다', () => {
    const base = { kind: 'defaultBudget' as const, targetId: 'cat', month: null, unit: '원', mode: 'set' as const, outcome: 'saved' as const };
    const completed: ReviewItem[] = [
      { ...base, label: '기본 예산 변경 · 투자/저축', before: '0 원', after: '609390', value: '609390' },
      { ...base, label: '기본 예산 변경 · 보험/대출', before: '0 원', after: '1100000', value: '1100000' },
      { ...base, label: '기본 예산 변경 · 세금/헌금', before: '0 원', after: '800000', value: '800000' },
      { ...base, label: '기본 예산 변경 · 주거/통신', before: '0 원', after: '600000', value: '600000' },
      { ...base, label: '기본 예산 변경 · 교통/차량', before: '0 원', after: '50000', value: '50000' },
      { ...base, label: '기본 예산 변경 · 식비', before: '0 원', after: '400000', value: '400000' }
    ];
    renderReview(completed);

    expect(screen.getByText('저장 완료 6건')).toBeTruthy();
    expect(screen.getAllByText('기본 예산 변경')).toHaveLength(1);
    expect(screen.getByText('투자/저축')).toBeTruthy();
    expect(screen.getByText('609,390원')).toBeTruthy();
    expect(screen.queryByText('식비')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '외 1건 더 보기' }));
    expect(screen.getByText('식비')).toBeTruthy();
    expect(screen.getByText('400,000원')).toBeTruthy();
    expect(screen.getByRole('button', { name: '접기' })).toBeTruthy();
  });
});
