'use client';

import { Button, cn, useOverlayBackButtonCallback } from '@repo/ui-core';
import { ArrowLeft, Calculator, Check, Copy, Delete, History, Maximize2, Minus, MousePointerClick, Scaling, Trash2, X } from 'lucide-react';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { startAmountPicker } from '../model/amount-picker';
import { calculate, formatCalculation } from '../model/calculator';
import { useCalculatorSurface } from '../model/useCalculatorSurface';

import './calculator.css';

const icon =
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
export const CalculatorButton = ({ onClick }: { onClick: () => void }) => (
  <button data-calculator="" type="button" aria-label="계산기 열기" className={icon} onClick={onClick}>
    <Calculator className="size-4.5" />
  </button>
);

type Point = { x: number; y: number };
type Session = { expression: string; history: string[]; position?: Point; mode: 'closed' | 'mini' | 'full' };
const empty: Session = { expression: '', history: [], mode: 'closed' };
// 메뉴 이동으로 AppShell이 교체될 때만 재사용한다. 다른 가계부나 새 탭에는 공유하지 않는다.
let last: { scope: string; session: Session } | undefined;
const historyLimit = 20;
function readHistory(key: string): string[] {
  try {
    const rows: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(rows) ? rows.slice(0, historyLimit).filter((row): row is string => typeof row === 'string' && row.length <= 2048 && calculate(row) !== null) : [];
  } catch {
    return [];
  }
}

const keys = ['AC', '(', ')', '⌫', '7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+'];
const display = (value: string) =>
  value
    .replaceAll('*', '×')
    .replaceAll('/', '÷')
    .replace(/\d+(?:\.\d*)?/g, (n) => n.replace(/^\d+/, (i) => i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')));
const sizeKey = 'miriondon:calculator:size';
const minWidth = 240;
const defaultWidth = 288;
const maxWidth = 384;
const minHeight = 296;
// 기존 세 크기의 비율을 유지해 저장된 너비를 그대로 사용한다.
const heightFor = (width: number) => minHeight + Math.round(((width - minWidth) * 7) / 6);
const readSize = () => {
  try {
    const saved = Number(window.localStorage.getItem(sizeKey));
    if (Number.isInteger(saved) && saved >= minWidth && saved <= maxWidth) return saved;
  } catch {
    // 저장소를 사용할 수 없으면 기본 크기로 시작한다.
  }
  return defaultWidth;
};
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

export function FloatingCalculator({ scope, trigger }: { scope?: string; trigger: RefObject<(() => void) | null> }) {
  const [preferredWidth, setSize] = useState(readSize);
  const [sizeMenu, setSizeMenu] = useState<Point | null>(null);
  const sizeButton = useRef<HTMLButtonElement>(null);
  const sizePanel = useRef<HTMLDivElement>(null);
  const storageKey = scope ? 'miriondon:calculator:history:' + scope : null;
  const [state, setState] = useState<Session>(() => {
    if (scope && last?.scope === scope) return last.session;
    return storageKey ? { ...empty, history: readHistory(storageKey) } : empty;
  });
  const { mode, expression, history, position } = state;
  useEffect(() => {
    if (!storageKey) return;
    try {
      if (history.length) window.sessionStorage.setItem(storageKey, JSON.stringify(history));
      else window.sessionStorage.removeItem(storageKey);
    } catch {
      // 저장소 접근이 차단돼도 현재 탭에서 계산과 기록 조회는 계속 허용한다.
    }
  }, [storageKey, history]);
  const [finished, setFinished] = useState(false);
  const [past, setPast] = useState(false);
  const [pickerPosition, setPickerPosition] = useState<Point>();
  const [picked, setPicked] = useState<Map<Element, number> | null>(null);
  const [message, setMessage] = useState('');
  const formula = useRef<HTMLInputElement>(null);
  const tapX = useRef<number | null>(null);
  const pendingCaret = useRef<number | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ offsetX: number; offsetY: number; startX: number; startY: number; pointerId: number; moved: boolean } | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => () => dragCleanup.current?.(), []);
  const cornerResize = useRef<{ startX: number; startY: number; startWidth: number } | null>(null);
  const [resizing, setResizing] = useState(false);
  const surface = useCalculatorSurface(mode !== 'closed');
  const [expandedIn, setExpandedIn] = useState<typeof surface>(null);
  const host = surface?.host;
  const prevHost = useRef<HTMLElement | undefined>(undefined);
  useLayoutEffect(() => {
    const previous = prevHost.current;
    prevHost.current = host;
    if (!previous || !host || previous === host || host === document.body || mode === 'closed') return;
    setSizeMenu(null);
    setPicked(null);
    setPast(false);
    setMessage('');
    setExpandedIn(null);
    setState((prev) => (prev.mode === 'closed' ? prev : { ...prev, mode: 'closed' }));
  }, [host, mode]);
  const picking = picked !== null;
  const sum = picked ? Array.from(picked.values()).reduce((a, b) => a + b, 0) : 0;
  // 선택 중에는 원래 식을 보존하고, 적용할 식과 같은 값으로 누적 합계를 미리 보여준다.
  const parts = picked
    ? Array.from(picked.values(), (n) => formatCalculation(n).replaceAll(',', ''))
        .join('+')
        .replaceAll('+-', '-')
    : '';
  // 곱셈·나눗셈·뺄셈 직후에는 선택 합계를 피연산자 하나로 넣고 덧셈은 항목을 그대로 나열한다.
  const value = parts.length >= 150 || /[-*/]$/.test(expression) ? formatCalculation(sum).replaceAll(',', '') : parts;
  const preview = picked?.size ? expression + (/[\d)%.]$/.test(expression) && !value.startsWith('-') ? '+' : '') + value : expression;
  const combined = calculate(preview);
  const total = calculate(expression);
  const result = total === null ? (expression ? '…' : '0') : formatCalculation(total);
  const patch = (change: Partial<Session>) => setState((prev) => ({ ...prev, ...change }));
  const changeMode = (next: Session['mode']) => {
    if (next === 'mini' && panel.current && !picking) {
      const rect = panel.current.getBoundingClientRect();
      const x = rect.width ? rect.left : Number.parseFloat(panel.current.style.left);
      const y = rect.height ? rect.top : Number.parseFloat(panel.current.style.top);
      if (Number.isFinite(x) && Number.isFinite(y)) patch({ position: { x, y } });
    }
    setSizeMenu(null);
    setPicked(null);
    setPast(false);
    setMessage('');
    setExpandedIn(next === 'full' && compact ? surface : null);
    patch({ mode: next });
  };
  const available = surface ? surface.bottom - surface.top : 0;
  const limit = Math.max(minWidth, Math.floor(Math.min(maxWidth, surface ? surface.right - surface.left : maxWidth, minWidth + ((available - minHeight) * 6) / 7)));
  const size = Math.min(preferredWidth, limit);
  const compact = available < heightFor(minWidth) || surface?.keyboard;
  const mini = !picking && (mode === 'mini' || (compact && expandedIn !== surface));
  const toggle = () => changeMode(mode === 'full' && !mini && !picking ? 'mini' : 'full');
  useImperativeHandle(trigger, () => toggle);
  useEffect(() => {
    last = scope ? { scope, session: state } : undefined;
  }, [state, scope]);
  useEffect(() => {
    if (!picking || !host) return;
    return startAmountPicker(host, (amount, key) =>
      setPicked((prev) => {
        if (!prev) return null;
        const next = new Map(prev);
        if (next.has(key)) next.delete(key);
        else next.set(key, amount);
        return next;
      })
    );
  }, [picking, host]);

  const press = (key: string) => {
    setMessage('');
    setFinished(false);
    if (key === '=') {
      if (total === null) {
        setMessage('수식을 확인해 주세요');
        return;
      }
      setFinished(true);
      patch({ expression: result.replaceAll(',', ''), history: [expression, ...history.filter((h) => h !== expression)].slice(0, historyLimit) });
      return;
    }
    const field = formula.current;
    if (!field) return;
    // 화면의 천 단위 쉼표는 수식의 글자 수에 포함하지 않는다.
    const offset = (index: number | null) => field.value.slice(0, index ?? field.value.length).replaceAll(',', '').length;
    let start = offset(field.selectionStart);
    let end = offset(field.selectionEnd);
    const erase = key === '⌫' || key === 'Delete';
    if (key === 'AC' || (finished && /^[0-9.(]$/.test(key))) {
      start = 0;
      end = expression.length;
    } else if (erase && start === end) {
      if (key === '⌫') start = Math.max(0, start - 1);
      else end++;
    }
    const insert = erase || key === 'AC' ? '' : key;
    if (expression.length >= 180 && start === end && insert) return;
    pendingCaret.current = start + insert.length;
    patch({ expression: expression.slice(0, start) + insert + expression.slice(end) });
  };

  const height = picking ? Math.min(52, Math.max(44, available)) : mini ? 44 : Math.max(44, Math.min(heightFor(size), available));
  const visible = mode !== 'closed' && !surface?.suppressed && available >= height;
  useOverlayBackButtonCallback(visible, () => {
    if (sizeMenu) {
      setSizeMenu(null);
      return;
    }
    if (picking) {
      changeMode('full');
      return;
    }
    if (past) {
      setPast(false);
      return;
    }
    changeMode('closed');
  });
  useLayoutEffect(() => {
    const field = formula.current;
    if (!field) return;
    const index = pendingCaret.current;
    if (index === null) {
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollLeft = field.scrollWidth;
      return;
    }
    pendingCaret.current = null;
    let pos = 0;
    for (let count = 0; count < index && pos < field.value.length; pos++) {
      if (field.value[pos] !== ',') count++;
    }
    field.focus({ preventScroll: true });
    field.setSelectionRange(pos, pos);
  }, [expression, past, picking, host, mini, visible]);

  // 브라우저 최상위 레이어를 사용하되 DOM은 최상위 모달 안에 유지해 외부 클릭으로 처리되지 않게 한다.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!visible || !node) return;
    node.showPopover?.();
    return () => {
      if (node.isConnected) node.hidePopover?.();
    };
  }, [host, visible]);
  // 슬라이더는 별도 레이어에 고정해 계산기가 커져도 손가락 아래 트랙이 움직이지 않게 한다.
  useLayoutEffect(() => {
    const node = sizePanel.current;
    if (!node || !sizeMenu) return;
    node.showPopover?.();
    node.querySelector('input')?.focus({ preventScroll: true });
    const dismiss = (e: Event) => {
      if (e.target instanceof Node && !node.contains(e.target) && !sizeButton.current?.contains(e.target)) setSizeMenu(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss, true);
      if (node.isConnected) node.hidePopover?.();
    };
  }, [sizeMenu, host, mini, visible]);
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (sizeMenu) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setSizeMenu(null);
          sizeButton.current?.focus();
        }
        return;
      }
      if (e.target !== formula.current && e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true]')) return;
      if (e.key === 'Escape') {
        if (mini && !panel.current?.contains(document.activeElement)) return;
        e.preventDefault();
        e.stopPropagation();
        if (picking) changeMode('full');
        else if (past) setPast(false);
        else changeMode('closed');
        return;
      }
      if (mini || picking || past) return;
      if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('button,a') && !e.target.closest('[data-calculator]')) return;
      const key = e.key === 'Enter' ? '=' : e.key === 'Backspace' ? '⌫' : e.key;
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) {
        setFinished(false);
        formula.current?.focus({ preventScroll: true });
        return;
      }
      if (key !== 'Delete' && !/^[0-9+*/%.()=⌫-]$/.test(key)) return;
      e.preventDefault();
      e.stopPropagation();
      press(key);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  if (!surface || !host) return null;
  const width = Math.min(surface.right - surface.left, picking ? 290 : mini ? 236 : size);
  // 선택 막대는 계산기 헤더 위치에 맞춰 펼치고, 원래 계산기의 위치와 따로 이동한다.
  const startPicking = () => {
    setPickerPosition({ x: left, y: top });
    setMessage('');
    setPicked(new Map());
  };
  const anchor = picking ? pickerPosition : position;
  // 최소화하면 전체 계산기의 왼쪽 위 기준점을 유지한다. 사용자가 옮긴 좌표도 화면 안으로 먼저 보정한다.
  const baseWidth = Math.min(size, surface.right - surface.left);
  const baseHeight = Math.min(heightFor(size), available);
  const left = clamp(anchor?.x ?? surface.right - baseWidth, surface.left, surface.right - width);
  const top = clamp(anchor?.y ?? surface.bottom - baseHeight, surface.dragTop, surface.dragBottom - height);
  const resize = (next: number) => {
    const clamped = clamp(Math.round(next), minWidth, limit);
    patch({ position: { x: clamp(left, surface.left, surface.right - clamped), y: clamp(top, surface.dragTop, surface.dragBottom - heightFor(clamped)) } });
    setSize(clamped);
    try {
      window.localStorage.setItem(sizeKey, String(clamped));
    } catch {
      // 저장이 차단된 환경에서도 크기 조절은 허용한다.
    }
  };
  const sizePercent = Math.round((size / defaultWidth) * 100);
  const sliderPct = limit > minWidth ? Math.round(((size - minWidth) / (limit - minWidth)) * 100) : 0;
  const sizeMenuWidth = 232;
  const sizeMenuHeight = 88;
  const headerDrag = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target instanceof Node && sizePanel.current?.contains(e.target)) return;
      const button = e.target instanceof Element ? e.target.closest('button') : null;
      if (button && !button.hasAttribute('data-calculator-restore')) return;
      dragCleanup.current?.();
      suppressClick.current = false;
      const current = { offsetX: e.clientX - left, offsetY: e.clientY - top, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId, moved: false };
      drag.current = current;
      if (!button) setSizeMenu(null);
      const isPicking = picking;
      const stop = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        if (drag.current === current) drag.current = null;
        if (dragCleanup.current === stop) dragCleanup.current = null;
      };
      const onMove = (move: PointerEvent) => {
        if (drag.current !== current || move.pointerId !== current.pointerId) return;
        if (!current.moved) {
          if (Math.hypot(move.clientX - current.startX, move.clientY - current.startY) < 5) return;
          current.moved = true;
          suppressClick.current = true;
          setSizeMenu(null);
        }
        const point = { x: move.clientX - current.offsetX, y: move.clientY - current.offsetY };
        if (isPicking) setPickerPosition(point);
        else patch({ position: point });
      };
      const onEnd = (end: PointerEvent) => {
        if (end.pointerId !== current.pointerId) return;
        stop();
      };
      dragCleanup.current = stop;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    }
  };
  return (
    <>
      {surface.header &&
        createPortal(
          <div data-calculator="" className="absolute -top-1 right-7">
            <CalculatorButton onClick={toggle} />
          </div>,
          surface.header
        )}
      {visible &&
        createPortal(
          <div
            ref={panel}
            popover={typeof HTMLElement.prototype.showPopover === 'function' ? 'manual' : undefined}
            role="region"
            aria-label="계산기"
            data-calculator=""
            style={{ left, top, width, height }}
            className={cn(
              'pointer-events-auto fixed inset-auto z-[60] m-0 overflow-hidden rounded-2xl border border-border-strong bg-surface-elevated text-sm text-foreground shadow-xl tabular-nums',
              resizing && 'select-none'
            )}
          >
            {picking ? (
              <div
                aria-label="계산기 이동"
                className="flex h-full cursor-grab touch-none items-center gap-1 rounded-2xl bg-primary/10 pr-1 pl-3 ring-2 ring-primary ring-inset active:cursor-grabbing"
                {...headerDrag}
              >
                <div className="min-w-0 flex-1 truncate text-xs font-semibold select-none" aria-live="polite">
                  {picked.size ? (
                    <>
                      {picked.size}건 · 합계 {combined === null ? '…' : formatCalculation(combined)}
                    </>
                  ) : expression ? (
                    '기존 ' + result + ' · 금액 선택'
                  ) : (
                    '화면에서 금액을 누르세요'
                  )}
                </div>
                <button
                  type="button"
                  aria-label="선택한 금액 적용"
                  disabled={!picked.size}
                  className={cn(icon, 'bg-primary text-primary-foreground disabled:opacity-40')}
                  onClick={() => {
                    setFinished(false);
                    patch({ expression: preview });
                    changeMode('full');
                  }}
                >
                  <Check className="size-4" />
                </button>
                <button type="button" className={icon} aria-label="금액 선택 취소" onClick={() => changeMode('full')}>
                  <X className="size-4" />
                </button>
              </div>
            ) : mini ? (
              <div className="flex h-full touch-none items-center px-1" {...headerDrag}>
                <button type="button" aria-label="화면에서 금액 선택" className={icon} onClick={startPicking}>
                  <MousePointerClick className="size-4" />
                </button>
                <button
                  type="button"
                  draggable={false}
                  data-calculator-restore=""
                  aria-label="계산기 복원"
                  className="flex min-w-0 flex-1 cursor-grab touch-none items-center justify-end gap-2 font-bold text-primary select-none active:cursor-grabbing"
                  onClick={(e) => {
                    if (suppressClick.current) {
                      suppressClick.current = false;
                      e.preventDefault();
                      return;
                    }
                    changeMode('full');
                  }}
                >
                  <span className="truncate">{result}</span>
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Maximize2 aria-hidden="true" className="size-4" />
                  </span>
                </button>
                <button type="button" className={icon} aria-label="계산기 닫기" onClick={() => changeMode('closed')}>
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <div className="h-full overflow-y-auto overscroll-contain">
                <div className="flex h-full min-h-[294px] flex-col gap-1 px-3 pt-1 pb-3">
                  <div className="flex h-9 cursor-grab touch-none items-center select-none active:cursor-grabbing" {...headerDrag}>
                    {past ? (
                      <strong className={cn('flex-1 whitespace-nowrap', size < defaultWidth && 'text-xs')}>{size < defaultWidth ? '기록' : '계산 기록'}</strong>
                    ) : (
                      <span className="flex-1" />
                    )}
                    <button
                      type="button"
                      ref={sizeButton}
                      aria-label="계산기 크기 조절"
                      aria-expanded={!!sizeMenu}
                      className={cn(icon, sizeMenu && 'bg-primary/10 text-primary')}
                      onClick={() => {
                        if (sizeMenu) {
                          setSizeMenu(null);
                          return;
                        }
                        const openBelow = top + 42 + sizeMenuHeight <= surface.bottom;
                        setSizeMenu({
                          x: left + width - sizeMenuWidth,
                          y: openBelow ? top + 42 : top - sizeMenuHeight - 6
                        });
                      }}
                    >
                      <Scaling className="size-4" />
                    </button>
                    {sizeMenu && (
                      <div
                        ref={sizePanel}
                        data-calculator=""
                        popover={typeof HTMLElement.prototype.showPopover === 'function' ? 'manual' : undefined}
                        style={{
                          left: clamp(sizeMenu.x, surface.left, surface.right - sizeMenuWidth),
                          top: clamp(sizeMenu.y, surface.top, surface.bottom - sizeMenuHeight)
                        }}
                        className="pointer-events-auto fixed inset-auto z-[61] m-0 w-[232px] rounded-xl border border-border-strong bg-surface-elevated px-3.5 py-2.5 text-xs text-foreground shadow-lg"
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <strong>크기 조절</strong>
                          <button
                            type="button"
                            disabled={size === Math.min(defaultWidth, limit)}
                            className="h-6 cursor-pointer rounded-md px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={() => resize(Math.min(defaultWidth, limit))}
                          >
                            기본 크기
                          </button>
                        </div>
                        <input
                          type="range"
                          aria-label="계산기 너비"
                          aria-valuetext={`${sizePercent}% (${size}픽셀)`}
                          min={minWidth}
                          max={limit}
                          step={1}
                          value={size}
                          disabled={limit === minWidth}
                          onChange={(e) => resize(e.target.valueAsNumber)}
                          style={{ '--calc-size-pct': `${sliderPct}%` } as CSSProperties}
                          className="calc-size-slider block h-8 w-full cursor-pointer touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        />
                        {limit === minWidth && <p className="mt-0.5 text-[11px] text-muted-foreground">현재 화면에서는 더 크게 조절할 수 없어요.</p>}
                      </div>
                    )}
                    <button type="button" aria-label="계산 기록" aria-pressed={past} className={icon} onClick={() => setPast(!past)}>
                      <History className="size-4" />
                    </button>
                    <button type="button" aria-label="계산기 최소화" className={icon} onClick={() => changeMode('mini')}>
                      <Minus className="size-4" />
                    </button>
                    <button type="button" aria-label="계산기 닫기" className={icon} onClick={() => changeMode('closed')}>
                      <X className="size-4" />
                    </button>
                  </div>
                  {past ? (
                    <>
                      <div className="min-h-0 flex-1 overflow-auto">
                        {history.length ? (
                          history.map((h) => (
                            <div key={h} className="flex items-center gap-2 border-b border-border">
                              <button
                                type="button"
                                className="min-w-0 flex-1 break-all rounded-lg py-2 text-right hover:bg-accent"
                                onClick={() => {
                                  setFinished(false);
                                  setMessage('');
                                  patch({ expression: h });
                                  setPast(false);
                                }}
                              >
                                {display(h)}
                                <strong className="block text-primary">{formatCalculation(calculate(h)!)}</strong>
                              </button>
                              <button
                                type="button"
                                className={cn(icon, 'hover:text-destructive')}
                                aria-label={display(h) + ' 기록 삭제'}
                                onClick={() => patch({ history: history.filter((entry) => entry !== h) })}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </button>
                            </div>
                          ))
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center">
                            <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-muted/70 text-muted-foreground">
                              <History aria-hidden="true" className="size-5" />
                            </span>
                            <div className="space-y-1">
                              <p className="text-sm font-semibold text-foreground">아직 계산 기록이 없어요.</p>
                              <p className="text-xs leading-relaxed text-muted-foreground break-keep">
                                = 버튼으로 계산한 식이
                                <br />
                                여기에 자동으로 저장돼요.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                      <Button type="button" className="mt-1 h-10 w-full shrink-0 gap-2" onClick={() => setPast(false)}>
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        계산기로 돌아가기
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="rounded-xl bg-muted/60 px-2 py-1">
                        {/* iOS 입력 확대를 줄이기 위해 16px을 유지하고, 축소한 만큼 너비와 높이를 보정한다. */}
                        <div className="relative h-7">
                          <input
                            ref={formula}
                            aria-label="계산식"
                            inputMode="none"
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="0"
                            value={display(expression)}
                            onPointerUp={(event) => {
                              tapX.current = event.clientX;
                            }}
                            onClick={(event) => {
                              setFinished(false);
                              const x = tapX.current ?? event.clientX;
                              tapX.current = null;
                              const field = event.currentTarget;
                              // 모바일 브라우저가 끝 여백 터치를 마지막 숫자 앞에 놓는 경우만 보정한다.
                              if (event.detail === 1 && field.selectionStart === field.selectionEnd && field.scrollWidth <= field.clientWidth && x >= field.getBoundingClientRect().right - 5)
                                field.setSelectionRange(field.value.length, field.value.length);
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replaceAll(',', '').replaceAll('×', '*').replaceAll('÷', '/');
                              if (raw.length > 180 || /[^0-9+*/%.()-]/.test(raw)) return;
                              pendingCaret.current = e.target.value.slice(0, e.target.selectionStart ?? 0).replaceAll(',', '').length;
                              setFinished(false);
                              setMessage('');
                              patch({ expression: raw });
                            }}
                            className="absolute top-0 left-0 h-8 w-[calc(100%/0.875)] origin-top-left scale-[0.875] rounded-md bg-transparent px-1 text-right text-[16px] text-foreground caret-primary focus:bg-background focus:outline-1 focus:outline-primary"
                          />
                        </div>
                        {message && <span className="block text-right text-xs text-muted-foreground">{message}</span>}
                        <div className="flex items-center">
                          <button
                            type="button"
                            aria-label="결과 복사"
                            disabled={total === null}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(result.replaceAll(',', ''));
                                setMessage('복사했어요');
                              } catch {
                                setMessage('복사할 수 없어요');
                              }
                            }}
                            className={icon}
                          >
                            <Copy className="size-4" />
                          </button>
                          <output className={cn('flex-1 overflow-x-auto text-right font-bold', size >= 312 ? 'text-2xl' : 'text-xl')}>{result}</output>
                        </div>
                      </div>
                      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-1">
                        {keys.map((k) => (
                          <button
                            type="button"
                            key={k}
                            aria-label={k === '⌫' ? '한 자리 지우기' : undefined}
                            className={cn(
                              'flex items-center justify-center rounded-lg font-semibold hover:bg-accent active:bg-primary/20',
                              /^[0-9.]$/.test(k) ? cn('bg-muted/50', size >= 312 ? 'text-lg' : 'text-base') : cn('bg-primary/5 text-primary', size >= 312 && 'text-base')
                            )}
                            onClick={() => press(k)}
                          >
                            {k === '⌫' ? <Delete className="size-4" /> : display(k)}
                          </button>
                        ))}
                      </div>
                      <div className="grid shrink-0 grid-cols-4 gap-1">
                        <button
                          type="button"
                          className={cn(
                            'col-span-3 flex items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-primary/10 px-1 text-xs font-bold text-primary hover:bg-primary/15',
                            size >= 312 ? 'h-10' : 'h-9'
                          )}
                          onClick={startPicking}
                        >
                          <MousePointerClick className="size-3.5 shrink-0" />
                          화면에서 금액 선택
                        </button>
                        <button
                          type="button"
                          aria-label="계산 결과"
                          className={cn('col-span-1 rounded-lg bg-primary text-lg font-bold text-primary-foreground', size >= 312 ? 'h-10' : 'h-9')}
                          onClick={() => press('=')}
                        >
                          =
                        </button>
                      </div>
                    </>
                  )}
                </div>
                {limit > minWidth && (
                  <span
                    role="presentation"
                    aria-hidden="true"
                    title="드래그하여 크기 조절"
                    className="absolute right-0.5 bottom-0.5 flex size-4 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-muted-foreground/50 transition-colors hover:text-primary"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setSizeMenu(null);
                      setResizing(true);
                      cornerResize.current = { startX: e.clientX, startY: e.clientY, startWidth: size };
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const active = cornerResize.current;
                      if (!active || !e.currentTarget.hasPointerCapture?.(e.pointerId)) return;
                      const dx = e.clientX - active.startX;
                      const dy = ((e.clientY - active.startY) * 6) / 7;
                      const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
                      resize(active.startWidth + delta);
                    }}
                    onLostPointerCapture={() => {
                      cornerResize.current = null;
                      setResizing(false);
                    }}
                  >
                    <svg viewBox="0 0 10 10" className="size-2.5 fill-none stroke-current" strokeWidth="1.5" strokeLinecap="round">
                      <path d="M9 3.5 3.5 9M9 7 7 9" />
                    </svg>
                  </span>
                )}
              </div>
            )}
          </div>,
          host
        )}
    </>
  );
}
