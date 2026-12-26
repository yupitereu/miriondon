import type { ExpensePaymentStatusCode } from './expense';

export const PREPAY_METHODS = ['equal', 'current_then_last', 'shorten', 'current_then_equal'] as const;
export type PrepayMethod = (typeof PREPAY_METHODS)[number];

export const defaultPrepayMethod = (issuer: string): PrepayMethod => {
  const name = issuer.replace(/\s/g, '').toUpperCase();
  if (/^우리(은행|카드)?$/.test(name)) return 'current_then_last';
  if (/^(IBK(기업)?|기업)(은행|카드)?$/.test(name)) return 'shorten';
  if (/^삼성(카드)?$/.test(name)) return 'current_then_equal';
  return 'equal';
};

/** 미납 회차 순서대로 원금을 반환한다. 0원은 선결제로 종료되는 회차다. */
export const prepayPrincipals = (principals: readonly number[], amount: number, method: PrepayMethod): number[] => {
  const total = principals.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(amount) || amount <= 0 || amount > total) throw new RangeError('선결제 원금을 확인해 주세요.');
  if (method === 'current_then_equal' && amount > principals[0]!) {
    return [0, ...prepayPrincipals(principals.slice(1), amount - principals[0]!, 'equal')];
  }
  if (method === 'equal') {
    const rest = total - amount;
    const remainder = rest % principals.length;
    const base = (rest - remainder) / principals.length;
    return principals.map((_, index) => (index === 0 ? base + remainder : base));
  }
  const result = [...principals];
  let unallocated = amount;
  for (let i = 0; i < result.length && unallocated > 0; i++) {
    const index = method === 'current_then_last' && i > 0 ? result.length - i : i;
    const applied = Math.min(result[index]!, unallocated);
    result[index] = result[index]! - applied;
    unallocated -= applied;
  }
  // 기간 단축은 앞에서부터 납부한 뒤 남은 원금을 최초 청구월부터 배치한다.
  if (method === 'shorten') {
    const remaining = result.filter((value) => value > 0);
    return result.map((_, index) => remaining[index] ?? 0);
  }
  return result;
};

/** 같은 결제 계좌에 확보한 돈만 사용한다. 납부 완료 시에는 이체 없이 실제 출금액을 반영한다. */
export const prepayFunding = (amount: number, pending: number, credit: number, status: ExpensePaymentStatusCode, sameAccount: boolean) => {
  const reserved = status === 'needs_preparation' ? 0 : Math.min(amount, pending);
  const creditUsed = status === 'needs_preparation' ? 0 : Math.min(amount - reserved, credit);
  return {
    reserved,
    creditUsed,
    transfer: status === 'pending' && !sameAccount ? amount - reserved - creditUsed : 0
  };
};
