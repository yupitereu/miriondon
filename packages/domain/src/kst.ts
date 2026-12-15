const seoulCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/** 시각을 한국 달력 기준으로 읽는다. 날짜 전용 값과 DB에 저장할 원본 시각은 변환하지 않는다. */
export const getKstDateParts = (instant = new Date()) => {
  const parts = seoulCalendar.formatToParts(instant);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  const yearMonth = `${year}-${String(month).padStart(2, '0')}`;
  return { year, month, day, yearMonth, monthDate: `${yearMonth}-01`, iso: `${yearMonth}-${String(day).padStart(2, '0')}` };
};

export const getKstYearMonth = () => {
  const { year, month } = getKstDateParts();
  return { year, month };
};
