import { adjustBusinessDay } from './business-day';

describe('adjustBusinessDay', () => {
  it('none이면 주말·공휴일이어도 날짜를 그대로 유지한다', () => {
    expect(adjustBusinessDay('2026-10-25', 'none')).toBe('2026-10-25');
  });

  it('주말(토·일)이면 직전 영업일(금) 또는 다음 영업일(월)로 보정한다', () => {
    // 2026-10-24(토), 2026-10-25(일) -> 금: 2026-10-23, 월: 2026-10-26
    expect(adjustBusinessDay('2026-10-25', 'previous_business_day')).toBe('2026-10-23');
    expect(adjustBusinessDay('2026-10-24', 'previous_business_day')).toBe('2026-10-23');
    expect(adjustBusinessDay('2026-10-25', 'next_business_day')).toBe('2026-10-26');
    expect(adjustBusinessDay('2026-10-24', 'next_business_day')).toBe('2026-10-26');
  });

  it('평일이고 공휴일이 아니면 보정하지 않는다', () => {
    expect(adjustBusinessDay('2026-10-23', 'previous_business_day')).toBe('2026-10-23');
    expect(adjustBusinessDay('2026-10-23', 'next_business_day')).toBe('2026-10-23');
  });

  it('월 경계를 넘더라도 직전/다음 영업일로 정확히 보정한다', () => {
    // 2026-08-01(토) -> 직전 영업일 2026-07-31(금)
    expect(adjustBusinessDay('2026-08-01', 'previous_business_day')).toBe('2026-07-31');
    // 2026-01-31(토) -> 다음 영업일 2026-02-02(월)
    expect(adjustBusinessDay('2026-01-31', 'next_business_day')).toBe('2026-02-02');
  });

  it('근로자의 날(5월 1일)과 법정 공휴일을 휴일로 처리한다', () => {
    // 2026-05-01(금, 근로자의 날) -> 직전 영업일 2026-04-30(목), 다음 영업일 2026-05-04(월)
    expect(adjustBusinessDay('2026-05-01', 'previous_business_day')).toBe('2026-04-30');
    expect(adjustBusinessDay('2026-05-01', 'next_business_day')).toBe('2026-05-04');
  });
});
