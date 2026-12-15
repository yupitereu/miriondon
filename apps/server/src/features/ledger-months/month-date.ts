export const toMonthDate = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
export const shiftMonth = (year: number, month: number, delta: number) => {
  const index = year * 12 + month - 1 + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};
