'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Badge, Button } from '@repo/ui-core';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileSpreadsheet, FileText, Paperclip, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import {
  buildChatFilePreview,
  createPreviewObjectUrl,
  formatFileSize,
  MAX_PREVIEW_ROWS,
  revokePreviewObjectUrl,
  type ChatFilePreviewData
} from '../model/chat-file-preview';

import { restoreChatFile } from '@/shared/lib';
import { useDeferredOverlayClose } from '@/shared/ui';

export type ChatFilePreviewState = {
  file: File;
  reattachFile?: File;
  items?: ChatFilePreviewState[];
  index?: number;
};

/** 전송 전 첨부 이미지 썸네일. 클릭하면 크게 보고, 우상단 버튼으로 제거한다. */
export const PendingImageThumb = ({ file, onRemove, onPreview }: { file: File; onRemove: () => void; onPreview: (preview: ChatFilePreviewState) => void }) => {
  const url = useMemo(() => createPreviewObjectUrl(file), [file]);

  useEffect(() => {
    return () => revokePreviewObjectUrl(url);
  }, [url]);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label={`${file.name} 미리보기`}
        title={file.name}
        onClick={() => onPreview({ file })}
        className="block size-14 cursor-pointer overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-2 focus-visible:outline-primary"
      >
        {url ? <img src={url} alt={file.name} className="size-full object-cover" /> : null}
        <span className="sr-only">{file.name}</span>
      </button>
      <button
        type="button"
        aria-label={`${file.name} 첨부 제거`}
        onClick={onRemove}
        className="absolute -top-1.5 -right-1.5 inline-flex size-5 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground shadow-xs hover:bg-muted"
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </div>
  );
};

/** 전송 완료된 첨부 항목. 현재 세션에 보관된 이미지는 썸네일로, 문서·표 파일은 미리보기 배지로 표시한다. */
export const SentAttachmentItem = ({
  ledgerId,
  attachmentId,
  fileName,
  canSend,
  onReattach,
  onMissingFile,
  onPreview
}: {
  ledgerId: string | null;
  attachmentId?: string;
  fileName: string;
  canSend: boolean;
  onReattach: (file: File) => void;
  onMissingFile: () => void;
  onPreview: (preview: ChatFilePreviewState) => void;
}) => {
  const cacheKey = ledgerId && attachmentId ? `${ledgerId}:${attachmentId}` : null;
  const [restored, setRestored] = useState<{ key: string; file: File; imageUrl: string | null } | null>(null);

  useEffect(() => {
    if (!ledgerId || !attachmentId || !cacheKey) return;
    let active = true;
    let imageUrl: string | null = null;
    void restoreChatFile(ledgerId, attachmentId).then((file) => {
      if (!active || !file) return;
      if (file.type.startsWith('image/')) {
        imageUrl = createPreviewObjectUrl(file);
      }
      setRestored({ key: cacheKey, file, imageUrl });
    });
    return () => {
      active = false;
      revokePreviewObjectUrl(imageUrl);
    };
  }, [ledgerId, attachmentId, cacheKey]);

  const activeRestored = cacheKey && restored?.key === cacheKey ? restored : null;

  if (activeRestored?.imageUrl) {
    return (
      <button
        type="button"
        aria-label={`${fileName} 미리보기`}
        title={fileName}
        onClick={() => onPreview({ file: activeRestored.file, reattachFile: activeRestored.file })}
        className="block cursor-pointer overflow-hidden rounded-xl border border-border bg-muted transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <img src={activeRestored.imageUrl} alt={fileName} className="max-h-36 max-w-[12rem] object-cover" />
      </button>
    );
  }

  if (activeRestored) {
    return (
      <button
        type="button"
        aria-label={`${fileName} 미리보기`}
        title="미리보기"
        onClick={() => onPreview({ file: activeRestored.file, reattachFile: activeRestored.file })}
        className="cursor-pointer"
      >
        <Badge variant="neutral" size="sm" className="max-w-[12rem] gap-1 truncate">
          <FileText aria-hidden="true" className="size-2.5 shrink-0" />
          <span className="truncate">{fileName}</span>
        </Badge>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={`${fileName} 다시 첨부`}
      title="다시 첨부"
      disabled={!canSend}
      onClick={async () => {
        const file = attachmentId && ledgerId ? await restoreChatFile(ledgerId, attachmentId) : undefined;
        if (file) onReattach(file);
        else onMissingFile();
      }}
    >
      <Badge variant="neutral" size="sm" className="max-w-[12rem] gap-1 truncate">
        <Paperclip aria-hidden="true" className="size-2.5 shrink-0" />
        <span className="truncate">{fileName}</span>
      </Badge>
    </button>
  );
};

/** 첨부 파일(이미지·PDF·CSV·HTML형 XLS) 미리보기 모달. */
export const ChatImagePreviewOverlay = ({
  preview,
  canReattach,
  onClose,
  onReattach
}: {
  preview: ChatFilePreviewState;
  canReattach: boolean;
  onClose: () => void;
  onReattach: (file: File) => void;
}) => {
  const gallery = preview.items && preview.items.length > 1 ? preview.items : null;
  const [indexState, setIndexState] = useState<{ source: ChatFilePreviewState; index: number }>(() => ({ source: preview, index: preview.index ?? 0 }));
  const activeIndex = indexState.source === preview ? indexState.index : (preview.index ?? 0);
  const currentItem = gallery ? (gallery[activeIndex] ?? preview) : preview;
  const [loaded, setLoaded] = useState<{ file: File; data: ChatFilePreviewData } | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartRef = useRef<{ id: number; x: number } | null>(null);
  const isImageGallery = Boolean(gallery && gallery.every((item) => item.file.type.startsWith('image/')));

  const moveIndex = (delta: number) => {
    if (!gallery) return;
    const next = Math.max(0, Math.min(gallery.length - 1, activeIndex + delta));
    setIndexState({ source: preview, index: next });
  };

  const galleryUrls = useMemo(() => {
    const nextMap = new Map<File, string>();
    if (!isImageGallery || !gallery) return nextMap;
    for (const item of gallery) {
      const url = createPreviewObjectUrl(item.file);
      if (url) nextMap.set(item.file, url);
    }
    return nextMap;
  }, [isImageGallery, gallery]);

  useEffect(() => {
    return () => {
      for (const url of galleryUrls.values()) revokePreviewObjectUrl(url);
    };
  }, [galleryUrls]);

  const handleCarouselPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isImageGallery || !gallery) return;
    pointerStartRef.current = { id: event.pointerId, x: event.clientX };
    setIsDragging(true);
    setDragOffset(0);
  };

  const handleCarouselPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== event.pointerId || !gallery) return;
    const raw = event.clientX - start.x;
    const atStart = activeIndex === 0 && raw > 0;
    const atEnd = activeIndex === gallery.length - 1 && raw < 0;
    setDragOffset(atStart || atEnd ? raw * 0.25 : raw);
  };

  const handleCarouselPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== event.pointerId) return;
    const delta = event.clientX - start.x;
    pointerStartRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
    if (gallery && Math.abs(delta) > 45) {
      moveIndex(delta < 0 ? 1 : -1);
    }
  };

  useEffect(() => {
    if (!gallery) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndexState((prev) => {
          const base = prev.source === preview ? prev.index : (preview.index ?? 0);
          return { source: preview, index: Math.max(0, base - 1) };
        });
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIndexState((prev) => {
          const base = prev.source === preview ? prev.index : (preview.index ?? 0);
          return { source: preview, index: Math.min(gallery.length - 1, base + 1) };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gallery, preview]);

  useEffect(() => {
    if (isImageGallery) return;
    let active = true;
    let objectUrl: string | null = null;
    void buildChatFilePreview(currentItem.file).then((data) => {
      if (!active) {
        revokePreviewObjectUrl(data.url);
        return;
      }
      objectUrl = data.url;
      setLoaded({ file: currentItem.file, data });
    });
    return () => {
      active = false;
      revokePreviewObjectUrl(objectUrl);
    };
  }, [currentItem.file, isImageGallery]);

  const data = loaded?.file === currentItem.file ? loaded.data : null;
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(onClose);

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(nextOpen) => (!nextOpen ? requestClose() : undefined)}>
      <ResponsiveOverlayContent size="lg" data-dialog="">
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle className="truncate pr-6">
            {currentItem.file.name}
            {gallery ? (
              <span className="ml-2 text-xs font-medium text-muted-foreground tabular-nums">
                {activeIndex + 1} / {gallery.length}
              </span>
            ) : null}
          </ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName="gap-3" dialogClassName="gap-3">
          {isImageGallery && gallery ? (
            <div className="relative flex flex-col gap-2">
              <div
                className="relative overflow-hidden rounded-lg touch-pan-y select-none"
                onPointerDown={handleCarouselPointerDown}
                onPointerMove={handleCarouselPointerMove}
                onPointerUp={handleCarouselPointerEnd}
                onPointerCancel={handleCarouselPointerEnd}
              >
                <div
                  className={isDragging ? 'flex' : 'flex transition-transform duration-300 ease-out'}
                  style={{ transform: `translateX(calc(-${activeIndex * 100}% + ${dragOffset}px))` }}
                >
                  {gallery.map((item, idx) => {
                    const url = galleryUrls.get(item.file);
                    return (
                      <div key={`${item.file.name}-${idx}`} className="flex w-full shrink-0 items-center justify-center">
                        {url ? (
                          <img src={url} alt={item.file.name} draggable={false} className="max-h-[70vh] w-auto max-w-full rounded-lg border border-border object-contain" />
                        ) : (
                          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">미리보기를 불러오는 중…</div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {activeIndex > 0 ? (
                  <button
                    type="button"
                    aria-label="이전 이미지"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => moveIndex(-1)}
                    className="absolute top-1/2 left-2 z-10 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated/90 text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                  </button>
                ) : null}
                {activeIndex < gallery.length - 1 ? (
                  <button
                    type="button"
                    aria-label="다음 이미지"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => moveIndex(1)}
                    className="absolute top-1/2 right-2 z-10 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated/90 text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </button>
                ) : null}
              </div>
              <div className="flex items-center justify-center gap-1.5" aria-label="이미지 순서">
                {gallery.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`${idx + 1}번째 이미지 보기`}
                    aria-current={idx === activeIndex ? 'true' : undefined}
                    onClick={() => setIndexState({ source: preview, index: idx })}
                    className={
                      idx === activeIndex
                        ? 'h-1.5 w-4 cursor-pointer rounded-full bg-primary transition-all'
                        : 'size-1.5 cursor-pointer rounded-full bg-muted-foreground/40 transition-all hover:bg-muted-foreground/70'
                    }
                  />
                ))}
              </div>
            </div>
          ) : !data ? (
            <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">미리보기를 불러오는 중…</div>
          ) : data.kind === 'image' ? (
            <div className="relative flex items-center justify-center">
              {gallery ? (
                <button
                  type="button"
                  aria-label="이전 이미지"
                  onClick={() => moveIndex(-1)}
                  className="absolute left-2 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated/90 text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                </button>
              ) : null}
              <img src={data.url} alt={currentItem.file.name} className="max-h-[70vh] w-auto max-w-full rounded-lg border border-border object-contain" />
              {gallery ? (
                <button
                  type="button"
                  aria-label="다음 이미지"
                  onClick={() => moveIndex(1)}
                  className="absolute right-2 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-surface-elevated/90 text-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>
          ) : data.kind === 'pdf' ? (
            <>
              <iframe src={data.url} title={preview.file.name} className="hidden h-[65vh] w-full rounded-lg border border-border bg-white md:block" />
              <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-8 text-center md:hidden">
                <FileText aria-hidden="true" className="size-8 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-foreground break-all">{preview.file.name}</p>
                  <p className="text-xs text-muted-foreground break-keep">모바일에서는 브라우저 기본 뷰어로 열어야 모든 페이지를 선명하게 볼 수 있어요.</p>
                </div>
                <Button asChild type="button" variant="primary" size="sm">
                  <a href={data.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    PDF 열기
                  </a>
                </Button>
              </div>
            </>
          ) : data.kind === 'table' ? (
            <div className="space-y-2">
              <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  {data.rows[0] ? (
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b border-border">
                        {data.rows[0].map((cell, colIdx) => (
                          <th key={colIdx} className="whitespace-nowrap px-2.5 py-2 font-semibold text-foreground">
                            {cell || '—'}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  ) : null}
                  <tbody className="divide-y divide-border bg-card">
                    {data.rows.slice(1).map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {row.map((cell, colIdx) => (
                          <td key={colIdx} className="whitespace-nowrap px-2.5 py-1.5 text-foreground tabular-nums">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.truncated ? <p className="text-xs text-muted-foreground">상위 {MAX_PREVIEW_ROWS}행만 미리보기로 표시해요.</p> : null}
            </div>
          ) : data.kind === 'text' ? (
            <div className="space-y-2">
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">{data.text}</pre>
              {data.truncated ? <p className="text-xs text-muted-foreground">앞부분만 미리보기로 표시해요.</p> : null}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 py-8 text-center">
              <FileSpreadsheet aria-hidden="true" className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground break-all">{preview.file.name}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{formatFileSize(preview.file.size)}</p>
              <p className="text-xs text-muted-foreground break-keep">{data.reason}</p>
            </div>
          )}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter className="gap-2">
          {data?.url && data.kind !== 'image' ? (
            <Button asChild type="button" variant="outline">
              <a href={data.url} download={data.kind === 'pdf' ? undefined : preview.file.name} target={data.kind === 'pdf' ? '_blank' : undefined} rel={data.kind === 'pdf' ? 'noopener noreferrer' : undefined}>
                {data.kind === 'pdf' ? <ExternalLink aria-hidden="true" className="size-3.5" /> : <Download aria-hidden="true" className="size-3.5" />}
                {data.kind === 'pdf' ? '새 탭에서 열기' : '다운로드'}
              </a>
            </Button>
          ) : null}
          {currentItem.reattachFile && canReattach ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (currentItem.reattachFile) onReattach(currentItem.reattachFile);
                onClose();
              }}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              다시 첨부
            </Button>
          ) : null}
          <Button type="button" variant="primary" onClick={onClose}>
            닫기
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
