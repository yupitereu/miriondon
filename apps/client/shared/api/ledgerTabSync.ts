import type { QueryClient } from '@tanstack/react-query';

const CHANNEL_NAME = 'miriondon:ledger-sync';
const STORAGE_KEY = 'miriondon:ledger-sync';
const MUTATING_METHODS = new Set(['post', 'patch', 'put', 'delete']);

type LedgerSyncMessage = {
  senderId: string;
  ledgerId: string;
  at: number;
};

const createTabId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

/** 변경 요청 URL에서 대상 가계부 ID(`/ledgers/:ledgerId/...`)를 추출한다. */
export const extractMutatedLedgerId = (method: string | undefined, requestUrl: string | undefined, baseURL?: string): string | null => {
  if (!method || !MUTATING_METHODS.has(method.toLowerCase()) || !requestUrl) return null;
  try {
    const fallbackOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(requestUrl, baseURL ?? fallbackOrigin);
    const match = parsed.pathname.match(/^\/ledgers\/([^/]+)(?:\/|$)/);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
};

/** 다른 탭에서 특정 가계부 데이터가 변경됐을 때 해당 가계부 캐시를 무효화한다. */
export const invalidateLedgerQueriesAcrossTab = (queryClient: QueryClient, ledgerId: string) => {
  const predicate = (query: { queryKey: readonly unknown[] }) => query.queryKey.includes(ledgerId);
  queryClient.removeQueries({ predicate, type: 'inactive' });
  void queryClient.invalidateQueries({ predicate });
};

/**
 * 동일 브라우저의 다른 탭과 가계부별 데이터 변경 알림을 주고받는다.
 * BroadcastChannel을 우선 사용하고, 미지원 환경에서는 localStorage storage 이벤트를 폴백으로 사용한다.
 */
export const setupLedgerTabSync = (queryClient: QueryClient): { notifyLedgerChanged: (ledgerId: string) => void; cleanup: () => void } => {
  if (typeof window === 'undefined') {
    return { notifyLedgerChanged: () => {}, cleanup: () => {} };
  }

  const senderId = createTabId();

  const handleIncoming = (payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const msg = payload as Partial<LedgerSyncMessage>;
    if (!msg.ledgerId || typeof msg.ledgerId !== 'string' || msg.senderId === senderId) return;
    invalidateLedgerQueriesAcrossTab(queryClient, msg.ledgerId);
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.addEventListener('message', (event) => handleIncoming(event.data));
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      handleIncoming(JSON.parse(event.newValue));
    } catch {
      // 손상된 스토리지 페이로드는 무시한다.
    }
  };
  window.addEventListener('storage', onStorage);

  const notifyLedgerChanged = (ledgerId: string) => {
    if (!ledgerId) return;
    const message: LedgerSyncMessage = { senderId, ledgerId, at: Date.now() };
    if (channel) {
      try {
        channel.postMessage(message);
        return;
      } catch {
        // BroadcastChannel 전송 실패 시 localStorage 폴백으로 전환한다.
      }
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(message));
    } catch {
      // 프라이빗 브라우징 등 storage 제한 환경에서는 조용히 무시한다.
    }
  };

  const cleanup = () => {
    window.removeEventListener('storage', onStorage);
    if (channel) {
      channel.close();
      channel = null;
    }
  };

  return { notifyLedgerChanged, cleanup };
};
