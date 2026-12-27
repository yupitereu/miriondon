import { BadRequestException } from '@nestjs/common';

import type { SettlementFixedExpensesService } from './settlement-fixed-expenses.service';
import { SettlementController } from './settlement.controller';

describe('SettlementController.getAnnualFixedExpenses', () => {
  it('검증된 ledger id와 세션 키를 경량 조회 서비스에 전달한다', async () => {
    const getRules = jest.fn().mockResolvedValue({ rules: [] });
    const controller = new SettlementController(
      {} as never,
      {} as never,
      { getRules } as unknown as SettlementFixedExpensesService,
      {} as never,
      { ensureKeySecret: () => ({ raw: 'secret', issued: false }) } as never
    );
    const authenticated = { id: 'user', isDemo: false };
    const request = { authenticated, headers: { cookie: '' } } as never;
    const response = { cookie: jest.fn() } as never;

    await expect(controller.getAnnualFixedExpenses(request, '11111111-1111-4111-8111-111111111111', response)).resolves.toEqual({ rules: [] });
    expect(getRules).toHaveBeenCalledWith(authenticated, '11111111-1111-4111-8111-111111111111', 'secret');
  });

  it('잘못된 ledger id는 서비스를 호출하지 않는다', () => {
    const controller = new SettlementController({} as never, {} as never, { getRules: jest.fn() } as never, {} as never, {} as never);

    expect(() => controller.getAnnualFixedExpenses({} as never, 'invalid', {} as never)).toThrow(BadRequestException);
  });
});
