export const formatWon = (amount: number): string => {
  const absFormatted = Math.abs(Math.trunc(amount)).toLocaleString('ko-KR');
  return amount < 0 ? `−${absFormatted}원` : `${absFormatted}원`;
};

// 그래프 라벨은 만 원 단위에서 천 원까지 표시하고, 만 원 미만은 원 단위를 유지한다.
export const formatChartWon = (amount: number): string =>
  Math.abs(amount) < 10_000 ? formatWon(amount) : `${amount < 0 ? '−' : ''}${(Math.abs(amount) / 10_000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만`;

export const formatSignedWon = (amount: number): string => {
  const absFormatted = Math.abs(Math.trunc(amount)).toLocaleString('ko-KR');
  if (amount > 0) {
    return `+${absFormatted}원`;
  }
  if (amount < 0) {
    return `−${absFormatted}원`;
  }
  return '0원';
};
