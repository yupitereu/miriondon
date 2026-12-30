type DecryptFn = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) => string | null;

/**
 * 지출 회차·선결제 건의 카드 포인트 적립 문자열을 복호화한다.
 * 회차 컬럼(`expense_occurrences.card_points_cipher`)을 우선 읽고,
 * 미이관 레거시 데이터는 일시불 또는 할부 1회차에 한해 부모(`expenses.card_points_cipher`)로 fallback한다.
 */
export const readOccurrenceCardPoints = (
  occurrence: { id: string; installmentNo?: number | null; cardPointsCipher?: Buffer | null },
  expense: { id: string; cardPointsCipher?: Buffer | null },
  decrypt: DecryptFn
): string | null => {
  if (occurrence.cardPointsCipher != null) {
    return decrypt(occurrence.cardPointsCipher, 'expense_occurrences', occurrence.id, 'card_points');
  }
  if ((occurrence.installmentNo == null || occurrence.installmentNo === 1) && expense.cardPointsCipher != null) {
    return decrypt(expense.cardPointsCipher, 'expenses', expense.id, 'card_points');
  }
  return null;
};
