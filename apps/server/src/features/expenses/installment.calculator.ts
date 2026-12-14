export const distributeEqualShares = (total: number, count: number): number[] => {
  if (count <= 0) return [];
  const safeTotal = Math.max(0, Math.trunc(total));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;
  return Array.from({ length: count }, (_, index) => (index === 0 ? base + remainder : base));
};

/** 중간 회차부터 시작한 할부에서 미등록 선행 회차(1 ~ initialRound - 1)의 원금 합계를 추산한다. */
export const computePriorInstallmentPrincipal = (actualPaid: number, totalMonths: number, initialRound: number): number => {
  if (initialRound <= 1 || totalMonths <= 0) return 0;
  const safeActualPaid = Math.max(0, Math.trunc(actualPaid));
  const base = Math.floor(safeActualPaid / totalMonths);
  const rem = safeActualPaid % totalMonths;
  let sum = 0;
  for (let i = 0; i < Math.min(initialRound - 1, totalMonths); i += 1) {
    sum += i === 0 ? base + rem : base;
  }
  return sum;
};

/** 미등록 선행분과 잠긴 회차는 재분배에서 제외한다. */
export const remainingRoundPrincipals = (actual: number, fixed: number, current: number, count: number) => {
  const rest = actual - fixed - current;
  if (rest < 0 || (count === 0 && rest !== 0)) return null;
  return distributeEqualShares(rest, count);
};
