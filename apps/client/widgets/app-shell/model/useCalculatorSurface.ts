import { useLayoutEffect, useState } from 'react';

type Surface = { host: HTMLElement; header: HTMLElement | null; left: number; right: number; top: number; bottom: number; keyboard: boolean };

// 모달의 포커스 경계 안에 계산기를 두고 헤더와 하단 작업 영역은 비워 둔다.
export function useCalculatorSurface(open: boolean) {
  const [surface, setSurface] = useState<Surface | null>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    let host: HTMLElement | undefined;
    let frame = 0;
    let observed: Element[] = [];
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    function measure() {
      frame = 0;
      const next = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]:not([data-state="closed"]):not([aria-hidden="true"])')).at(-1) ?? document.body;
      const modal = next !== document.body;
      const header = modal ? next.querySelector<HTMLElement>('[data-overlay-header]') : null;
      const footer = modal ? next.querySelector<HTMLElement>('[data-overlay-footer]') : null;
      const boundaries = modal ? [] : Array.from(document.querySelectorAll<HTMLElement>('[data-calculator-boundary]'));
      const areas = [next, header, footer, ...boundaries].filter((area): area is HTMLElement => Boolean(area));
      if (host !== next || areas.length !== observed.length || areas.some((area, i) => observed[i] !== area)) {
        observed = areas;
        host = next;
        resize?.disconnect();
        if (open) for (const area of areas) resize?.observe(area);
      }
      const left = (viewport?.offsetLeft ?? 0) + 8;
      const right = left + (viewport?.width ?? innerWidth) - 16;
      const y = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? innerHeight;
      let top = y + (modal ? 8 : 64);
      let bottom = y + height - 10;
      if (modal) {
        const rect = next.getBoundingClientRect();
        const start = header?.getBoundingClientRect().bottom ?? rect.top + 44;
        const end = footer?.getBoundingClientRect().top ?? rect.bottom - 60;
        // 짧은 모달에서는 본문 대신 모달 밖의 넓은 여백을 활용한다.
        const ranges = [
          [Math.max(top, start + 6), Math.min(bottom, end - 6)],
          [top, Math.min(bottom, rect.top - 8)],
          [Math.max(top, rect.bottom + 8), bottom]
        ] as [number, number][];
        [top, bottom] = ranges.reduce((best, r) => (r[1] - r[0] > best[1] - best[0] ? r : best));
      } else
        for (const area of boundaries) {
          const rect = area.getBoundingClientRect();
          if (rect.height) bottom = Math.min(bottom, rect.top - 8);
        }
      const value = { host: next, header, top, bottom, left, right, keyboard: height < innerHeight - 120 };
      setSurface((prev) => (prev && Object.keys(value).every((k) => prev[k as keyof Surface] === value[k as keyof Surface]) ? prev : value));
    }
    measure();
    const changes = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            (r.type === 'attributes' && r.target instanceof Element && r.target.matches('[role=dialog]')) ||
            [...r.addedNodes, ...r.removedNodes].some(
              (n) => n instanceof Element && (n.matches('[role="dialog"],[data-calculator-boundary],[data-overlay-header],[data-overlay-footer]') || n.querySelector('[role="dialog"]'))
            )
        )
      )
        schedule();
    });
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-hidden', 'data-state'] });
    window.addEventListener('resize', schedule);
    document.addEventListener('animationend', schedule, true);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    return () => {
      changes.disconnect();
      resize?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('animationend', schedule, true);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
    };
  }, [open]);
  return surface;
}
