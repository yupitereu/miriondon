import { AiActionApplyService } from './ai-action-apply.service';

describe('AiActionApplyService', () => {
  it('executes category deletions before edits and creations while preserving result indices', async () => {
    const callOrder: string[] = [];
    const actions = {
      review: jest.fn().mockResolvedValue([
        { kind: 'categoryCreate', label: '분류 추가', targetId: null, month: null, value: '식품/외식', mode: null, unit: null, field: 'name', categoryType: 'consumption', defaultBudget: '0' },
        { kind: 'categoryEdit', label: '분류 수정', targetId: 'cat-1', month: null, value: '주거/통신', mode: null, unit: null, field: 'name' },
        { kind: 'categoryDelete', label: '분류 삭제', targetId: 'cat-2', month: null, value: null, mode: null, unit: null }
      ])
    };
    const settingsQuery = {
      get: jest.fn().mockResolvedValue({
        categories: [
          { id: 'cat-1', name: '주거', type: 'consumption', order: 0, status: 'active', color: 1, iconKey: 'home', defaultBudget: '500000' }
        ],
        recurringRules: []
      })
    };
    const budget = {
      deleteCategory: jest.fn().mockImplementation(async () => {
        callOrder.push('delete');
      }),
      updateCategory: jest.fn().mockImplementation(async () => {
        callOrder.push('edit');
      }),
      createCategory: jest.fn().mockImplementation(async () => {
        callOrder.push('create');
      }),
      saveDefaultBudgets: jest.fn(),
      updateRecurringRule: jest.fn()
    };
    const service = new AiActionApplyService({} as never, actions as never, settingsQuery as never, budget as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);

    const response = await service.applyBatch(
      { user: { id: 'u1' } } as never,
      'ledger-1',
      'secret',
      [
        { kind: 'categoryCreate', targetId: null, month: null, value: '식품/외식', mode: null, unit: null, field: 'name', categoryType: 'consumption', defaultBudget: '0' },
        { kind: 'categoryEdit', targetId: 'cat-1', month: null, value: '주거/통신', mode: null, unit: null, field: 'name' },
        { kind: 'categoryDelete', targetId: 'cat-2', month: null, value: null, mode: null, unit: null }
      ]
    );

    expect(callOrder).toEqual(['delete', 'edit', 'create']);
    expect(response).toEqual({
      appliedCount: 3,
      failedCount: 0,
      results: [
        { index: 0, kind: 'categoryCreate', ok: true },
        { index: 1, kind: 'categoryEdit', ok: true },
        { index: 2, kind: 'categoryDelete', ok: true }
      ]
    });
  });

  it('rejects non-batch kinds and returns review reasons without calling domain services', async () => {
    const actions = {
      review: jest.fn().mockResolvedValue([
        { kind: 'ledgerDelete', label: '가계부 삭제', targetId: null, month: null, value: null, mode: null, unit: null },
        { kind: 'categoryCreate', label: '분류 추가', targetId: null, month: null, value: '식비', mode: null, unit: null, reason: '같은 이름의 분류가 이미 있어요.' }
      ])
    };
    const budget = { createCategory: jest.fn() };
    const service = new AiActionApplyService({} as never, actions as never, {} as never, budget as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);

    const response = await service.applyBatch(
      { user: { id: 'u1' } } as never,
      'ledger-1',
      'secret',
      [
        { kind: 'ledgerDelete', targetId: null, month: null, value: null, mode: null, unit: null },
        { kind: 'categoryCreate', targetId: null, month: null, value: '식비', mode: null, unit: null }
      ]
    );

    expect(budget.createCategory).not.toHaveBeenCalled();
    expect(response.appliedCount).toBe(0);
    expect(response.failedCount).toBe(2);
    expect(response.results[0]?.message).toContain('개별 검토');
    expect(response.results[1]?.message).toContain('이미 있어요');
  });
});
