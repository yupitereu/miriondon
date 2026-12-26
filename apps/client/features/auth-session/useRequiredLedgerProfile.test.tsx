import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useRequiredLedgerProfile } from './index';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>();
  return { ...actual, apiClient: { ...actual.apiClient, get } };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const Probe = ({ onReady }: { onReady?: (refetch: () => Promise<unknown>) => void }) => {
  const query = useRequiredLedgerProfile();
  if (query.isError && onReady) onReady(query.refetch);
  return <div>{query.status}</div>;
};

describe('useRequiredLedgerProfile', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('does not automatically re-fetch /profile on remount after a 503 error unless refetch is called', async () => {
    get.mockRejectedValue(new AxiosError('unavailable', undefined, undefined, undefined, { status: 503, statusText: 'Service Unavailable', data: {}, headers: {}, config: {} as never }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let refetchFn: (() => Promise<unknown>) | undefined;

    const first = render(
      <QueryClientProvider client={queryClient}>
        <Probe onReady={(fn) => (refetchFn = fn)} />
      </QueryClientProvider>
    );

    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(refetchFn).toBeDefined());

    first.unmount();

    render(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>
    );

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(get).toHaveBeenCalledTimes(1);

    await refetchFn?.();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
