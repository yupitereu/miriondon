import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, it, expect } from 'vitest';

import { AssistantMessageBody } from './AssistantMessageBody';

afterEach(cleanup);
describe('꿀이 답변 표시', () => {
  it('괄호 뒤에 조사가 붙어도 강조하고 코드 안의 별표는 유지한다', () => {
    const { container } = render(<AssistantMessageBody content={'**원금(0원)**과 **이자(79,023원)**의 계좌 `**원금(0원)**과`'} />);
    expect(Array.from(container.querySelectorAll('strong'), (node) => node.textContent)).toEqual(['원금(0원)', '이자(79,023원)']);
    expect(container.querySelector('code')?.textContent).toBe('**원금(0원)**과');
  });

  it('월별 비교에서 문단과 소제목을 구분하고 동일한 금액을 차트와 표로 전환한다', () => {
    const { container } = render(
      <AssistantMessageBody
        content={'이번 달 지출은 **20,000원**이에요.\n\n### 월별 비교\n\n| 월 | 수입 | 지출 |\n|---|---:|---:|\n|1월|100,000원|−10,000원|\n|2월|**90,000원**|20,000원|\n\n환급액을 반영했어요.'}
      />
    );
    expect(container.querySelectorAll('p').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading').textContent).toBe('월별 비교');
    expect(screen.getByRole('list').textContent).toContain('−10,000원');
    fireEvent.click(screen.getByRole('button', { name: '표로 보기' }));
    expect(screen.getByRole('table').textContent).toContain('90,000원');
    fireEvent.click(screen.getByRole('button', { name: '차트로 보기' }));
    expect(screen.getByRole('list').textContent).toContain('20,000원');
  });
  it.each(['미확인', '2건', '0.5원', '1,00원', '10%'])('비교할 수 없는 %s 값을 임의 변환하지 않는다', (value) => {
    render(<AssistantMessageBody content={`| 분류 | 지출 |\n|---|---:|\n|식비|10,000원|\n|교통|${value}|`} />);
    expect(screen.getByRole('table').textContent).toContain(value);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('일반 표가 먼저 보이고 0과 소수점 비율을 그대로 유지한다', () => {
    render(<AssistantMessageBody content={'| 항목 | 비율 |\n|---|---|\n|식비|0%|\n|교통|12.5%|'} />);
    fireEvent.click(screen.getByRole('button', { name: '차트로 보기' }));
    expect(screen.getByText('0%')).toBeTruthy();
    expect(screen.getByText('12.5%')).toBeTruthy();
  });
});
