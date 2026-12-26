'use client';

import { dialog, toast } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  NoticeBox,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@repo/ui-core';
import { Image as ImageIcon, MessageSquareWarning, RefreshCw, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminEnv } from '../lib/db';
import type { AdminFeedbackItem, FeedbackCategory, FeedbackStatus } from '../lib/feedback-types';

import { AdminNav } from './AdminNav';

const ENV_META: Record<AdminEnv, { label: string; description: string; badgeVariant: 'wine' | 'warning' | 'destructive' }> = {
  loc: { label: 'LOC', description: '로컬 개발 DB (.env.local)', badgeVariant: 'wine' },
  dev: { label: 'DEV', description: '개발 서버 DB (.env.source)', badgeVariant: 'warning' },
  prd: { label: 'PRD', description: '운영 서버 DB (.env.production.local)', badgeVariant: 'destructive' }
};

const CATEGORY_META: Record<FeedbackCategory, { label: string; variant: 'destructive' | 'wine' | 'neutral' }> = {
  bug: { label: '버그', variant: 'destructive' },
  feature: { label: '기능 제안', variant: 'wine' },
  other: { label: '기타', variant: 'neutral' }
};

const STATUS_META: Record<FeedbackStatus, { label: string; variant: 'warning' | 'wine' | 'positive' }> = {
  open: { label: '접수', variant: 'warning' },
  reviewed: { label: '검토중', variant: 'wine' },
  resolved: { label: '완료', variant: 'positive' }
};

const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
};

const shortenId = (id: string | null): string => {
  if (!id) return '익명/탈퇴';
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
};

export const FeedbackAdminClient = () => {
  const [env, setEnv] = useState<AdminEnv>('prd');
  const [items, setItems] = useState<AdminFeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [selectedItem, setSelectedItem] = useState<AdminFeedbackItem | null>(null);

  const triggerReload = useCallback(() => {
    setLoading(true);
    setErrorMessage(null);
    setRefreshTick((tick) => tick + 1);
  }, []);

  const handleSelectEnv = (nextEnv: AdminEnv) => {
    if (nextEnv === env) return;
    setLoading(true);
    setErrorMessage(null);
    setEnv(nextEnv);
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/feedback?env=${env}`, { cache: 'no-store' });
        const data = (await response.json()) as { items?: AdminFeedbackItem[]; message?: string; error?: string };
        if (cancelled) return;
        if (!response.ok) {
          setErrorMessage(data.message ?? data.error ?? '제보 목록 조회에 실패했습니다.');
          setItems([]);
          return;
        }
        setItems(data.items ?? []);
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : '제보 목록 조회 중 오류가 발생했습니다.');
        setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [env, refreshTick]);

  const counts = useMemo(() => {
    let open = 0;
    let reviewed = 0;
    let resolved = 0;
    for (const item of items) {
      if (item.status === 'open') open += 1;
      else if (item.status === 'reviewed') reviewed += 1;
      else if (item.status === 'resolved') resolved += 1;
    }
    return { open, reviewed, resolved };
  }, [items]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = [item.content, item.pagePath ?? '', item.userId ?? '', item.userAgent ?? ''].join(' ').toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [items, query, categoryFilter, statusFilter]);

  const handleStatusChange = async (item: AdminFeedbackItem, nextStatus: FeedbackStatus) => {
    if (nextStatus === item.status) return;

    if (env === 'prd') {
      const confirmed = await dialog.confirm({
        title: '[PRD] 제보 상태를 변경할까요?',
        description: `상태를 '${STATUS_META[item.status].label}'에서 '${STATUS_META[nextStatus].label}'(으)로 변경해요.`,
        confirmText: '변경',
        variant: 'destructive'
      });
      if (!confirmed) return;
    }

    setUpdatingId(item.id);
    try {
      const response = await fetch(`/api/feedback/${item.id}?env=${env}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        toast.destructive({ title: data.message ?? data.error ?? '상태 변경에 실패했습니다.' });
        return;
      }
      toast({ title: `[${env.toUpperCase()}] 상태를 '${STATUS_META[nextStatus].label}'(으)로 변경했어요.` });
      setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, status: nextStatus } : row)));
      setSelectedItem((prev) => (prev && prev.id === item.id ? { ...prev, status: nextStatus } : prev));
    } catch (error) {
      toast.destructive({ title: error instanceof Error ? error.message : '상태 변경 중 오류가 발생했습니다.' });
    } finally {
      setUpdatingId(null);
    }
  };

  const hasActiveFilter = query.trim() !== '' || categoryFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="space-y-4">
        <AdminNav />

        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="size-5 text-primary" />
              <h1 className="text-xl font-bold tracking-tight text-foreground">미리온돈 Admin · 제보 · 피드백</h1>
              <Badge variant={ENV_META[env].badgeVariant}>{ENV_META[env].label}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{ENV_META[env].description} · 사용자 제보 및 버그 리포트 조회</p>
          </div>

          <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-1">
            {(['loc', 'dev', 'prd'] as const).map((itemEnv) => {
              const active = env === itemEnv;
              const activeStyle =
                itemEnv === 'prd'
                  ? 'bg-destructive text-destructive-foreground shadow-xs'
                  : itemEnv === 'dev'
                    ? 'bg-warning text-white shadow-xs'
                    : 'bg-primary text-primary-foreground shadow-xs';
              return (
                <button
                  key={itemEnv}
                  type="button"
                  onClick={() => handleSelectEnv(itemEnv)}
                  className={`cursor-pointer rounded-sm px-3 py-1 text-xs font-semibold transition-colors ${
                    active ? activeStyle : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {itemEnv.toUpperCase()}
                </button>
              );
            })}
          </div>
        </header>
      </div>

      {env === 'prd' ? (
        <NoticeBox variant="error" icon={ShieldAlert}>
          현재 <strong>운영(PRD)</strong> 데이터베이스를 보고 있습니다. 상태 변경 시 운영 DB에 즉시 반영됩니다.
        </NoticeBox>
      ) : null}

      {errorMessage ? <NoticeBox variant="error">{errorMessage}</NoticeBox> : null}

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="min-w-[220px] flex-1">
              <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="내용, 화면 경로, 사용자 ID, 브라우저 검색..." />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[130px]">
                <SelectValue placeholder="유형 전체" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">유형 전체</SelectItem>
                <SelectItem value="bug">버그</SelectItem>
                <SelectItem value="feature">기능 제안</SelectItem>
                <SelectItem value="other">기타</SelectItem>
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[130px]">
                <SelectValue placeholder="상태 전체" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">상태 전체</SelectItem>
                <SelectItem value="open">접수</SelectItem>
                <SelectItem value="reviewed">검토중</SelectItem>
                <SelectItem value="resolved">완료</SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilter ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setCategoryFilter('all');
                  setStatusFilter('all');
                }}
              >
                필터 초기화
              </Button>
            ) : null}

            <Button type="button" variant="outline" size="icon" onClick={triggerReload} disabled={loading} aria-label="새로고침">
              <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              전체 <strong className="text-foreground">{items.length}</strong>건 중{' '}
              <strong className="text-foreground">{filteredItems.length}</strong>건 표시
            </span>
            <span>
              접수 {counts.open}건 · 검토중 {counts.reviewed}건 · 완료 {counts.resolved}건
            </span>
          </div>

          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[90px]">유형</TableHead>
                  <TableHead className="min-w-[280px]">내용</TableHead>
                  <TableHead className="w-[160px]">화면 경로</TableHead>
                  <TableHead className="w-[70px] text-center">첨부</TableHead>
                  <TableHead className="w-[140px]">작성자</TableHead>
                  <TableHead className="w-[150px]">등록일시</TableHead>
                  <TableHead className="w-[125px] text-center">상태</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                      {env.toUpperCase()} DB에서 제보 목록을 불러오는 중...
                    </TableCell>
                  </TableRow>
                ) : filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                      {items.length === 0 ? '등록된 제보가 없습니다.' : '조건에 맞는 제보가 없습니다.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => {
                    const catMeta = CATEGORY_META[item.category] ?? { label: item.category, variant: 'neutral' as const };
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="align-top">
                          <Badge variant={catMeta.variant} size="sm">
                            {catMeta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="line-clamp-2 cursor-pointer text-left text-sm text-foreground hover:text-primary hover:underline"
                          >
                            {item.content}
                          </button>
                        </TableCell>
                        <TableCell className="align-top font-mono text-xs text-muted-foreground">
                          {item.pagePath || '-'}
                        </TableCell>
                        <TableCell className="align-top text-center">
                          {item.imageKeys.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground tabular-nums">
                              <ImageIcon className="size-3.5 text-muted-foreground" />
                              {item.imageKeys.length}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono text-xs text-foreground" title={item.userId ?? undefined}>
                              {shortenId(item.userId)}
                            </span>
                            {item.accountStatus ? (
                              <span className="text-[11px] text-muted-foreground">{item.accountStatus}</span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-xs text-muted-foreground tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </TableCell>
                        <TableCell className="align-top">
                          <Select
                            value={item.status}
                            onValueChange={(value) => void handleStatusChange(item, value as FeedbackStatus)}
                            disabled={updatingId === item.id}
                          >
                            <SelectTrigger className="h-8 w-[108px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="open">접수</SelectItem>
                              <SelectItem value="reviewed">검토중</SelectItem>
                              <SelectItem value="resolved">완료</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={selectedItem !== null} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <DialogContent className="max-w-xl">
          {selectedItem ? (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <Badge variant={CATEGORY_META[selectedItem.category]?.variant ?? 'neutral'} size="sm">
                    {CATEGORY_META[selectedItem.category]?.label ?? selectedItem.category}
                  </Badge>
                  <Badge variant={STATUS_META[selectedItem.status]?.variant ?? 'warning'} size="sm">
                    {STATUS_META[selectedItem.status]?.label ?? selectedItem.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(selectedItem.createdAt)}</span>
                </div>
                <DialogTitle className="mt-1">제보 상세</DialogTitle>
                <DialogDescription className="font-mono text-xs">{selectedItem.id}</DialogDescription>
              </DialogHeader>

              <DialogBody className="space-y-4">
                <div className="rounded-md border border-border bg-muted/30 p-3">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{selectedItem.content}</p>
                </div>

                <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-xs">
                  <dt className="font-medium text-muted-foreground">작성자 ID</dt>
                  <dd className="break-all font-mono text-foreground">
                    {selectedItem.userId ?? '익명/탈퇴'}
                    {selectedItem.accountStatus ? ` (${selectedItem.accountStatus})` : ''}
                  </dd>

                  <dt className="font-medium text-muted-foreground">화면 경로</dt>
                  <dd className="break-all font-mono text-foreground">{selectedItem.pagePath || '-'}</dd>

                  <dt className="font-medium text-muted-foreground">User-Agent</dt>
                  <dd className="break-all text-muted-foreground">{selectedItem.userAgent || '-'}</dd>

                  <dt className="font-medium text-muted-foreground">첨부 이미지</dt>
                  <dd className="space-y-1">
                    {selectedItem.imageKeys.length === 0 ? (
                      <span className="text-muted-foreground">없음</span>
                    ) : (
                      selectedItem.imageKeys.map((key) => (
                        <div key={key} className="break-all rounded bg-muted px-2 py-1 font-mono text-[11px] text-foreground">
                          {key}
                        </div>
                      ))
                    )}
                  </dd>
                </dl>
              </DialogBody>

              <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
                <Select
                  value={selectedItem.status}
                  onValueChange={(value) => void handleStatusChange(selectedItem, value as FeedbackStatus)}
                  disabled={updatingId === selectedItem.id}
                >
                  <SelectTrigger className="w-[120px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">접수</SelectItem>
                    <SelectItem value="reviewed">검토중</SelectItem>
                    <SelectItem value="resolved">완료</SelectItem>
                  </SelectContent>
                </Select>

                <Button type="button" variant="outline" onClick={() => setSelectedItem(null)}>
                  닫기
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
};
