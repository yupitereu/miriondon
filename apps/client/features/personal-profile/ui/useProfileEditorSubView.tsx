'use client';

import { ProfileAvatar, ProfileAvatarColorPicker, dialog, type ProfileAvatarColor } from '@repo/ui-composition';
import { Button, Input } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowLeft, ImagePlus, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';

import { AUTH_ME_QUERY_KEY, PROFILE_QUERY_KEY, setProfileHint } from '@/features/auth-session';
import { apiAssetUrl, apiClient } from '@/shared/api';
import { MAX_UPLOAD_TOTAL_BYTES } from '@/shared/lib';
import type { AuthMeResponseDto, ProfileSettingsDto } from '@/shared/types';
import { useUnsavedChanges } from '@/shared/ui';

const PROFILE_COLORS = ['wine', 'rose', 'coral', 'amber', 'mint', 'teal', 'sky', 'indigo', 'lavender', 'stone', 'white', 'black'] as const;

export type ProfileEditorInput = {
  name: string;
  email: string;
  avatarColor: ProfileAvatarColor;
  avatarSrc: string | null;
  avatarFile?: File | null;
};

/**
 * 문자열로 저장된 아바타 색상을 유효한 `ProfileAvatarColor` 프리셋으로 정규화한다.
 */
export const parseProfileAvatarColor = (value?: string | null): ProfileAvatarColor => PROFILE_COLORS.find((color) => color === value) ?? 'wine';

/**
 * 내 정보 수정과 가계부 구성원 관리(본인) 모달에서 공통으로 사용하는 프로필 편집 서브뷰 훅.
 */
export const useProfileEditorSubView = (options?: { onSaved?: (profile: ProfileEditorInput) => void }) => {
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<ProfileEditorInput | null>(null);
  const [initialEditor, setInitialEditor] = useState<ProfileEditorInput | null>(null);
  const hasChanges = Boolean(
    editor &&
    initialEditor &&
    (editor.name.trim() !== initialEditor.name.trim() ||
      editor.email.trim() !== initialEditor.email.trim() ||
      editor.avatarColor !== initialEditor.avatarColor ||
      editor.avatarSrc !== initialEditor.avatarSrc ||
      Boolean(editor.avatarFile))
  );
  useUnsavedChanges(hasChanges);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const formId = useId();
  const nameId = useId();
  const emailId = useId();

  const clearPreview = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  };

  const resetEditor = () => {
    clearPreview();
    setEditor(null);
    setInitialEditor(null);
  };

  const save = useMutation({
    scope: { id: 'personal-profile-settings' },
    mutationFn: async (body: ProfileEditorInput) => {
      const form = new FormData();
      form.set('name', body.name);
      form.set('email', body.email);
      form.set('avatarColor', body.avatarColor);
      form.set('avatarMode', body.avatarSrc ? 'image' : 'color');
      if (body.avatarFile) form.set('avatar', body.avatarFile);
      const { data } = await apiClient.patch<{ ok: boolean; avatarSrc: string | null }>('/profile', form, { errorNotice: 'handled' });
      return data;
    },
    onSuccess: (result, profile) => {
      clearPreview();
      const savedProfile = { ...profile, avatarSrc: result.avatarSrc, avatarFile: null };
      setProfileHint(result.avatarSrc, profile.avatarColor, profile.name, profile.email);
      queryClient.setQueryData<ProfileSettingsDto>(PROFILE_QUERY_KEY, (current) => (current ? { ...current, avatarColor: profile.avatarColor, avatarSrc: result.avatarSrc } : current));
      queryClient.setQueryData<AuthMeResponseDto>(AUTH_ME_QUERY_KEY, (current) => (current ? { ...current, displayName: profile.name.trim(), email: profile.email } : current));
      void queryClient.invalidateQueries({ queryKey: ['member-profiles'] });
      setEditor(null);
      setInitialEditor(null);
      options?.onSaved?.(savedProfile);
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const handleImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editor) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      await dialog.alert({ title: '사진을 확인해 주세요', description: 'PNG, JPG 또는 WebP 사진을 선택해 주세요.' });
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 160;
      const context = canvas.getContext('2d');
      if (context) {
        const size = Math.min(image.width, image.height);
        context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 160, 160);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              void dialog.alert({ title: '사진을 처리하지 못했어요' });
              return;
            }
            if (blob.size > MAX_UPLOAD_TOTAL_BYTES) {
              void dialog.alert({ title: '사진을 확인해 주세요', description: '변환된 사진이 4MB를 초과했어요. 다른 사진을 선택해 주세요.' });
              return;
            }
            const avatarFile = new File([blob], 'profile.webp', { type: 'image/webp' });
            const previewUrl = URL.createObjectURL(avatarFile);
            clearPreview();
            previewUrlRef.current = previewUrl;
            setEditor((prev) => (prev ? { ...prev, avatarSrc: previewUrl, avatarFile } : prev));
          },
          'image/webp',
          0.8
        );
      }
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      void dialog.alert({ title: '사진을 불러오지 못했어요' });
    };
    image.src = url;
  };

  const titleContent = (
    <span className="flex items-center gap-1.5">
      <button type="button" aria-label="돌아가기" onClick={resetEditor} className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
        <ArrowLeft className="size-4" />
      </button>
      프로필 수정
    </span>
  );

  const bodyContent = editor ? (
    <form
      id={formId}
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!hasChanges) return;
        save.mutate({ ...editor, name: editor.name.trim(), email: editor.email.trim() });
      }}
    >
      <div className="flex justify-center">
        <div className="relative shrink-0">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => void handleImage(event)} aria-label="프로필 사진 업로드" />
          <button
            type="button"
            aria-label={editor.avatarSrc ? '프로필 사진 변경' : '프로필 사진 선택'}
            onClick={() => fileRef.current?.click()}
            className="relative inline-flex cursor-pointer rounded-full"
          >
            <ProfileAvatar name={editor.name} src={apiAssetUrl(editor.avatarSrc)} color={editor.avatarColor} className="size-14 text-base" />
            <span className="absolute -right-0.5 -bottom-0.5 inline-flex size-5 items-center justify-center rounded-full border border-border-strong bg-surface-elevated">
              <ImagePlus className="size-3" />
            </span>
          </button>
          {editor.avatarSrc && (
            <button
              type="button"
              aria-label="사진 제거"
              onClick={() => {
                clearPreview();
                setEditor({ ...editor, avatarSrc: null, avatarFile: null });
              }}
              className="absolute top-0 -right-0.5 inline-flex size-5 items-center justify-center rounded-full border bg-surface-elevated"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-xs font-semibold">프로필 색상</span>
        <ProfileAvatarColorPicker
          value={editor.avatarColor}
          onChange={(avatarColor) => {
            if (avatarColor !== editor.avatarColor) clearPreview();
            setEditor({ ...editor, avatarColor, avatarSrc: avatarColor === editor.avatarColor ? editor.avatarSrc : null, avatarFile: avatarColor === editor.avatarColor ? editor.avatarFile : null });
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={nameId} className="text-xs font-semibold">
          내 이름
        </label>
        <Input id={nameId} required maxLength={30} value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={emailId} className="text-xs font-semibold">
          이메일
        </label>
        <Input id={emailId} type="email" required maxLength={120} value={editor.email} onChange={(event) => setEditor({ ...editor, email: event.target.value })} />
      </div>
      <p className="text-xs text-muted-foreground">변경한 프로필은 참여 중인 모든 가계부에도 함께 반영돼요.</p>
    </form>
  ) : null;

  const footerContent = (
    <>
      <Button type="button" variant="outline" onClick={resetEditor}>
        취소
      </Button>
      <Button type="submit" form={formId} disabled={save.isPending || !hasChanges}>
        저장
      </Button>
    </>
  );

  return {
    editing: Boolean(editor),
    saving: save.isPending,
    openEdit: (initial: ProfileEditorInput) => {
      clearPreview();
      setEditor(initial);
      setInitialEditor(initial);
    },
    reset: resetEditor,
    titleContent,
    bodyContent,
    footerContent
  };
};
