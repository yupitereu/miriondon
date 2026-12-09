const resolveIssuerKey = <T>(issuer: string, record?: Record<string, T>): T | undefined =>
  record?.[issuer] ?? (['BC카드', '비씨카드'].includes(issuer) ? record?.['BC바로카드'] : undefined);

export const getCardBillingPeriod = (issuer: string, paymentDay: number | null, periodsByIssuer?: Record<string, Record<number, string>>): string | undefined => {
  if (!paymentDay) return undefined;
  return resolveIssuerKey(issuer, periodsByIssuer)?.[paymentDay];
};

export const getCardPaymentDayOptions = (
  issuer: string,
  byIssuer?: Record<string, number[]>,
  periodsByIssuer?: Record<string, Record<number, string>>,
  currentDay?: number | null
): Array<{ value: string; label: string; description?: string }> => {
  const mappedDays = resolveIssuerKey(issuer, byIssuer);
  const periods = resolveIssuerKey(issuer, periodsByIssuer);
  const baseDays = mappedDays?.length ? mappedDays : Array.from({ length: 31 }, (_, index) => index + 1);
  const days = currentDay && !baseDays.includes(currentDay) ? [...baseDays, currentDay].sort((a, b) => a - b) : baseDays;

  return days.map((day) => ({
    value: String(day),
    label: day === 31 ? '매월 말일 (31일)' : `매월 ${day}일`,
    description: periods?.[day]
  }));
};

export const getDefaultCardPaymentDay = (issuer: string, defaultByIssuer?: Record<string, number>): string => {
  const day = resolveIssuerKey(issuer, defaultByIssuer);
  return day ? String(day) : '';
};
