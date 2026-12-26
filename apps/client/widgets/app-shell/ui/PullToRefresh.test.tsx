import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PullToRefresh } from './PullToRefresh';

const dispatchTouch = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', target: Element, coords?: { clientX: number; clientY: number }) => {
  const touches = coords ? [{ clientX: coords.clientX, clientY: coords.clientY }] : [];
  fireEvent(
    target,
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
      touches
    })
  );
};

describe('PullToRefresh', () => {
  const originalLocation = window.location;
  let reloadMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    reloadMock = vi.fn();
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, reload: reloadMock }
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation
    });
    vi.restoreAllMocks();
  });

  it('임계값 이상 당겼다 놓으면 페이지 전체 새로고침(window.location.reload)을 실행하고 상태를 표시한다', () => {
    render(
      <>
        <PullToRefresh isSubPage={false} />
        <main data-testid="content">지출 본문</main>
      </>
    );

    const content = screen.getByTestId('content');
    expect(screen.getByText('당겨서 새로고침')).toBeTruthy();

    dispatchTouch('touchstart', content, { clientX: 120, clientY: 80 });
    dispatchTouch('touchmove', content, { clientX: 120, clientY: 130 });
    expect(screen.getByText('당겨서 새로고침')).toBeTruthy();

    dispatchTouch('touchmove', content, { clientX: 120, clientY: 230 });
    expect(screen.getByText('놓아서 새로고침')).toBeTruthy();

    dispatchTouch('touchend', content);

    expect(screen.getByRole('status').textContent).toContain('새로고침 중');
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('임계값 미만에서 손을 떼면 새로고침을 실행하지 않는다', () => {
    render(
      <>
        <PullToRefresh isSubPage={false} />
        <main data-testid="content">결산 본문</main>
      </>
    );

    const content = screen.getByTestId('content');
    dispatchTouch('touchstart', content, { clientX: 100, clientY: 80 });
    dispatchTouch('touchmove', content, { clientX: 100, clientY: 130 });
    dispatchTouch('touchend', content);

    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('스크롤이 최상단이 아니거나 다이얼로그·드래그 핸들·가로 스와이프에서는 작동하지 않는다', () => {
    const { rerender } = render(
      <>
        <PullToRefresh isSubPage />
        <main data-testid="content">
          <div data-testid="drag-handle" className="touch-none">
            핸들
          </div>
        </main>
      </>
    );

    const content = screen.getByTestId('content');
    const dragHandle = screen.getByTestId('drag-handle');

    // 1) 스크롤 위치가 0보다 큰 경우
    window.scrollY = 48;
    dispatchTouch('touchstart', content, { clientX: 100, clientY: 80 });
    dispatchTouch('touchmove', content, { clientX: 100, clientY: 240 });
    dispatchTouch('touchend', content);
    expect(reloadMock).not.toHaveBeenCalled();

    // 2) 드래그 정렬 핸들(touch-none)에서 시작한 경우
    window.scrollY = 0;
    dispatchTouch('touchstart', dragHandle, { clientX: 100, clientY: 80 });
    dispatchTouch('touchmove', dragHandle, { clientX: 100, clientY: 240 });
    dispatchTouch('touchend', dragHandle);
    expect(reloadMock).not.toHaveBeenCalled();

    // 3) 가로 스크롤(표·차트) 스와이프인 경우
    dispatchTouch('touchstart', content, { clientX: 100, clientY: 80 });
    dispatchTouch('touchmove', content, { clientX: 180, clientY: 100 });
    dispatchTouch('touchmove', content, { clientX: 180, clientY: 260 });
    dispatchTouch('touchend', content);
    expect(reloadMock).not.toHaveBeenCalled();

    // 4) 모달/시트가 열려 있는 경우
    rerender(
      <>
        <PullToRefresh isSubPage />
        <main data-testid="content">본문</main>
        <div role="dialog">시트 열림</div>
      </>
    );

    dispatchTouch('touchstart', screen.getByTestId('content'), { clientX: 100, clientY: 80 });
    dispatchTouch('touchmove', screen.getByTestId('content'), { clientX: 100, clientY: 240 });
    dispatchTouch('touchend', screen.getByTestId('content'));
    expect(reloadMock).not.toHaveBeenCalled();
  });
});
