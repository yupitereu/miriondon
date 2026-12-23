'use client';

import {
  dialog,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  toast
} from '@repo/ui-composition';
import { Button, cn } from '@repo/ui-core';
import { useMutation } from '@tanstack/react-query';
import axios from 'axios';
import { ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';

import { apiClient } from '@/shared/api';
import { MAX_UPLOAD_TOTAL_BYTES, optimizeUploadImage } from '@/shared/lib';

type FeedbackCategory = 'bug' | 'feature' | 'other';

type AttachedImage = {
  id: string;
  file: File;
  previewUrl: string;
};

const CATEGORY_OPTIONS: readonly { value: FeedbackCategory; label: string; placeholder: string }[] = [
  {
    value: 'bug',
    label: '버그 제보',
    placeholder: '어떤 화면에서 어떤 문제가 발생했는지 알려주시면 빠르게 확인해 고칠게요.'
  },
  {
    value: 'feature',
    label: '기능 제안',
    placeholder: '불편했던 점이나 추가되었으면 하는 기능을 자유롭게 적어 주세요.'
  },
  {
    value: 'other',
    label: '기타 의견',
    placeholder: '서비스 이용 중 느낀 점이나 건의 사항을 편하게 남겨 주세요.'
  }
];

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGES = 3;
const MAX_LENGTH = 2000;
const MIN_LENGTH = 5;

export const FeedbackOverlay = ({ open, pathname, onOpenChange }: { open: boolean; pathname: string | null; onOpenChange: (open: boolean) => void }) => {
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [content, setContent] = useState('');
  const [images, setImages] = useState<AttachedImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef<AttachedImage[]>([]);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      for (const item of imagesRef.current) URL.revokeObjectURL(item.previewUrl);
    },
    []
  );

  const trimmedLength = content.trim().length;
  const activeOption = CATEGORY_OPTIONS.find((item) => item.value === category) ?? CATEGORY_OPTIONS[0]!;

  const appendImages = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setImageError(null);
    const remainingSlots = MAX_IMAGES - imagesRef.current.length;
    if (remainingSlots <= 0) {
      setImageError(`이미지는 최대 ${MAX_IMAGES}장까지 첨부할 수 있어요.`);
      return;
    }

    const validFiles = incoming.filter((file) => ALLOWED_IMAGE_TYPES.has(file.type));
    if (validFiles.length !== incoming.length) {
      setImageError('PNG, JPG 또는 WebP 이미지만 첨부할 수 있어요.');
    }
    if (validFiles.length === 0) return;

    const selected = validFiles.slice(0, remainingSlots);
    if (validFiles.length > remainingSlots) {
      setImageError(`이미지는 최대 ${MAX_IMAGES}장까지 첨부할 수 있어요.`);
    }

    const optimized = await Promise.all(selected.map((file) => optimizeUploadImage(file)));
    const currentBytes = imagesRef.current.reduce((sum, item) => sum + item.file.size, 0);
    let totalBytes = currentBytes;
    const accepted: AttachedImage[] = [];

    for (const file of optimized) {
      if (totalBytes + file.size > MAX_UPLOAD_TOTAL_BYTES) {
        setImageError('첨부 이미지는 총 4MB 이하로 올려 주세요.');
        break;
      }
      totalBytes += file.size;
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file)
      });
    }

    if (accepted.length > 0) {
      setImages((prev) => [...prev, ...accepted]);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void appendImages(files);
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedImages = Array.from(event.clipboardData.files ?? []).filter((file) => ALLOWED_IMAGE_TYPES.has(file.type));
    if (pastedImages.length > 0) {
      event.preventDefault();
      void appendImages(pastedImages);
    }
  };

  const removeImage = (id: string) => {
    setImageError(null);
    setImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const submit = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('category', category);
      formData.append('content', content.trim());
      if (pathname && pathname.startsWith('/')) {
        formData.append('pagePath', pathname);
      }
      for (const item of images) {
        formData.append('images', item.file);
      }
      await apiClient.post('/feedback', formData, { errorNotice: 'handled' });
    },
    onSuccess: () => {
      for (const item of imagesRef.current) URL.revokeObjectURL(item.previewUrl);
      setCategory('bug');
      setContent('');
      setImages([]);
      setImageError(null);
      onOpenChange(false);
      toast({ title: '소중한 의견을 전달했어요', description: '확인 후 개선에 반영할게요.' });
    },
    onError: (error) => {
      const description = axios.isAxiosError(error) ? (error.response?.data?.message ?? '잠시 후 다시 시도해 주세요.') : '잠시 후 다시 시도해 주세요.';
      void dialog.alert({ title: '의견을 전달하지 못했어요', description });
    }
  });

  if (!open) return null;

  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!submit.isPending) onOpenChange(nextOpen);
      }}
    >
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss={trimmedLength > 0 || images.length > 0}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>의견 · 버그 제보</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>베타 사용 중 발견한 오류나 개선 의견을 남겨주시면 빠르게 확인해 반영할게요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="gap-4">
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-foreground">유형</span>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="제보 유형">
              {CATEGORY_OPTIONS.map((option) => {
                const selected = option.value === category;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={submit.isPending}
                    onClick={() => setCategory(option.value)}
                    className={cn(
                      'min-h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                      selected ? 'border-primary bg-primary-tint text-primary' : 'border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground'
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="user-feedback-content" className="text-xs font-semibold text-foreground">
                내용
              </label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {content.length} / {MAX_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              id="user-feedback-content"
              rows={7}
              maxLength={MAX_LENGTH}
              value={content}
              disabled={submit.isPending}
              placeholder={activeOption.placeholder}
              onPaste={handlePaste}
              onChange={(event) => setContent(event.target.value)}
              className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:bg-muted"
            />
            {trimmedLength > 0 && trimmedLength < MIN_LENGTH ? <p className="text-xs text-muted-foreground">최소 {MIN_LENGTH}자 이상 입력해 주세요.</p> : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">스크린샷 첨부 (선택)</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {images.length} / {MAX_IMAGES}
              </span>
            </div>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" onChange={handleFileChange} />
            <div className="flex flex-wrap items-center gap-2">
              {images.map((item) => (
                <div key={item.id} className="relative size-20 overflow-hidden rounded-lg border border-border bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.previewUrl} alt="첨부 스크린샷 미리보기" className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label="첨부 이미지 삭제"
                    disabled={submit.isPending}
                    onClick={() => removeImage(item.id)}
                    className="absolute top-1 right-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/85"
                  >
                    <X aria-hidden="true" className="size-3" />
                  </button>
                </div>
              ))}
              {images.length < MAX_IMAGES ? (
                <button
                  type="button"
                  disabled={submit.isPending}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong bg-muted/30 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImagePlus aria-hidden="true" className="size-4" />
                  <span>추가</span>
                </button>
              ) : null}
            </div>
            <p className="text-[11px] text-muted-foreground">PNG, JPG, WebP · 최대 {MAX_IMAGES}장 (총 4MB 이하, 붙여넣기 지원)</p>
            {imageError ? <p className="text-xs text-destructive">{imageError}</p> : null}
          </div>
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <Button type="button" variant="outline" disabled={submit.isPending} onClick={() => onOpenChange(false)}>
            취소
          </Button>
          <Button type="button" disabled={trimmedLength < MIN_LENGTH || content.length > MAX_LENGTH || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending ? '전달 중…' : '보내기'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
