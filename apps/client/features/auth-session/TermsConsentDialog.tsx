'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/ui-core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { AUTH_ME_QUERY_KEY, useCachedSession, useLogout, useWithdrawAccount } from './index';

import { apiClient } from '@/shared/api';
import type { AuthMeResponseDto } from '@/shared/types';

const EXEMPT_PATHS = new Set(['/terms', '/privacy', '/auth']);

/** 이용약관·개인정보처리방침 미동의 로그인 사용자에게 1회성 필수 동의 모달을 표시한다. */
export const TermsConsentDialog = () => {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const session = useCachedSession(false);
  const { logout } = useLogout({
    onSuccess: () => {
      window.location.assign('/auth');
    }
  });
  const { withdraw, confirmAndWithdraw } = useWithdrawAccount();

  const [termsAgreed, setTermsAgreed] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);

  const open = !EXEMPT_PATHS.has(pathname) && Boolean(session.data && session.data.termsAccepted === false);
  const allAgreed = termsAgreed && privacyAgreed;

  const acceptMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/auth/consent', { termsAgreed: true, privacyAgreed: true });
    },
    onSuccess: () => {
      queryClient.setQueryData<AuthMeResponseDto | undefined>(AUTH_ME_QUERY_KEY, (prev) => (prev ? { ...prev, termsAccepted: true } : prev));
      setTermsAgreed(false);
      setPrivacyAgreed(false);
      toast({ title: '약관 동의를 완료했어요' });
    },
    onError: () => {
      void dialog.alert({ title: '약관 동의를 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const handleToggleAll = (checked: boolean) => {
    setTermsAgreed(checked);
    setPrivacyAgreed(checked);
  };

  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false} preventOutsideDismiss className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>서비스 이용 약관 동의</DialogTitle>
          <DialogDescription>미리온돈을 이용하려면 아래 필수 약관에 동의해 주세요.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3 py-3">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm font-semibold text-foreground">
            <Checkbox checked={allAgreed} onCheckedChange={(checked) => handleToggleAll(checked === true)} />
            <span>모두 동의</span>
          </label>
          <div className="flex flex-col gap-1 px-1">
            <div className="flex items-center justify-between gap-2">
              <label className="flex min-w-0 cursor-pointer items-center gap-2 text-xs text-foreground">
                <Checkbox checked={termsAgreed} onCheckedChange={(checked) => setTermsAgreed(checked === true)} />
                <span className="truncate">[필수] 이용약관 동의</span>
              </label>
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                보기
              </Link>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex min-w-0 cursor-pointer items-center gap-2 text-xs text-foreground">
                <Checkbox checked={privacyAgreed} onCheckedChange={(checked) => setPrivacyAgreed(checked === true)} />
                <span className="truncate">[필수] 개인정보처리방침 동의</span>
              </label>
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                보기
              </Link>
            </div>
          </div>
        </DialogBody>
        <DialogFooter className="flex flex-row items-center justify-between gap-2">
          <div className="flex shrink-0 items-center justify-start gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={logout.isPending || withdraw.isPending || acceptMutation.isPending}
              onClick={() => logout.mutate()}
            >
              로그아웃
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={logout.isPending || withdraw.isPending || acceptMutation.isPending}
              onClick={() => void confirmAndWithdraw()}
            >
              회원 탈퇴
            </Button>
          </div>
          <Button type="button" className="shrink-0 whitespace-nowrap" disabled={!allAgreed || logout.isPending || withdraw.isPending || acceptMutation.isPending} onClick={() => acceptMutation.mutate()}>
            {acceptMutation.isPending ? '저장 중...' : '동의하고 시작하기'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
