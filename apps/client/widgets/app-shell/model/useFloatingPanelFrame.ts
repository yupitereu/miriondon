'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export type FloatingPanelFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';
const VIEWPORT_PADDING = 8;
const DEFAULT_MARGIN = 32;
const DEFAULT_WIDTH = 432; // 27rem
const DEFAULT_HEIGHT = 768; // 48rem

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

const getMinSize = () => {
  if (typeof window === 'undefined') return { minWidth: DEFAULT_WIDTH, minHeight: DEFAULT_HEIGHT };
  return {
    minWidth: Math.min(DEFAULT_WIDTH, Math.max(240, window.innerWidth - DEFAULT_MARGIN)),
    minHeight: Math.min(DEFAULT_HEIGHT, Math.max(240, window.innerHeight - DEFAULT_MARGIN))
  };
};

const clampFrameToViewport = (frame: FloatingPanelFrame): FloatingPanelFrame => {
  if (typeof window === 'undefined') return frame;
  const { minWidth, minHeight } = getMinSize();
  const maxWidth = Math.max(minWidth, window.innerWidth - VIEWPORT_PADDING * 2);
  const maxHeight = Math.max(minHeight, window.innerHeight - VIEWPORT_PADDING * 2);
  const width = clamp(Math.round(frame.width), minWidth, maxWidth);
  const height = clamp(Math.round(frame.height), minHeight, maxHeight);
  const x = clamp(Math.round(frame.x), VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING);
  const y = clamp(Math.round(frame.y), VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING);
  return { x, y, width, height };
};

const readStoredFrame = (storageKey: string): FloatingPanelFrame | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FloatingPanelFrame> | null;
    if (
      !parsed ||
      typeof parsed.x !== 'number' ||
      typeof parsed.y !== 'number' ||
      typeof parsed.width !== 'number' ||
      typeof parsed.height !== 'number' ||
      !Number.isFinite(parsed.x) ||
      !Number.isFinite(parsed.y) ||
      !Number.isFinite(parsed.width) ||
      !Number.isFinite(parsed.height)
    ) {
      return null;
    }
    return clampFrameToViewport({ x: parsed.x, y: parsed.y, width: parsed.width, height: parsed.height });
  } catch {
    return null;
  }
};

const writeStoredFrame = (storageKey: string, frame: FloatingPanelFrame | null) => {
  if (typeof window === 'undefined') return;
  try {
    if (frame) window.sessionStorage.setItem(storageKey, JSON.stringify(frame));
    else window.sessionStorage.removeItem(storageKey);
  } catch {
    // sessionStorage quota/access error is non-fatal
  }
};

type InteractionState =
  | {
      mode: 'drag';
      pointerId: number;
      startX: number;
      startY: number;
      startFrame: FloatingPanelFrame;
      moved: boolean;
    }
  | {
      mode: 'resize';
      direction: ResizeDirection;
      pointerId: number;
      startX: number;
      startY: number;
      startFrame: FloatingPanelFrame;
      moved: boolean;
    };

export const useFloatingPanelFrame = (panelRef: RefObject<HTMLElement | null>, storageKey: string) => {
  const [isDesktop, setIsDesktop] = useState(false);
  const [frame, setFrame] = useState<FloatingPanelFrame | null>(null);
  const [interacting, setInteracting] = useState(false);
  const interactionRef = useRef<InteractionState | null>(null);
  const latestFrameRef = useRef<FloatingPanelFrame | null>(null);

  useEffect(() => {
    latestFrameRef.current = frame;
  }, [frame]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DESKTOP_MEDIA_QUERY);
    if (!media) return;
    const syncDesktop = () => {
      const matches = media.matches;
      setIsDesktop(matches);
      if (matches) {
        setFrame((prev) => (prev ? clampFrameToViewport(prev) : readStoredFrame(storageKey)));
      }
    };
    syncDesktop();
    const handleResize = () => {
      setFrame((prev) => (prev ? clampFrameToViewport(prev) : prev));
    };
    media.addEventListener('change', syncDesktop);
    window.addEventListener('resize', handleResize);
    return () => {
      media.removeEventListener('change', syncDesktop);
      window.removeEventListener('resize', handleResize);
    };
  }, [storageKey]);

  const readCurrentFrame = useCallback((): FloatingPanelFrame | null => {
    const el = panelRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  }, [panelRef]);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const active = interactionRef.current;
    if (!active || active.pointerId !== event.pointerId) return;

    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    active.moved = true;

    const { startFrame } = active;
    if (active.mode === 'drag') {
      const next = clampFrameToViewport({
        x: startFrame.x + dx,
        y: startFrame.y + dy,
        width: startFrame.width,
        height: startFrame.height
      });
      latestFrameRef.current = next;
      setFrame(next);
      return;
    }

    const { direction } = active;
    const { minWidth, minHeight } = getMinSize();
    let x = startFrame.x;
    let y = startFrame.y;
    let width = startFrame.width;
    let height = startFrame.height;

    if (direction.includes('e')) {
      width = clamp(startFrame.width + dx, minWidth, window.innerWidth - startFrame.x - VIEWPORT_PADDING);
    }
    if (direction.includes('s')) {
      height = clamp(startFrame.height + dy, minHeight, window.innerHeight - startFrame.y - VIEWPORT_PADDING);
    }
    if (direction.includes('w')) {
      const right = startFrame.x + startFrame.width;
      x = clamp(startFrame.x + dx, VIEWPORT_PADDING, right - minWidth);
      width = right - x;
    }
    if (direction.includes('n')) {
      const bottom = startFrame.y + startFrame.height;
      y = clamp(startFrame.y + dy, VIEWPORT_PADDING, bottom - minHeight);
      height = bottom - y;
    }

    const next = clampFrameToViewport({ x, y, width, height });
    latestFrameRef.current = next;
    setFrame(next);
  }, []);

  const finishInteraction = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const active = interactionRef.current;
      if (!active || active.pointerId !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      interactionRef.current = null;
      setInteracting(false);
      if (active.moved && latestFrameRef.current) {
        writeStoredFrame(storageKey, latestFrameRef.current);
      }
    },
    [storageKey]
  );

  const handleDragStart = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!isDesktop || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, [role="button"]')) return;
      const startFrame = readCurrentFrame();
      if (!startFrame) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      interactionRef.current = {
        mode: 'drag',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startFrame,
        moved: false
      };
      setInteracting(true);
    },
    [isDesktop, readCurrentFrame]
  );

  const createResizeHandlers = useCallback(
    (direction: ResizeDirection) => ({
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (!isDesktop || event.button !== 0) return;
        const startFrame = readCurrentFrame();
        if (!startFrame) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        interactionRef.current = {
          mode: 'resize',
          direction,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startFrame,
          moved: false
        };
        setInteracting(true);
      },
      onPointerMove: handlePointerMove,
      onPointerUp: finishInteraction,
      onPointerCancel: finishInteraction
    }),
    [finishInteraction, handlePointerMove, isDesktop, readCurrentFrame]
  );

  const resetFrame = useCallback(() => {
    latestFrameRef.current = null;
    setFrame(null);
    writeStoredFrame(storageKey, null);
  }, [storageKey]);

  const panelStyle: CSSProperties | undefined =
    isDesktop && frame
      ? {
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height
        }
      : undefined;

  return {
    isDesktop,
    interacting,
    hasCustomFrame: isDesktop && frame !== null,
    panelStyle,
    dragHandlers: {
      onPointerDown: handleDragStart,
      onPointerMove: handlePointerMove,
      onPointerUp: finishInteraction,
      onPointerCancel: finishInteraction
    },
    createResizeHandlers,
    resetFrame
  };
};
