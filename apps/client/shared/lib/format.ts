export const formatWon = (amount: number): string => `${amount < 0 ? '−' : ''}${Math.abs(Math.trunc(amount)).toLocaleString('ko-KR')}원`;

export const formatSignedWon = (amount: number): string => (amount > 0 ? `+${formatWon(amount)}` : formatWon(amount));
