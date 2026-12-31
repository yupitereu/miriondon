import { CommonToastHost, dialog } from '@repo/ui-composition';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AiChatPanel } from './AiChatPanel';
import { AppShell } from './AppShell';

const { get, post, patch, push, showValidationAlert } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), push: vi.fn(), showValidationAlert: vi.fn() }));
vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>();
  return { ...actual, apiClient: { ...actual.apiClient, get, post, patch } };
});
vi.mock('@/shared/lib', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib')>();
  return { ...actual, showValidationAlert };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/settlement/monthly' }));

describe('AiChatPanel', () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  const stubMatchMedia = () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));
  };

  it('닫기 애니메이션이 끝나면 패널을 제거하고 다시 열린 패널은 유지한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    const client = new QueryClient();
    const panel = (open: boolean) => (
      <QueryClientProvider client={client}>
        <AiChatPanel open={open} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    const { rerender } = render(panel(true));
    const element = screen.getByLabelText('AI 비서 꿀이 대화');
    let finish!: () => void;
    element.getAnimations = vi.fn().mockImplementation(() => [
      {
        finished: new Promise<void>((resolve) => {
          finish = resolve;
        })
      }
    ]);
    rerender(panel(false));
    expect(element.getAttribute('data-state')).toBe('closed');
    expect(element.hasAttribute('inert')).toBe(true);
    rerender(panel(true));
    await act(async () => finish());
    expect(screen.getByLabelText('AI 비서 꿀이 대화')).toBe(element);
    rerender(panel(false));
    await act(async () => finish());
    expect(screen.queryByLabelText('AI 비서 꿀이 대화')).toBeNull();
  });

  it('sends a message, displays reply, and navigates when action button is clicked', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 120 } } });
    post.mockResolvedValue({ data: { reply: '이번 달 지출 화면으로 이동할 수 있어요.', navigation: { path: '/expenses', label: '지출 내역' }, creditsUsed: 2, remainingCredits: 118 } });
    const onClose = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-1" ledgerName="우리집 가계부" onClose={onClose} />
      </QueryClientProvider>
    );

    const textarea = screen.getByLabelText('AI 비서 꿀이 메시지 입력');
    fireEvent.change(textarea, { target: { value: '지출 화면 열어줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/ledgers/ledger-1/ai/chat',
        expect.objectContaining({ messages: [{ role: 'user', content: '지출 화면 열어줘' }], currentPath: '/settlement/monthly', clientRequestId: expect.any(String) }),
        { errorNotice: 'handled' }
      )
    );

    expect(await screen.findByText('이번 달 지출 화면으로 이동할 수 있어요.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /지출 내역으로 이동/ }));
    expect(push).toHaveBeenCalledWith('/expenses');
    expect(onClose).toHaveBeenCalled();
  });

  it('검토 전에 이동할 화면과 AI 오류 가능성을 알리고 차단된 작업에는 이동 안내를 붙이지 않는다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 120 } } });
    const action = { kind: 'categoryCreate', label: '분류 추가', value: '여행', targetId: null, month: null, mode: null, unit: null };
    post.mockResolvedValueOnce({
      data: { reply: '요청하신 항목을 검토해 주세요.', actions: [action, { ...action, value: '간식' }, { ...action, kind: 'assetDelete', label: '자산 삭제', reason: '잔액이 남아 있어요.' }] }
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="ledger-notice" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    const notice = 'AI는 실수할 수 있어요. 저장 전 내용을 확인해 주세요.';
    const input = screen.getByRole('textbox', { name: 'AI 비서 꿀이 메시지 입력', description: notice });
    fireEvent.change(input, { target: { value: '분류 추가하고 통장 삭제해줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    expect(await screen.findByRole('button', { name: '한 번에 검토하기 (2건)' })).toBeTruthy();
    expect(screen.getAllByText(notice)).toHaveLength(1);
    expect(screen.queryByText('자산·카드 설정에서 삭제 검토하기')).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it('후속 질문에는 진행이 막힌 대상과 이유를 전달하고 내부 식별자는 제외한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 120 } } });
    post
      .mockResolvedValueOnce({
        data: { reply: '이유를 확인해 줘.', actions: [{ kind: 'incomeEdit', targetId: 'hidden-id', label: '수입 수정 · 테스트건', reason: '미래 날짜야.', month: '2026-12' }] }
      })
      .mockResolvedValueOnce({ data: { reply: '언제 받았어?' } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="ledger-context" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    const input = screen.getByLabelText('AI 비서 꿀이 메시지 입력');
    const send = (value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    };
    send('입금 처리해 줘');
    await screen.findByText('미래 날짜야.');
    send('수입 날짜 못 바꿔?');
    await screen.findByText('언제 받았어?');
    const context = post.mock.calls[1]?.[1].messages[1].content;
    expect(context).toContain('진행 불가 · 수입 수정 · 테스트건 · 2026-12 · 미래 날짜야.');
    expect(context).not.toContain('hidden-id');
  });
  it.each([true, false])('월별 장부는 미리보기가 허용되고 사용자가 확인한 경우에만 생성한다 (허용 %s)', async (allowed) => {
    Element.prototype.scrollIntoView = vi.fn();
    const url = '/ledgers/ledger-month/settlement/months';
    const previewToken = 'a'.repeat(64);
    get.mockImplementation(async (path: string) => {
      if (path !== url + '/preview') return { data: { credits: { totalAvailable: 100 } } };
      if (!allowed) throw { isAxiosError: true, response: { status: 409, data: { message: '기존 월에 이어서 만들어 주세요.' } } };
      return { data: { incomeCount: 1, expenseCount: 2, installmentCount: 3, previous: false, previewToken } };
    });
    post.mockResolvedValueOnce({ data: { reply: '장부를 확인할게요.', createMonth: '2027-01' } }).mockResolvedValueOnce({ data: { ok: true, firstMonthChanged: false } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="ledger-month" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '1월 장부 만들어줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    if (!allowed) {
      expect(await screen.findByText('기존 월에 이어서 만들어 주세요.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: '장부 생성' })).toBeNull();
      expect(post).toHaveBeenCalledTimes(1);
      return;
    }

    expect(await screen.findByText(/고정 수입 1건 · 고정 지출 2건 · 등록된 할부 3건/)).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '장부 생성' }));
    expect(await screen.findByText('2027년 1월 장부 생성 완료')).toBeTruthy();
    expect(post).toHaveBeenLastCalledWith(url, { year: 2027, month: 1, previewToken });
  });

  it.each([true, false])('shows a toast and unread indicator only when the assistant is closed (%s)', async (close) => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 100 } } });
    let finish!: () => void;
    post.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { data: { reply: '새로운 답변' } };
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AppShell title="결산" profile={null} ledgers={[{ id: 'notify', name: '우리집', iconKey: 'home', role: '소유자' }]}>
          <section>본문</section>
        </AppShell>
        <CommonToastHost />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getAllByLabelText('AI 비서 꿀이 열기')[0]!);
    fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '이번 달 지출' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    await screen.findByRole('status', { name: 'AI 응답 생성 중' });
    if (close) {
      fireEvent.click(screen.getAllByLabelText('AI 비서 꿀이 닫기')[0]!);
      expect(screen.getAllByLabelText('AI 비서 꿀이 열기, 응답 생성 중')).toHaveLength(3);
    }
    finish();
    if (close) {
      const action = await screen.findByRole('button', { name: '열기' });
      expect(screen.queryByLabelText('AI 비서 꿀이 대화')).toBeNull();
      expect(screen.getAllByLabelText('AI 비서 꿀이 열기, 읽지 않은 답변')).toHaveLength(3);
      fireEvent.click(action);
    }
    expect(await screen.findByText('새로운 답변')).toBeTruthy();
    fireEvent.click(screen.getAllByLabelText('AI 비서 꿀이 닫기')[0]!);
    expect(screen.getAllByLabelText('AI 비서 꿀이 열기')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: '열기' })).toBeNull();
  });

  it.each(['success', 'error'])('keeps pending state per ledger across panel remounts until %s', async (outcome) => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 100 } } });
    let finish!: () => void;
    post.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      if (outcome === 'error') throw new Error('failed');
      return { data: { reply: '처리 완료' } };
    });
    const client = new QueryClient();
    const panel = (ledgerId: string) => (
      <QueryClientProvider client={client}>
        <AiChatPanel key={ledgerId} open ledgerId={ledgerId} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    const { rerender } = render(panel('pending'));
    fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '이번 달 지출' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    rerender(panel('other'));
    expect(screen.queryByRole('status', { name: 'AI 응답 생성 중' })).toBeNull();
    expect(screen.getByLabelText('AI 비서 꿀이 메시지 입력').hasAttribute('disabled')).toBe(false);
    rerender(panel('pending'));
    expect(screen.getByRole('status', { name: 'AI 응답 생성 중' })).toBeTruthy();
    expect(screen.getByLabelText('AI 비서 꿀이 메시지 입력').hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('대화 지우기').hasAttribute('disabled')).toBe(true);
    finish();
    await screen.findByText(outcome === 'success' ? '처리 완료' : /꿀이의 답변을 받지 못했어요/);
    await waitFor(() => expect(screen.getByLabelText('AI 비서 꿀이 메시지 입력').hasAttribute('disabled')).toBe(false));
    expect(screen.queryByRole('status', { name: 'AI 응답 생성 중' })).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('renders bold, GFM table, and strips raw HTML / unsafe links safely', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 100 } } });
    post.mockResolvedValue({
      data: {
        reply: '| 분류 | 금액 |\n| --- | --- |\n| **생활** | 12,000원 |\n\n<script>alert(1)</script>',
        navigation: null,
        creditsUsed: 1,
        remainingCredits: 99
      }
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-1" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '이번 달 지출과 예산을 요약해줘' }));

    const strong = await screen.findByText('생활');
    expect(strong.tagName).toBe('STRONG');
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();
  });

  it('preserves conversation across remounts in the same tab and clears when requested', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 50 } } });
    post.mockResolvedValue({ data: { reply: '유지되는 응답이에요.', navigation: null, creditsUsed: 1, remainingCredits: 49 } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    const first = render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-persist" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '이번 달 지출과 예산을 요약해줘' }));
    expect(await screen.findByText('유지되는 응답이에요.')).toBeTruthy();

    first.unmount();

    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-persist" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(screen.getByText('유지되는 응답이에요.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '대화 지우기' }));
    expect(screen.queryByText('유지되는 응답이에요.')).toBeNull();
  });

  it('disables sending and shows credit-shortage banner when remaining credits are 0', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 0 } } });
    const onClose = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-empty" ledgerName="우리집 가계부" onClose={onClose} />
      </QueryClientProvider>
    );

    expect(await screen.findByText('잔여 0C')).toBeTruthy();
    expect(screen.getByText('AI 크레딧이 모두 소진되었어요.')).toBeTruthy();
    expect((screen.getByLabelText('AI 비서 꿀이 메시지 입력') as HTMLTextAreaElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '플랜·크레딧 관리' }));
    expect(push).toHaveBeenCalledWith('/settings/ledger');
    expect(onClose).toHaveBeenCalled();
  });

  it.each(['일반', '분할', '납부 완료'])('단건 지출은 직접 입력폼에서 저장한다 (%s)', async (mode) => {
    const split = mode === '분할';
    const paid = mode === '납부 완료';
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockImplementation((url: string) => {
      if (url.endsWith('/assets/state')) return Promise.resolve({ data: [{ id: 'asset-1', balance: '10000', version: '3' }] });
      if (url.endsWith('/plan')) return Promise.resolve({ data: { credits: { totalAvailable: 100 } } });
      if (url.endsWith('/expenses')) {
        return Promise.resolve({
          data: {
            categories: [
              { id: 'cat-1', name: '식비', status: 'active' },
              { id: 'cat-2', name: '생활용품', status: 'active' }
            ],
            cards: [{ id: 'card-1', displayName: '현대카드 MM', status: 'active', lastFour: '1234', cardType: 'credit', ownerMemberId: 'mem-1', paymentAssetId: 'asset-1', fundingAssetId: 'asset-1' }],
            accounts: [{ id: 'asset-1', name: '생활비 통장', kind: 'cash_account', valuationMode: 'manual', subtype: 'bank_account', status: 'active', ownerMemberId: 'mem-1', isCash: false }],
            members: [{ id: 'mem-1', name: '한민구', role: 'owner', status: 'joined' }],
            taxRecordingEnabled: false,
            items: []
          }
        });
      }
      if (url.endsWith('/member-profiles')) {
        return Promise.resolve({ data: { profiles: [{ id: 'mem-1', name: '한민구' }] } });
      }
      return Promise.resolve({ data: {} });
    });

    post.mockImplementation((url: string) => {
      if (url.endsWith('/ai/chat')) {
        return Promise.resolve({
          data: {
            reply: '스타벅스 5,500원 지출 초안을 만들었어요.',
            navigation: null,
            creditsUsed: 2,
            remainingCredits: 98,
            drafts: [
              {
                id: 'draft-1',
                cardPoints: 455,
                includeInCardPerformance: false,
                performanceReason: '카드 실적 제외 조건에 해당해요.',
                kind: 'expense',
                date: '2026-12-16',
                title: '스타벅스',
                amount: 5500,
                categoryId: split ? null : 'cat-1',
                categoryName: split ? null : '식비',
                ...(split
                  ? {
                      cardDiscount: 500,
                      prepaidAmount: 3460,
                      prepaidReceiptType: '소득공제용',
                      prepaidReceiptAmount: 2000,
                      splits: [
                        { categoryId: 'cat-1', categoryName: '식비', amount: 3500, discount: 500 },
                        { categoryId: 'cat-2', categoryName: '생활용품', amount: 2000, discount: 0 }
                      ]
                    }
                  : {}),
                cardId: 'card-1',
                assetId: null,
                paymentMethodName: '현대카드 MM',
                memberId: 'mem-1',
                memberName: '한민구',
                memo: null,
                status: paid ? 'paid' : 'needs_preparation',
                incomeType: null,
                payer: null,
                installmentMonths: null,
                missingFields: []
              }
            ]
          }
        });
      }
      return Promise.resolve({ data: { ok: true, adjustedAccounts: [], occurrenceId: 'occ' } });
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-draft" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    const textarea = screen.getByLabelText('AI 비서 꿀이 메시지 입력');
    fireEvent.change(textarea, { target: { value: '오늘 스타벅스 5500원 현대카드로 결제했어 등록해줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));

    const reviewBtn = await screen.findByRole('button', { name: '초안 검토 및 저장' });
    fireEvent.click(reviewBtn);

    expect(await screen.findByText('지출 추가')).toBeTruthy();
    expect(screen.queryByText('지출 내역 검토')).toBeNull();
    expect(screen.getByDisplayValue('스타벅스')).toBeTruthy();
    const saveBtn = screen.getByRole('button', { name: '저장' });
    fireEvent.click(saveBtn);
    if (paid) {
      await screen.findByText('자산 현황에 어떻게 반영할까요?');
      expect(post).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(post.mock.calls[1]?.[1].balanceReflections).toEqual([{ accountId: 'asset-1', delta: '-5500', accountVersion: '3' }]));
    }

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/ledgers/ledger-draft/expenses',
        expect.objectContaining({
          cardId: 'card-1',
          merchant: '스타벅스',
          approvedAmount: '5500',
          prepaidAmount: split ? '3460' : null,
          prepaidReceiptType: split ? '소득공제용' : null,
          prepaidReceiptAmount: split ? '2000' : null,
          splits: split
            ? [
                { categoryId: 'cat-1', grossAmount: '3500', discountAmount: '318', feeAmount: '0' },
                { categoryId: 'cat-2', grossAmount: '2000', discountAmount: '182', feeAmount: '0' }
              ]
            : [{ categoryId: 'cat-1', grossAmount: '5500', discountAmount: '0', feeAmount: '0' }],
          cardPoints: '455',
          includeInCardPerformance: false,
          transactionDate: '2026-12-16',
          budgetMonth: '2026-12'
        })
      )
    );

    expect(await screen.findByText('저장 완료 1건')).toBeTruthy();
    expect(screen.getAllByText(/AI는 실수할 수 있어요/)).toHaveLength(1);
    expect(screen.getByText('12.16')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /초안 검토 및 저장|저장 내역 보기/ })).toBeNull();
  });

  it.each(['나머지는 전부 가족의 현금으로 해줘', '미확정 항목 제외해줘', '전체 선택해줘'])('검토 중 %s 명령은 AI 재호출 없이 이전 설정을 보존한다', async (command) => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    const accounts = ['me', 'family'].map((id) => ({ id, ownerMemberId: id, name: '현금', status: 'active', kind: 'asset' }));
    get.mockResolvedValue({
      data: {
        accounts,
        cards: [],
        categories: [],
        members: [],
        profiles: [
          { id: 'me', name: '본인' },
          { id: 'family', name: '가족' }
        ],
        credits: { totalAvailable: 100 }
      }
    });
    const item = {
      id: 'one',
      kind: 'expense',
      title: '상점',
      date: '2026-11-01',
      amount: 5000,
      memberName: '본인',
      memberId: 'me',
      selected: true,
      installmentMonths: 3,
      installmentRound: 2,
      recoveries: [{ memberName: '친구', amount: 1500, receivedAmount: 0 }]
    };
    const drafts = [item, { ...item, id: 'two', title: '다른 상점', assetId: 'me', selected: false }];
    const ledgerId = 'direct-' + command;
    const key = 'miriondon-ai-chat:' + ledgerId;
    window.sessionStorage.setItem(key, JSON.stringify([{ id: 'reply', role: 'assistant', content: '검토', drafts }]));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId={ledgerId} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(await screen.findByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: command } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    await waitFor(() =>
      expect(JSON.parse(window.sessionStorage.getItem(key)!)[0].drafts).toMatchObject([
        { ...item, selected: !command.startsWith('미확정'), ...(command.startsWith('나머지') ? { assetId: 'family' } : {}) },
        { assetId: 'me', selected: command.startsWith('전체') }
      ])
    );
    expect(post).not.toHaveBeenCalled();
  });
  it('긴 초안은 미확정 행만 전달하고 마지막 행의 결제수단만 바꾼다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 100 } } });
    const drafts = Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      sourceRowId: 'row-' + i,
      kind: 'expense',
      title: '거래처' + i,
      date: '2026-12-01',
      amount: 3000,
      memberId: 'mother',
      memberName: '가족',
      selected: true,
      installmentMonths: 3,
      installmentRound: 2,
      recoveries: [{ amount: 1000, memberName: '친구' }]
    }));
    const key = 'miriondon-ai-chat:follow-up';
    window.sessionStorage.setItem(key, JSON.stringify([{ id: 'old', role: 'assistant', content: '검토', drafts }]));
    post.mockResolvedValue({ data: { reply: '변경 준비', drafts: [{ kind: 'expense', sourceRowId: 'row-49', id: 'new', cardId: 'card', title: '거래처49', paymentMethodName: '카드' }] } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="follow-up" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(await screen.findByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '거래처49 카드로 변경' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    await screen.findByText('변경 준비');
    const messages = post.mock.calls[0]![1].messages;
    expect(messages.every((m: { content: string }) => m.content.length <= 2000)).toBe(true);
    expect(JSON.stringify(messages)).toContain('row-49');
    const updated = JSON.parse(window.sessionStorage.getItem(key)!).at(-1).drafts;
    expect(updated).toHaveLength(50);
    expect(updated[49]).toMatchObject({ ...drafts[49], cardId: 'card' });
  });
  it('검토창 요청은 재질문 없이 열고 준비된 일반 지출만 저장한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockResolvedValue({ data: { cards: [], accounts: [], categories: [], members: [], profiles: [], credits: { totalAvailable: 100 } } });
    const ready = { id: 'ready', kind: 'expense', title: '간식', date: '2026-11-20', selected: true, amount: 5000, assetId: 'cash', memberId: 'person', categoryId: 'cat' };
    const drafts = [
      ready,
      { ...ready, id: 'other', title: '할부', installmentMonths: 4, installmentRound: 3, installmentPrincipal: 5000, recoveries: [{ memberName: '가족', amount: 5000, receivedAmount: 0 }] }
    ];
    window.sessionStorage.setItem('miriondon-ai-chat:partial', JSON.stringify([{ id: 'reply', role: 'assistant', content: '초안', drafts }]));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="partial" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(await screen.findByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '검토창 띄워주면 내가 선택하면 되잖아.' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    expect(await screen.findByText('1/N 정산 1명 확인')).toBeTruthy();
    expect(screen.getByText(/3\/4회차/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    post.mockResolvedValueOnce({ data: {} });
    fireEvent.click(screen.getByRole('button', { name: '저장 가능 1건만 저장' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]?.[1]).toMatchObject({ merchant: '간식' });
  });

  it('실적 기준이 정해진 할인 거래 여러 건을 목록에서 자동 배분된 금액으로 저장한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockResolvedValue({ data: { cards: [], accounts: [], categories: [], members: [], profiles: [], credits: { totalAvailable: 100 } } });
    const cases = [
      { name: '소수점 나머지가 큰 분류 우선', amounts: [7000, 3000], total: 2, expected: [1, 1] },
      { name: '나머지 동률이면 승인액이 큰 분류 우선', amounts: [1000, 3000], total: 2, expected: [0, 2] },
      { name: '나머지와 승인액이 같으면 첫 분류 우선', amounts: [2000, 2000], total: 1, expected: [1, 0] }
    ];
    const rows = cases.map(({ name: title, amounts, total, expected }) => ({
      id: title,
      kind: 'expense',
      title,
      date: '2026-12-01',
      selected: true,
      memberId: 'member',
      cardId: 'card-1',
      hasPerformanceCondition: true,
      includeInCardPerformance: true,
      discountPerformanceRule: 'actual_paid',
      amount: amounts.reduce((sum, amount) => sum + amount, 0),
      cardDiscount: total,
      splits: [
        { categoryId: 'food', categoryName: '식비', amount: amounts[0], discount: expected[0] },
        { categoryId: 'home', categoryName: '생활용품', amount: amounts[1], discount: expected[1] }
      ]
    }));
    window.sessionStorage.setItem('miriondon-ai-chat:discount', JSON.stringify([{ id: 'reply', role: 'assistant', content: '초안', drafts: rows }]));
    post.mockResolvedValue({ data: {} });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="discount" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장 완료 3건')).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(rows.length);
    for (const row of rows) {
      const saved = post.mock.calls.find(([, payload]) => payload.merchant === row.title)?.[1];
      expect(saved).toMatchObject({
        approvedAmount: String(row.amount),
        cardDiscount: String(row.cardDiscount),
        discountPerformanceRule: 'actual_paid',
        splits: row.splits.map((split) => ({
          categoryId: split.categoryId,
          grossAmount: String(split.amount),
          discountAmount: String(split.discount)
        }))
      });
    }
  });

  it('할부 회차 확인은 가맹점 옆 배지로 표시하고 선불금은 목록에서 숨긴다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockResolvedValue({ data: { cards: [], accounts: [], categories: [], members: [], profiles: [], credits: { totalAvailable: 100 } } });
    const draft = {
      id: 'test',
      kind: 'expense',
      title: '마트',
      date: '2026-11-20',
      selected: true,
      amount: 37220,
      paymentMethodName: '현대 (870*)',
      prepaidAmount: 3460,
      installmentMonths: 3,
      memo: '주류 및 식료품'
    };
    window.sessionStorage.setItem(
      'miriondon-ai-chat:receipt',
      JSON.stringify([{ id: 'receipt', role: 'assistant', content: '초안', drafts: [draft, { ...draft, id: 'other', title: '기타', selected: false }] }])
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="receipt" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
    expect(await screen.findByText('할부 확인')).toBeTruthy();
    expect(screen.getByText('결제수단 확인')).toBeTruthy();
    expect(screen.queryByText('현대 (870*)')).toBeNull();
    expect(screen.getByText('주류 및 식료품')).toBeTruthy();
    expect(screen.queryByText(/선불금·포인트|할부 회차와 납부원금|1\/3회차/)).toBeNull();
  });

  it('restores edited dates, retries only failures and shows saved rows without excluded drafts', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/expenses')
        ? { cards: [{ id: 'card-1', displayName: '카드' }], accounts: [], categories: [{ id: 'cat', name: '식비' }], members: [] }
        : { credits: { totalAvailable: 100 }, profiles: [] }
    }));
    const drafts = ['커피', '식사', '제외'].map((title, index) => ({
      id: title,
      kind: 'expense',
      title,
      date: '2026-12-01',
      amount: 5500,
      selected: index < 2,
      expenseDraft: {
        transactionDate: new Date(2026, 11, 1),
        merchant: title,
        memo: '수정 내용',
        approvedAmount: 5500,
        paymentMethodKey: 'card:card-1',
        userMemberId: 'member',
        paymentStatus: '납부 준비',
        splits: [{ categoryId: 'cat', amount: 5500 }],
        recoveries: []
      }
    }));
    window.sessionStorage.setItem('miriondon-ai-chat:restored', JSON.stringify([{ id: 'reply', role: 'assistant', content: '초안', drafts }]));
    post.mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({ data: {} });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AiChatPanel open ledgerId="restored" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
    await screen.findAllByText('식비');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText(/1건 저장에 실패했어요/);
    expect(screen.queryByRole('button', { name: /저장 완료/ })).toBeNull();
    expect(post).toHaveBeenNthCalledWith(1, '/ledgers/restored/expenses', expect.objectContaining({ transactionDate: '2026-12-01', memo: '수정 내용' }));
    fireEvent.click(screen.getAllByRole('button', { name: '닫기' })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: '실패 항목 검토 및 재시도' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(screen.queryByText('지출 내역 검토')).toBeNull());
    expect(post.mock.calls.map(([, body]) => body.merchant)).toEqual(['커피', '식사', '식사']);
    expect(screen.getByText('저장 완료 2건')).toBeTruthy();
    expect(screen.getByText('적용 안 함 1건')).toBeTruthy();
    expect(screen.queryByText(/지출.*제외/)).toBeNull();
    expect(screen.queryByRole('button', { name: /검토|저장 내역 보기/ })).toBeNull();
  });

  it('shows long-conversation credit tip banner at 10+ messages and clears chat on click', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 80 } } });
    const longHistory = Array.from({ length: 10 }, (_, idx) => ({
      id: `m-${idx}`,
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content: `메시지 ${idx + 1}`
    }));
    window.sessionStorage.setItem('miriondon-ai-chat:ledger-long', JSON.stringify(longHistory));

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-long" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(await screen.findByText('대화가 길어지면 크레딧 소모가 늘어날 수 있어요.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '새 대화 시작' }));
    expect(screen.queryByText('대화가 길어지면 크레딧 소모가 늘어날 수 있어요.')).toBeNull();
    expect(screen.queryByText('메시지 1')).toBeNull();
  });

  it('계좌 답변과 파일 재시도에는 최초 등록 목적을 유지하고 완료 후 첨부를 해제한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 90 } } });
    post
      .mockResolvedValueOnce({ data: { reply: '어느 계좌인가요?', needsInput: true } })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ data: { reply: '검토 완료' } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-followup" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    const file = new File(['sheet'], '고정지출.xlsx');
    const attach = () => fireEvent.change(screen.getByLabelText('첨부 파일 선택'), { target: { files: [file] } });
    const type = (value: string) => fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value } });
    const send = () => fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    const intent = '이거 고정지출로 등록할거야. 검토해줘';
    attach();
    await screen.findByText(file.name);
    type(intent);
    send();
    await screen.findByText('어느 계좌인가요?');
    type('M-able통장은 KB CMA 지출과 같아.');
    expect(screen.getByText('이전 첨부 사용')).toBeTruthy();
    send();
    await screen.findByText(/꿀이의 답변을 받지 못했어요/);
    const body = post.mock.calls[1]?.[1] as FormData;
    expect(body.getAll('files')).toHaveLength(1);
    expect(JSON.parse(String(body.get('payload'))).messages.at(-1).content).toContain('KB CMA 지출');
    attach();
    await waitFor(() => expect(screen.getByRole('button', { name: '메시지 보내기' }).hasAttribute('disabled')).toBe(false));
    send();
    await screen.findByText('검토 완료');
    expect(JSON.parse(String(post.mock.calls[2]?.[1].get('payload'))).messages.at(-1).content).toBe(intent);
    type('이번 달 예산은?');
    expect(screen.queryByText('이전 첨부 사용')).toBeNull();
  });

  it('attaches files via input/drop and posts multipart FormData to /ai/chat-with-files', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    get.mockResolvedValue({ data: { credits: { totalAvailable: 90 } } });
    post.mockResolvedValue({
      data: { reply: '영수증에서 1건을 추출했어요.', navigation: null, creditsUsed: 3, remainingCredits: 87 }
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-files" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    const fileInput = screen.getByLabelText('첨부 파일 선택') as HTMLInputElement;
    expect(fileInput.hasAttribute('capture')).toBe(false);

    const receipt = new File(['dummy-png'], 'receipt.png', { type: 'image/png' });
    const createObjectURL = vi.fn(() => 'blob:receipt-preview');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    fireEvent.change(fileInput, { target: { files: [receipt] } });

    expect(await screen.findByText('receipt.png')).toBeTruthy();
    const previewImg = screen.getByAltText('receipt.png') as HTMLImageElement;
    expect(previewImg.src).toContain('blob:receipt-preview');
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/ledgers/ledger-files/ai/chat-with-files', expect.any(FormData), expect.objectContaining({ errorNotice: 'handled' })));
    expect(await screen.findByText('영수증에서 1건을 추출했어요.')).toBeTruthy();
  });

  const mockCardExpenses = (loading?: Promise<void>) => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    get.mockImplementation(async (url: string) => {
      if (url.endsWith('/assets/state')) return Promise.resolve({ data: [] });
      if (url.endsWith('/plan')) return Promise.resolve({ data: { credits: { totalAvailable: 90 } } });
      if (url.endsWith('/expenses')) {
        await loading;
        return Promise.resolve({
          data: {
            categories: [{ id: 'cat-1', name: '식비', status: 'active' }],
            cards: [
              {
                id: 'card-1',
                hasPerformanceCondition: false,
                displayName: '현대카드 MM',
                lastFour: '1234',
                cardType: 'credit',
                ownerMemberId: 'mem-1',
                paymentAssetId: 'asset-1',
                fundingAssetId: 'asset-1'
              }
            ],
            accounts: [],
            members: [{ id: 'mem-1', name: '한민구', role: 'owner', status: 'joined' }],
            taxRecordingEnabled: false,
            expenses: ['occ-1', 'occ-2'].map((id) => ({
              id,
              expenseId: 'expense-1',
              version: '7',
              cardId: 'card-1',
              userMemberId: 'mem-1',
              merchant: '스타벅스',
              approvedAmount: '5500',
              cardDiscount: '500',
              cardPoints: null,
              transactionDate: '2026-12-16',
              budgetMonth: '2026-12',
              status: 'needs_preparation',
              sourceKind: 'manual',
              installmentNo: null,
              splits: [{ id: 'split', categoryId: 'cat-1', grossAmount: '5500', discountAmount: '500', feeAmount: '0' }],
              recoveries: [],
              installmentFee: '0',
              memo: '기존 메모'
            }))
          }
        });
      }
      return Promise.resolve({ data: { profiles: [{ id: 'mem-1', name: '한민구' }] } });
    });
  };

  it('결제수단 로딩 중 선택한 신규 거래는 조회 후 적립값과 함께 열리고 저장된다', async () => {
    let release!: () => void;
    mockCardExpenses(
      new Promise<void>((resolve) => {
        release = resolve;
      })
    );
    const drafts = [1300, 3286].map((cardPoints, i) => ({
      id: 'x' + i,
      kind: 'expense',
      title: '결제' + i,
      date: '2026-12-04',
      amount: 13000,
      cardPoints,
      cardId: 'card-1',
      paymentMethodName: '현대카드 MM',
      memberId: 'mem-1',
      categoryId: 'cat-1',
      categoryName: '식비',
      status: 'pending',
      hasPerformanceCondition: false,
      includeInCardPerformance: false,
      missingFields: []
    }));
    post.mockResolvedValueOnce({ data: { reply: '신규 등록', drafts } }).mockResolvedValue({ data: { occurrenceId: 'new', adjustedAccounts: [] } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-points" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '적립 포함 등록해줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));

    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
    fireEvent.click(await screen.findByRole('button', { name: /식비.*결제0/ }));
    expect(screen.getByText('결제수단을 불러오고 있어요.')).toBeTruthy();
    expect((screen.getByRole('button', { name: '저장' }) as HTMLButtonElement).disabled).toBe(true);
    release();
    expect(await screen.findByDisplayValue('1,300')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() => expect(post.mock.calls.slice(1).map((c) => c[1].cardPoints)).toEqual(['1300', '3286']));
  });

  it('여러 건의 적립 수정에서 입력값을 표시하고 다시 적용해도 원본 지출을 수정한다', async () => {
    mockCardExpenses();
    post.mockResolvedValue({
      data: {
        reply: '적립 수정',
        actions: ['1300', '3286'].map((value, i) => ({ kind: 'expenseEdit', field: 'cardPoints', mode: 'set', value, targetId: 'occ-' + (i + 1), month: '2026-12', label: '지출 수정 · 스타벅스' }))
      }
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-points" ledgerName="우리집" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.change(screen.getByLabelText('AI 비서 꿀이 메시지 입력'), { target: { value: '적립 수정해줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));
    fireEvent.click(await screen.findByRole('button', { name: /지출 수정 한 번에 검토하기/ }));
    fireEvent.click((await screen.findAllByRole('button', { name: /식비.*스타벅스/ }))[0]!);
    expect(await screen.findByRole('heading', { name: '지출 수정' })).toBeTruthy();
    expect(await screen.findByDisplayValue('1,300')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('1,300'), { target: { value: '1400' } });
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    expect(patch).not.toHaveBeenCalled();
    patch.mockResolvedValue({ data: { adjustedAccounts: [] } });
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/ledgers/ledger-points/expenses/occ-1', expect.objectContaining({ version: '7', cardPoints: '1400' })));
    expect(patch).toHaveBeenCalledWith('/ledgers/ledger-points/expenses/occ-2', expect.objectContaining({ cardPoints: '3286' }));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('기존 지출 비교 후 신규 등록 없이 수정한다 (단건 %s)', async (single) => {
    mockCardExpenses();
    post.mockResolvedValue({
      data: {
        reply: '스타벅스 5,500원 초안을 추출했어요.',
        navigation: null,
        creditsUsed: 2,
        remainingCredits: 88,
        drafts: [
          ...(single
            ? []
            : [
                {
                  id: 'exact',
                  kind: 'expense',
                  autoExcluded: true,
                  title: '편의점',
                  date: '2026-12-15',
                  amount: 3000,
                  missingFields: ['category'],
                  duplicateCandidates: [{ id: 'occ-2', title: '편의점', amount: 3000, date: '2026-12-15' }]
                }
              ]),
          {
            id: 'dup-1',
            cardPoints: 105,
            prepaidAmount: 3460,
            prepaidReceiptType: '소득공제용',
            prepaidReceiptAmount: 2000,
            kind: 'expense',
            date: '2026-12-16',
            title: '스타벅스',
            amount: 5500,
            categoryId: 'cat-1',
            categoryName: '식비',
            cardId: 'card-1',
            assetId: null,
            paymentMethodName: '현대카드 MM',
            memberId: 'mem-1',
            memberName: '한민구',
            memo: null,
            status: 'needs_preparation',
            incomeType: null,
            payer: null,
            installmentMonths: null,
            missingFields: ['duplicate'],
            duplicateCandidates: [{ id: 'occ-1', date: '2026-12-16', title: '스타벅스', amount: 5500, paymentMethodName: '현대카드 MM', categoryName: '식비' }]
          }
        ]
      }
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AiChatPanel open ledgerId="ledger-dup" ledgerName="우리집 가계부" onClose={vi.fn()} />
      </QueryClientProvider>
    );

    const textarea = screen.getByLabelText('AI 비서 꿀이 메시지 입력');
    fireEvent.change(textarea, { target: { value: '스타벅스 5500원 등록해줘' } });
    fireEvent.click(screen.getByRole('button', { name: '메시지 보내기' }));

    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
    if (!single) {
      expect(await screen.findByRole('button', { name: '확인 필요 1건' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '적용 안 함 1건' })).toBeTruthy();
      const saveBtn = screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
      expect(saveBtn.disabled).toBe(false);
      fireEvent.click(saveBtn);
      await waitFor(() => expect(showValidationAlert).toHaveBeenCalledWith(['[스타벅스] 중복 내역 여부 확인'], '확인 필요한 항목이 있어 저장할 수 없어요'));
      fireEvent.click(screen.getByRole('button', { name: '중복 의심 일괄 제외' }));
      fireEvent.click(screen.getByRole('button', { name: '적용 안 함 2건' }));
      fireEvent.click(screen.getByRole('switch', { name: '스타벅스 적용' }));
      fireEvent.click(await screen.findByRole('button', { name: /식비.*스타벅스/ }));
    }
    expect(await screen.findByText('기존 지출과 비교')).toBeTruthy();
    expect(await screen.findByText('5,000원')).toBeTruthy();
    expect(screen.getAllByText('정보 없음').length).toBeGreaterThan(0);
    const edit = screen.getByRole('button', { name: '기존 내역 수정' });
    await waitFor(() => expect(edit.hasAttribute('disabled')).toBe(false));
    fireEvent.click(edit);
    expect(await screen.findByText('지출 수정')).toBeTruthy();
    expect(screen.getByDisplayValue('기존 메모')).toBeTruthy();
    const taxToggle = screen.getByRole('button', { name: /세무 정보/ });
    if (taxToggle.getAttribute('aria-expanded') === 'false') fireEvent.click(taxToggle);
    expect(screen.getByLabelText('선불금 발급 금액')).toBeTruthy();
    expect(screen.getByDisplayValue('5,500')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('기존 메모'), { target: { value: '수정한 메모' } });
    patch.mockResolvedValue({ data: { occurrenceId: 'occ-1', adjustedAccounts: [] } });
    if (!single) {
      fireEvent.click(screen.getByRole('button', { name: '적용' }));
      expect(await screen.findByText('기존 지출 수정 예정')).toBeTruthy();
      expect(patch).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /저장 완료/ })).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith(
        '/ledgers/ledger-dup/expenses/occ-1',
        expect.objectContaining({
          version: '7',
          cardDiscount: '500',
          cardPoints: '105',
          prepaidAmount: '3460',
          prepaidReceiptType: '소득공제용',
          prepaidReceiptAmount: '2000',
          approvedAmount: '5500',
          memo: '수정한 메모'
        })
      )
    );
    expect(await screen.findByText('저장 완료 1건')).toBeTruthy();
    expect(patch).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });
  const reviewBatch = async (ledgerId: string, drafts: object[], rules: object[] = [], importMode = false) => {
    Element.prototype.scrollIntoView = vi.fn();
    stubMatchMedia();
    const account = { id: 'bank', name: '급여계좌', subtype: 'bank_account', ownerMemberId: 'me', status: 'active', inactive: false };
    const members = [{ id: 'me', name: '나', ...(ledgerId === 'payroll-false' ? { taxProfile: { isWorker: true, isBusiness: false, businesses: [] } } : {}) }];
    const existing = {
      id: 'original',
      ownerMemberId: 'me',
      assetId: 'bank',
      incomeType: 'other_receipt',
      title: '기존급여',
      payer: '회사',
      paymentDate: '2026-11-30',
      budgetMonth: '2026-12',
      attributionMonth: '2026-12',
      status: 'pending',
      version: 'v1',
      payments: [{ id: 'line', label: '급여', amount: '3000', itemType: 'payment', templateCode: null, taxClass: null }],
      deductions: []
    };
    get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/assets/state')
        ? [{ id: 'bank', balance: '10000', version: '7' }]
        : url.endsWith('/settings')
          ? {
              ledger: { id: ledgerId, memberId: 'me', taxEnabled: false },
              members,
              outsiders: [],
              categories: [{ id: 'cat', name: '통신비', status: 'active' }],
              cards: [],
              assets: [account],
              recurringRules: rules
            }
          : url.endsWith('/settlement/months')
            ? { createdMonthKeys: ['2026-12'] }
            : url.endsWith('/expenses')
              ? { cards: [], accounts: [{ ...account, valuationMode: 'manual' }], categories: [{ id: 'cat', name: '통신비', status: 'active' }], members, expenses: [], taxRecordingEnabled: false }
              : url.endsWith('/incomes')
                ? { role: 'owner', incomes: [existing], depositAccounts: [account], members, relatedAssets: [], taxRecordingEnabled: ledgerId === 'payroll-false' }
                : { credits: { totalAvailable: 80 }, profiles: members, assets: [] }
    }));
    post.mockResolvedValue({ data: { ok: true, adjustedAccounts: [], occurrenceId: 'new-expense' } });
    patch.mockResolvedValue({ data: { ok: true } });
    window.sessionStorage.setItem(
      'miriondon-ai-chat:' + ledgerId,
      JSON.stringify([
        {
          id: 'reply',
          role: 'assistant',
          content: '초안',
          ...(importMode ? { importJob: { id: 'job', status: 'review', completed: drafts.length, total: drafts.length } } : {}),
          drafts: drafts.map((d, i) => ({ id: String(i), selected: true, memberId: 'me', assetId: 'bank', date: '2026-11-30', amount: 3000, status: 'pending', ...d }))
        }
      ])
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AiChatPanel open ledgerId={ledgerId} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '초안 검토 및 저장' }));
  };
  const recurring = { day: 31, monthOffset: 0 };
  const income = { kind: 'income', title: '월급', payer: '회사', incomeType: 'other_receipt' };
  const expense = { kind: 'expense', title: '통신료', payer: '통신사', categoryId: 'cat', recurring };
  it('정보가 빠진 고정 지출 한 건도 검토 목록 없이 입력폼에서 보완한다', async () => {
    await reviewBatch('fixed-single', [{ ...expense, title: 'OpenAI', payer: 'OpenAI', categoryId: null, assetId: null, amount: null, recurring: { ...recurring, day: null } }]);
    await screen.findByText('고정 지출 추가');
    expect(screen.queryByRole('list', { name: '등록 진행 상황' })).toBeNull();
    expect(screen.queryByRole('button', { name: '건너뛰기' })).toBeNull();
    expect(screen.queryByText('고정 지출 검토')).toBeNull();
    expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '적용' })).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
  it('고정 지출 다건에서 누락된 필드를 각각 표시한다', async () => {
    await reviewBatch('fields', [{ ...expense, title: 'OpenAI', categoryId: null, assetId: null, amount: null, recurring: { ...recurring, day: null } }, expense]);
    await screen.findByText('분류 확인');
    for (const label of ['예정일 확인', '지출 금액 확인', '결제 수단 확인']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText('규칙 확인')).toBeNull();
  });
  it('고정 지출·수입을 별도 단계로 저장하며 시작월과 말일, 익월 예산 및 지급·공제를 보존한다', async () => {
    await reviewBatch('batch', [
      expense,
      {
        ...income,
        recurring: { ...recurring, monthOffset: 1 },
        incomeItems: [
          { itemType: 'payment', label: '급여', amount: 3300, taxClass: null },
          { itemType: 'deduction', label: '세금', amount: 300, taxClass: null }
        ]
      }
    ]);
    await screen.findByText('고정 지출 추가');
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('listitem', { name: /^2\/2단계 · 고정 수입 ·/, current: 'step' });
    expect(post).toHaveBeenCalledTimes(1);
    await screen.findByText('고정 수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 2건');
    expect(post).toHaveBeenNthCalledWith(1, '/ledgers/batch/recurring-rules', expect.objectContaining({ kind: 'expense', day: 31, amount: '3000' }));
    expect(post).toHaveBeenNthCalledWith(
      2,
      '/ledgers/batch/recurring-rules',
      expect.objectContaining({
        kind: 'income',
        monthOffset: 1,
        items: expect.arrayContaining([expect.objectContaining({ amount: '3300' }), expect.objectContaining({ itemType: 'deduction', amount: '300' })])
      })
    );
    expect(post.mock.calls[1]![1]).not.toHaveProperty('applyToExistingMonths');
  });
  it('단건 고정 규칙은 기존 규칙과 먼저 비교하고 수정 폼에서 바로 저장한다', async () => {
    await reviewBatch('rules', [expense], [{ ...expense, ...recurring, id: 'rule', assetId: 'bank', ownerMemberId: 'me', amount: '2500', items: [], version: 'v2', status: 'paused' }]);

    await screen.findByText('기존 고정 지출과 비교');
    fireEvent.click(screen.getByRole('button', { name: '기존 내역 수정' }));
    fireEvent.change(await screen.findByDisplayValue('통신료'), { target: { value: '휴대전화' } });

    expect(patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    expect(patch).toHaveBeenCalledWith('/ledgers/rules/recurring-rules/rule', expect.objectContaining({ version: 'v2', title: '휴대전화', status: 'paused' }));
    expect(post).not.toHaveBeenCalled();
  });
  it('수입 중복 후보의 예산월로 조회하고 제외 후 복원해 기존 수입을 수정한다', async () => {
    await reviewBatch('inc', [
      { ...income, title: '다른 건', selected: false },
      { ...income, duplicateCandidates: [{ id: 'original', title: '기존급여', date: '2026-11-30', budgetMonth: '2026-12', amount: 3000 }] }
    ]);
    fireEvent.click(screen.getByRole('button', { name: '중복 의심 일괄 제외' }));
    fireEvent.click(screen.getByRole('button', { name: '적용 안 함 2건' }));
    fireEvent.click(screen.getByRole('switch', { name: '월급 적용' }));
    fireEvent.click(screen.getByRole('button', { name: /월급/ }));
    await screen.findByText('기존 수입과 비교');
    const edit = screen.getByRole('button', { name: '기존 내역 수정' });
    await waitFor(() => expect(edit.hasAttribute('disabled')).toBe(false));
    expect(get).toHaveBeenCalledWith('/ledgers/inc/incomes', { params: { year: 2026, month: 12 } });
    fireEvent.click(edit);
    fireEvent.change(await screen.findByDisplayValue('기존급여'), { target: { value: '추가급여' } });
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    await screen.findByText('기존 수입 수정 예정');
    expect(patch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    expect(patch).toHaveBeenCalledWith('/ledgers/inc/incomes/original', expect.objectContaining({ version: 'v1', title: '추가급여' }));
    expect(post).not.toHaveBeenCalled();
  });

  it('예정일이 빠진 고정 거래를 선택 해제한 뒤 실패한 항목만 재시도한다', async () => {
    await reviewBatch('retry-fixed', [
      { ...expense, recurring: { ...recurring, day: null } },
      { ...expense, title: '인터넷' },
      { ...expense, title: '관리비' },
      { ...income, recurring }
    ]);
    await screen.findByRole('button', { name: '저장 가능 2건' });
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(showValidationAlert).toHaveBeenCalled());
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('switch', { name: '통신료 적용' }));
    post.mockResolvedValueOnce({ data: { ok: true } }).mockRejectedValueOnce(new Error('failed'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText(/1건 저장에 실패했어요/);
    await screen.findByRole('button', { name: '저장 가능 1건' });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('listitem', { name: /^2\/2단계 · 고정 수입 ·/, current: 'step' });
    await screen.findByText('고정 수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 3건');
    expect(post.mock.calls.map(([, body]) => body.title)).toEqual(['인터넷', '관리비', '관리비', '월급']);
  });

  const payroll = {
    ...income,
    incomeType: 'employment',
    amount: 6905834,
    incomeItems: [
      { itemType: 'payment', label: '기본급', amount: 4825235, taxClass: 'taxable' },
      { itemType: 'payment', label: '식대', amount: 200000, taxClass: 'taxable' },
      { itemType: 'payment', label: '연장근로', amount: 1580599, taxClass: 'taxable' },
      { itemType: 'payment', label: '시간외 근무수당', amount: 100000, taxClass: null },
      { itemType: 'payment', label: '야간 수당', amount: 120000, taxClass: null },
      { itemType: 'payment', label: '휴일 근무 수당', amount: 80000, taxClass: null },
      { itemType: 'payment', label: '부모님 용돈', amount: 100000, taxClass: null },
      { itemType: 'deduction', label: '건강 보험', amount: 100000, taxClass: null }
    ]
  };
  it.each([false, true])('명세가 누락된 급여의 실수령액을 기본급으로 채우지 않는다 (고정 %s)', async (fixed) => {
    await reviewBatch('empty-pay-' + fixed, [{ ...income, incomeType: 'employment', amount: 1711510, reviewNote: '명세서 항목을 확인해 주세요.', ...(fixed ? { recurring } : {}) }]);
    expect(((await screen.findByLabelText('수입 금액')) as HTMLInputElement).value).toBe('');
    expect(screen.getByText('명세서 항목을 확인해 주세요.')).toBeTruthy();
  });
  it.each([false, true])('일반·고정 수입에서 음수 지급액을 유지해 저장한다 (고정 %s)', async (fixed) => {
    await reviewBatch('signed-' + fixed, [
      {
        ...income,
        incomeType: 'employment',
        amount: 1711510,
        ...(fixed ? { recurring } : {}),
        incomeItems: [
          { itemType: 'payment', label: '기본급', amount: 2160000, taxClass: 'taxable' },
          { itemType: 'payment', label: '식대', amount: 200000, taxClass: null },
          { itemType: 'payment', label: '차량유지비', amount: 200000, taxClass: null },
          { itemType: 'payment', label: '기타', amount: -640000, taxClass: 'taxable' },
          { itemType: 'deduction', label: '국민연금', amount: 133000, taxClass: null },
          { itemType: 'deduction', label: '건강보험', amount: 54640, taxClass: null },
          { itemType: 'deduction', label: '고용보험', amount: 13680, taxClass: null },
          { itemType: 'deduction', label: '장기요양보험료', amount: 7170, taxClass: null }
        ]
      }
    ]);
    await screen.findByDisplayValue('-640,000');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    const items = post.mock.calls[0]![1].items;
    expect(items).toContainEqual(expect.objectContaining({ itemType: 'payment', label: '기타', amount: '-640000' }));
    expect(items.reduce((sum: number, i: { itemType: string; amount: string }) => sum + (i.itemType === 'payment' ? 1 : -1) * Number(i.amount), 0)).toBe(1711510);
  });
  it.each([false, true])('AI 수입의 기본 항목은 이름을 고정하고 추가 항목에만 삭제 버튼을 표시한다 (고정 수입 %s)', async (fixed) => {
    await reviewBatch('payroll-' + fixed, [{ ...payroll, ...(fixed ? { recurring } : {}) }]);
    if (fixed) {
      await screen.findByText('고정 수입 추가');
    } else {
      await screen.findByText('수입 추가');
      expect(screen.queryByText('수입 내역 검토')).toBeNull();
    }
    await screen.findByText('기본급');
    for (const label of ['기본급', '추가근로수당', '식대', '상여금', '자가운전보조금']) {
      expect(screen.getByLabelText(label + ' 금액')).toBeTruthy();
      expect(screen.queryByDisplayValue(label)).toBeNull();
      expect(screen.queryByLabelText(label + ' 삭제')).toBeNull();
    }
    if (!fixed) {
      expect(screen.getByText('건강보험료')).toBeTruthy();
      expect(screen.queryByLabelText('건강보험료 삭제')).toBeNull();
      expect(screen.getByLabelText('부모님 용돈 과세 구분')).toBeTruthy();
    }
    expect(screen.queryByLabelText('연장근로 삭제')).toBeNull();
    expect(screen.getByLabelText('부모님 용돈 삭제')).toBeTruthy();
    expect(screen.queryByLabelText('식대 과세 구분')).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
  it('일괄 저장에도 일반·고정 수입의 기본 항목 코드와 과세 구분을 적용한다', async () => {
    await reviewBatch('payroll-save', [payroll, { ...payroll, recurring }]);
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('listitem', { name: /^2\/2단계 · 고정 수입 ·/, current: 'step' });
    await screen.findByText('고정 수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 2건');
    for (const [, body] of post.mock.calls) {
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ templateCode: 'base-pay', label: '기본급', amount: '4825235' }),
          expect.objectContaining({ templateCode: 'meal-nontaxable', label: '식대', taxClass: 'non_taxable', amount: '200000' }),
          expect.objectContaining({ templateCode: 'health-insurance', label: '건강보험료', amount: '100000' }),
          expect.objectContaining({ templateCode: 'overtime-pay', label: '추가근로수당', amount: '1880599' })
        ])
      );
    }
  });

  it('단건 수입은 폼에서 저장하고 잔액 확인 후 목록 없이 등록한다', async () => {
    await reviewBatch('single-income', [{ ...income, status: 'received' }]);
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('자산 현황에 어떻게 반영할까요?');
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    expect(post).toHaveBeenCalledWith('/ledgers/single-income/incomes', expect.objectContaining({ reflectAccountBalance: true, balanceAccountVersion: '7' }));
  });
  it('다건은 적용에서는 묻지 않고 최종 저장에서 선택한 입금 완료 건만 잔액에 반영한다', async () => {
    await reviewBatch('many-income', [
      { ...income, status: 'received' },
      { ...income, title: '보너스', status: 'received' },
      { ...income, title: '수당', status: 'received' },
      { ...income, title: '예정' }
    ]);
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: /월급/ }));
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    await waitFor(() => expect(screen.queryByText('수입 추가')).toBeNull());
    expect(screen.queryByText('자산 현황에 어떻게 반영할까요?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('동일 계좌 합산 예상 잔액');
    // 전체 선택과 별개로 입금 완료된 월급·보너스·수당만 개별 반영 대상이다.
    const itemCheckbox = { name: '계좌 잔액에 바로 반영' };
    expect(screen.getByRole('checkbox', { name: '계좌 전체 선택' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox', itemCheckbox)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const [salary, bonus, allowance] = await screen.findAllByRole('checkbox', itemCheckbox);
    fireEvent.click(bonus!);
    expect([salary, bonus, allowance].map((item) => item!.getAttribute('aria-checked'))).toEqual(['true', 'false', 'true']);
    post.mockResolvedValueOnce({ data: { adjustedAccount: { id: 'bank', balance: '13000', version: '8' } } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 4건');
    expect(post.mock.calls.map(([, body]) => [body.title, body.reflectAccountBalance, body.balanceAccountVersion])).toEqual([
      ['월급', true, '7'],
      ['보너스', undefined, undefined],
      ['수당', true, '8'],
      ['예정', undefined, undefined]
    ]);
  });

  it('단건 수입 중복은 비교에서 기존 내역을 고른 뒤 수정 폼에서 바로 저장한다', async () => {
    await reviewBatch('single-dup', [{ ...income, duplicateCandidates: [{ id: 'original', title: '기존급여', date: '2026-11-30', budgetMonth: '2026-12', amount: 3000 }] }]);
    await screen.findByText('기존 수입과 비교');
    const edit = screen.getByRole('button', { name: '기존 내역 수정' });
    await waitFor(() => expect(edit.hasAttribute('disabled')).toBe(false));
    fireEvent.click(edit);
    fireEvent.change(await screen.findByDisplayValue('기존급여'), { target: { value: '수정급여' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    expect(patch).toHaveBeenCalledWith('/ledgers/single-dup/incomes/original', expect.objectContaining({ title: '수정급여', version: 'v1' }));
    expect(post).not.toHaveBeenCalled();
  });

  it('거래 1,000건을 50건씩 검토하고 전체를 일괄 저장한다', async () => {
    const drafts = Array.from({ length: 1000 }, (_, i) => ({ ...expense, title: '거래' + i, recurring: undefined, status: 'needs_preparation' }));
    await reviewBatch('bulk', drafts, [], true);
    expect(await screen.findByRole('button', { name: '저장 가능 1000건' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음 50건 보기' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(20));
    expect(post.mock.calls.every(([url, body]) => url === '/ledgers/bulk/expenses/import' && body.items.length === 50)).toBe(true);
    expect(new Set(post.mock.calls.flatMap(([, body]) => body.items.map((item: { id: string }) => item.id))).size).toBe(1000);
    expect(await screen.findByText('저장 완료 1000건')).toBeTruthy();
  });

  it('떨어진 지출은 함께 저장하고 단건 수입에서 닫아도 완료한 지출은 다시 열지 않는다', async () => {
    const normal = { ...expense, recurring: undefined, status: 'needs_preparation' };
    await reviewBatch('mixed', [normal, { ...income, status: 'received' }, { ...normal, title: '인터넷' }, expense, { ...expense, title: '구독' }]);
    await screen.findByRole('listitem', { name: /^1\/3단계 · 지출 ·/, current: 'step' });
    expect(screen.getByRole('button', { name: '저장 가능 2건' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: '월급 적용' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('listitem', { name: /^2\/3단계 · 수입 ·/, current: 'step' });
    expect(screen.getByRole('listitem', { name: '1/3단계 · 지출 · 2건 · 저장 완료' })).toBeTruthy();
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/ledgers/mixed/expenses', '/ledgers/mixed/expenses']);
    fireEvent.click(screen.getAllByRole('button', { name: '닫기' })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: '2/3 수입 이어서 검토' }));
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('자산 현황에 어떻게 반영할까요?');
    expect(post).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('listitem', { name: /^3\/3단계 · 고정 지출 ·/, current: 'step' });
    expect(post).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole('switch', { name: '통신료 적용' }));
    fireEvent.click(screen.getByRole('switch', { name: '구독 적용' }));
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    await screen.findByText('건너뜀');
    expect(screen.queryByRole('button', { name: /이어서 검토/ })).toBeNull();
    expect(post).toHaveBeenCalledTimes(3);
  });
  it('필수 정보가 빠진 단건 수입을 건너뛰고 지출만 저장한다', async () => {
    await reviewBatch('skip-income', [
      { ...income, amount: null },
      { ...expense, recurring: undefined, status: 'needs_preparation' }
    ]);
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    await screen.findByText('지출 추가');
    expect(showValidationAlert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 1건');
    expect(screen.getByText('건너뜀 1건')).toBeTruthy();
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/ledgers/skip-income/expenses']);
  });

  it('선택된 여러 건과 단건을 모두 건너뛰면 저장 없이 검토가 종료된다', async () => {
    await reviewBatch('skip-all', [income, { ...income, title: '상여' }, { ...expense, recurring: undefined }, expense, { ...income, recurring }]);
    for (const [index, label] of ['수입', '지출', '고정 지출', '고정 수입'].entries()) {
      const progress = await screen.findByRole('list', { name: '등록 진행 상황' });
      expect(progress.children).toHaveLength(4);
      expect(progress.children[index]?.getAttribute('aria-current')).toBe('step');
      expect(progress.children[index]?.textContent).toContain(label);
      if (index > 0) expect(progress.children[index - 1]?.textContent).toContain('건너뜀');
      if (index < 3) expect(progress.children[index + 1]?.textContent).toContain('대기');
      fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    }
    await screen.findByText('건너뜀 5건');
    expect(screen.queryByRole('button', { name: /이어서 검토|초안 검토 및 저장/ })).toBeNull();
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it('일부 저장 후 건너뛰면 성공한 건을 유지하고 실패한 건만 제외한다', async () => {
    await reviewBatch('skip-failed', [expense, { ...expense, title: '인터넷' }, income]);
    await screen.findByRole('button', { name: '저장 가능 2건' });
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' }).hasAttribute('disabled')).toBe(false));
    post.mockResolvedValueOnce({ data: { ok: true } }).mockRejectedValueOnce(new Error('failed'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText(/1건 저장에 실패했어요/);
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
    await screen.findByText('저장 1건 · 건너뜀 1건');
    expect(screen.getByText('저장 완료 1건')).toBeTruthy();
    expect(screen.getByText('건너뜀 2건')).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('지출 한 건 저장 직후 다음 단건 수입 폼을 연다', async () => {
    await reviewBatch('singles', [{ ...expense, recurring: undefined, status: 'needs_preparation' }, income]);
    await screen.findByText('지출 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('수입 추가');
    expect(post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장 완료 2건');
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/ledgers/singles/expenses', '/ledgers/singles/incomes']);
  });

  it('단건 수입 저장 후 영향 월 예산이 수입과 다르면 예산 변경 안내를 띄운다', async () => {
    const confirmSpy = vi.spyOn(dialog, 'confirm').mockResolvedValue(false);
    await reviewBatch('budget-prompt', [income]);
    const originalGet = get.getMockImplementation();
    get.mockImplementation(async (url: string, config?: unknown) => {
      if (url === '/ledgers/budget-prompt/settlement/monthly') {
        return {
          data: {
            categories: [{ id: 'cat-1', name: '식비', budget: 100000, carryOver: 0, spent: 0 }]
          }
        };
      }
      return originalGet ? originalGet(url, config) : { data: {} };
    });
    post.mockResolvedValueOnce({
      data: {
        ok: true,
        id: 'inc-new',
        version: '1',
        affectedMonths: [{ month: '2026-12', netTotal: 250000 }]
      }
    });
    await screen.findByText('수입 추가');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(confirmSpy).toHaveBeenCalledWith({
        title: '예산을 변경해 주세요',
        description: '예산이 수입보다 150,000원 적어요. 바뀐 수입에 맞춰 월 예산을 조정할까요?',
        confirmText: '예산 관리',
        cancelText: '나중에'
      })
    );
    confirmSpy.mockRestore();
  });

  it('모바일에서 패널이 열리면 배경 스크롤을 잠그고 닫으면 원래 위치와 스타일을 복원한다', () => {
    const originalMatchMedia = window.matchMedia;
    const originalScrollY = window.scrollY;
    const originalScrollTo = window.scrollTo;
    const scrollToMock = vi.fn();

    Object.defineProperty(window, 'scrollY', { value: 240, configurable: true });
    Object.defineProperty(window, 'scrollTo', { value: scrollToMock, configurable: true });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const renderPanel = (open: boolean) => (
      <QueryClientProvider client={queryClient}>
        <AiChatPanel open={open} onClose={vi.fn()} ledgerId="mobile-lock" ledgerName="테스트" />
      </QueryClientProvider>
    );

    const { rerender, unmount } = render(renderPanel(true));

    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-240px');

    rerender(renderPanel(false));

    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.overflow).toBe('');
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(scrollToMock).toHaveBeenCalledWith({ top: 240, behavior: 'instant' });

    unmount();
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'scrollY', { value: originalScrollY, configurable: true });
    Object.defineProperty(window, 'scrollTo', { value: originalScrollTo, configurable: true });
  });

  it('모바일에서는 Enter 키가 개행으로 동작하고 전송하지 않는다', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AiChatPanel open onClose={vi.fn()} ledgerId="mobile-enter" ledgerName="테스트" />
      </QueryClientProvider>
    );

    const textarea = screen.getByRole('textbox', { name: 'AI 비서 꿀이 메시지 입력' });
    expect(textarea.getAttribute('enterKeyHint')).toBe('enter');
    fireEvent.change(textarea, { target: { value: '첫 줄' } });
    const notPrevented = fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(notPrevented).toBe(true);
    expect(post).not.toHaveBeenCalled();

    unmount();
    window.matchMedia = originalMatchMedia;
  });

  it('음성 녹음 완료 시 /ai/transcribe로 변환 후 바로 메시지를 전송한다', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });

    let now = 1000;
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const originalMediaRecorder = globalThis.MediaRecorder;
    class MockMediaRecorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'audio/webm;codecs=opus';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: this.mimeType }) });
        this.onstop?.();
      }
    }
    globalThis.MediaRecorder = MockMediaRecorder as unknown as typeof MediaRecorder;

    post.mockImplementation(async (url: string) => {
      if (url.endsWith('/ai/transcribe')) return { data: { text: '점심 김치찌개 9000원' } };
      return { data: { reply: '기록 초안을 만들었어요.', navigation: null, creditsUsed: 1, remainingCredits: 99 } };
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AiChatPanel open onClose={vi.fn()} ledgerId="ledger-voice" ledgerName="테스트" />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '음성 입력' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '음성 녹음 완료' })).toBeTruthy());

    now = 2500;
    fireEvent.click(screen.getByRole('button', { name: '음성 녹음 완료' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/ledgers/ledger-voice/ai/transcribe', expect.any(FormData), expect.objectContaining({ errorNotice: 'handled' })));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/ledgers/ledger-voice/ai/chat',
        expect.objectContaining({ messages: [expect.objectContaining({ role: 'user', content: '점심 김치찌개 9000원' })] }),
        expect.anything()
      )
    );
    expect(stopTrack).toHaveBeenCalled();

    unmount();
    dateNowSpy.mockRestore();
    globalThis.MediaRecorder = originalMediaRecorder;
  });
});
