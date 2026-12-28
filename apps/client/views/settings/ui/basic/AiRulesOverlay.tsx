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
import { Button } from '@repo/ui-core';
import { useMutation, useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { apiClient } from '@/shared/api';
import type { AiRulesDto, UpdateAiRulesRequest } from '@/shared/types';
import { useUnsavedChanges } from '@/shared/ui';

const DEFAULT_RULE_MAX_LENGTH = 1000;

/** 설정을 연 참여자에게만 규칙을 불러오고 닫을 때 초안과 캐시를 비운다. */
export const AiRulesOverlay = ({
  addition,
  ledgerId,
  memberId,
  canManage,
  onClose
}: {
  addition?: { scope: 'personal' | 'shared'; text: string };
  ledgerId: string;
  memberId: string;
  canManage: boolean;
  onClose: () => void;
}) => {
  const url = `/ledgers/${ledgerId}/ai/rules`;
  const query = useQuery({
    queryKey: ['ledgers', ledgerId, 'ai-rules', memberId],
    queryFn: async () => (await apiClient.get<AiRulesDto>(url, { errorNotice: 'handled' })).data,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const [draft, setDraft] = useState<AiRulesDto | null>(null);
  // 제안 문구는 기존 규칙 뒤에 붙인다. 원문과 버전은 직접 조회한 값만 사용한다.
  const original = query.data;
  const rules =
    draft ??
    (addition && original && (addition.scope === 'personal' || canManage) ? { ...original, [addition.scope]: [original[addition.scope], addition.text].filter(Boolean).join('\n') } : original);
  const dirty = Boolean(rules && (rules.personal.trim() !== original?.personal || (canManage && rules.shared.trim() !== original?.shared)));
  useUnsavedChanges(dirty);
  const save = useMutation({
    mutationFn: (input: UpdateAiRulesRequest) => apiClient.patch(url, input, { errorNotice: 'handled' }),
    onSuccess: () => {
      toast({ title: '꿀이 규칙을 저장했어요' });
      onClose();
    },
    onError: (error) => {
      void dialog.alert({
        title: '규칙을 저장하지 못했어요',
        description: axios.isAxiosError(error) ? (error.response?.data?.message ?? '잠시 후 다시 시도해 주세요.') : '잠시 후 다시 시도해 주세요.'
      });
    }
  });

  const close = async () => {
    if (save.isPending) return;
    if (dirty && !(await dialog.confirm({ title: '작성한 규칙을 버릴까요?', description: '저장하지 않은 변경 사항이 사라져요.', confirmText: '버리기' }))) return;
    onClose();
  };

  return (
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <ResponsiveOverlayContent preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>AI 비서 꿀이 규칙</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>이 가계부에서 다음 질문부터 적용해요. 두 규칙이 다르면 공통 규칙을 우선해요.</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="gap-5">
          {query.isError ? (
            <Button type="button" variant="outline" onClick={() => void query.refetch()}>
              규칙 다시 불러오기
            </Button>
          ) : (
            <>
              {(['shared', 'personal'] as const).map((scope) => {
                const shared = scope === 'shared';
                const readOnly = shared && !canManage;
                const value = rules?.[scope] ?? '';
                const maxLength = rules?.maxLength ?? DEFAULT_RULE_MAX_LENGTH;
                return (
                  <div key={scope} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-sm font-semibold" htmlFor={`ai-rule-${scope}`}>
                        {shared ? '공통 규칙' : '내 규칙'}
                      </label>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {value.length} / {maxLength}
                      </span>
                    </div>
                    <p id={`ai-rule-help-${scope}`} className="text-xs text-muted-foreground">
                      {shared ? '모두에게 적용되며 소유자와 관리자만 수정할 수 있어요.' : '이 가계부에서 나만 보고 수정할 수 있어요.'}
                    </p>
                    <textarea
                      id={`ai-rule-${scope}`}
                      aria-describedby={`ai-rule-help-${scope}`}
                      className="w-full resize-y rounded-md border border-border-strong bg-card px-3 py-2 text-base md:text-sm read-only:bg-muted disabled:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      rows={4}
                      value={value}
                      maxLength={maxLength}
                      readOnly={readOnly}
                      disabled={!rules || save.isPending}
                      placeholder={readOnly ? '등록된 공통 규칙이 없어요.' : shared ? '예: 마트에서 장을 본 내역은 식비로 분류해 줘.' : '예: 결산은 남은 생활비부터 짧게 알려줘.'}
                      onChange={(event) => {
                        if (rules) setDraft({ ...rules, [scope]: event.target.value });
                      }}
                    />
                  </div>
                );
              })}
              <p className="text-xs leading-relaxed text-muted-foreground">질문할 때 규칙도 OpenAI에 전달돼요. 계좌번호나 비밀번호는 적지 마세요. 규칙으로 서비스 정책이나 권한을 바꿀 수 없어요.</p>
            </>
          )}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <Button type="button" variant="outline" disabled={save.isPending} onClick={() => void close()}>
            취소
          </Button>
          <Button
            type="button"
            disabled={!dirty || save.isPending || Boolean(rules && (rules.personal.length > rules.maxLength || rules.shared.length > rules.maxLength))}
            onClick={() => {
              if (rules && dirty) save.mutate({ revision: rules.revision, personal: rules.personal.trim(), ...(canManage ? { shared: rules.shared.trim() } : {}) });
            }}
          >
            {save.isPending ? '저장 중…' : '저장'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
