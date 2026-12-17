import { EXPENSE_CASH_RECEIPT_OPTIONS } from '@repo/domain';
import { z } from 'zod';

const amount = z
  .string()
  .regex(/^\d{1,15}$/)
  .nullable()
  .optional();

export const prepaidFields = z.object({
  prepaidAmount: amount,
  prepaidReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).nullable().optional(),
  prepaidReceiptAmount: amount
});

type PrepaidFields = z.infer<typeof prepaidFields>;

/** 발급액은 승인 전 사용액 중 일부이며 카드 승인액과 별개다. */
export function validPrepaidReceipt(input: PrepaidFields) {
  const used = Number(input.prepaidAmount ?? 0);
  const issued = Number(input.prepaidReceiptAmount ?? 0);
  if (!used || input.prepaidReceiptType === '미발급') return !issued && (!input.prepaidReceiptType || used > 0);
  return issued <= used && (issued > 0 || !input.prepaidReceiptType);
}

export function encodePrepaidDetails({ prepaidAmount, prepaidReceiptType, prepaidReceiptAmount }: PrepaidFields) {
  return Number(prepaidAmount) > 0 ? JSON.stringify({ prepaidAmount, prepaidReceiptType: prepaidReceiptType ?? null, prepaidReceiptAmount: prepaidReceiptAmount ?? null }) : null;
}

export function decodePrepaidDetails(value: string | null) {
  return value ? prepaidFields.parse(JSON.parse(value)) : {};
}
