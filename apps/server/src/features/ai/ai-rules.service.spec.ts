import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { ledgerMembers, ledgers } from '../../infra/database/schema';

import { AiRulesService } from './ai-rules.service';

const auth = { user: { id: 'me' } } as never;

const fixture = (role: string) => {
  const row = { memberId: 'member', role, shared: null as Buffer | null, personal: null as Buffer | null };
  const result = Object.assign(Promise.resolve([row]), { for: () => [row] });
  const orm = {
    transaction: (run: (tx: unknown) => unknown) => run(orm),
    select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit: () => result }) }) }) }),
    update: jest.fn((table: unknown) => ({
      set: ({ aiRulesCipher }: { aiRulesCipher: Buffer | null }) => ({
        where: () => {
          if (table === ledgers) row.shared = aiRulesCipher;
          else if (table === ledgerMembers) row.personal = aiRulesCipher;
        }
      })
    }))
  };
  const keys: Buffer[] = [];
  const access = {
    resolve: jest.fn(async () => {
      const key = Buffer.alloc(32, 7);
      keys.push(key);
      return { key, nameVersion: 1 };
    })
  };
  const service = new AiRulesService({ orm } as never, new CryptoService(new ConfigService()), access as never);
  return { service, row, keys, access, orm };
};

it.each(['owner', 'admin'])('공통·개인 규칙을 암호화하고 충돌과 계정 교체를 감지한다 (%s)', async (role) => {
  const { service, row, keys } = fixture(role);
  const initial = await service.load('ledger', 'me', Buffer.alloc(32, 7));
  const input = { shared: '마트는 식비', personal: '한 줄 요약', revision: initial.rules.revision };
  await service.settings(auth, 'ledger', 'secret', input);
  expect(row.shared?.includes(input.shared)).toBe(false);
  expect(row.personal?.includes(input.personal)).toBe(false);
  await expect(service.settings(auth, 'ledger', 'secret')).resolves.toMatchObject({ shared: input.shared, personal: input.personal });
  await expect(service.settings(auth, 'ledger', 'secret', input)).rejects.toThrow(ConflictException);
  await expect(service.load('ledger', 'other', Buffer.alloc(32, 7))).rejects.toThrow();
  expect(keys.every((key) => key.every((byte) => byte === 0))).toBe(true);
});

it('일반 구성원은 자기 규칙만 저장·해제할 수 있고 권한이 없으면 조회하지 못한다', async () => {
  const { service, row, access, orm } = fixture('member');
  const { rules } = await service.load('ledger', 'me', Buffer.alloc(32, 7));
  const input = { personal: '표로 정리', revision: rules.revision };
  await expect(service.settings(auth, 'ledger', 'secret', { ...input, shared: '수정' })).rejects.toThrow(ForbiddenException);
  expect(orm.update).not.toHaveBeenCalled();
  await service.settings(auth, 'ledger', 'secret', input);
  expect(row.personal).toBeInstanceOf(Buffer);
  const updated = await service.load('ledger', 'me', Buffer.alloc(32, 7));
  await service.settings(auth, 'ledger', 'secret', { personal: '', revision: updated.rules.revision });
  expect(row.personal).toBeNull();
  access.resolve.mockRejectedValueOnce(new NotFoundException());
  await expect(service.settings(auth, 'ledger', 'secret')).rejects.toThrow(NotFoundException);
});
