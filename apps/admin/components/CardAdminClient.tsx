'use client';

import { dialog, toast } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  CardContent,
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
import { ArrowRightLeft, Check, CreditCard, ExternalLink, Pencil, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminCardProduct } from '../lib/card-types';
import type { AdminEnv } from '../lib/db';

import { AdminNav } from './AdminNav';
import { CardProductModal } from './CardProductModal';

const ENV_META: Record<AdminEnv, { label: string; description: string; badgeVariant: 'wine' | 'warning' | 'destructive' }> = {
  loc: { label: 'LOC', description: '로컬 개발 DB (.env.local)', badgeVariant: 'wine' },
  dev: { label: 'DEV', description: '개발 서버 DB (.env.source)', badgeVariant: 'warning' },
  prd: { label: 'PRD', description: '운영 서버 DB (.env.production.local)', badgeVariant: 'destructive' }
};

const PERIOD_LABELS: Record<string, string> = {
  month: '월간',
  quarter: '분기',
  year: '연간',
  mixed: '복합',
  none: '무실적',
  unknown: '미분류'
};

const formatThreshold = (amount: number | null): string => {
  if (amount == null) return '무실적';
  if (amount === 0) return '0원';
  if (amount >= 10000 && amount % 10000 === 0) {
    return `${(amount / 10000).toLocaleString('ko-KR')}만`;
  }
  return `${amount.toLocaleString('ko-KR')}원`;
};

const renderStatusBadge = (status: string) => {
  if (status === 'approved') return <Badge variant="positive">승인</Badge>;
  if (status === 'pending') return <Badge variant="warning">대기</Badge>;
  if (status === 'rejected') return <Badge variant="destructive">반려</Badge>;
  return <Badge variant="neutral">{status}</Badge>;
};

export const CardAdminClient = () => {
  const [env, setEnv] = useState<AdminEnv>('loc');
  const [cards, setCards] = useState<AdminCardProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [syncingTarget, setSyncingTarget] = useState<'dev' | 'prd' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [issuerFilter, setIssuerFilter] = useState<string>('all');
  const [cardTypeFilter, setCardTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<AdminCardProduct | null>(null);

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
        const response = await fetch(`/api/cards?env=${env}`, { cache: 'no-store' });
        const data = (await response.json()) as { items?: AdminCardProduct[]; message?: string; error?: string };
        if (cancelled) return;
        if (!response.ok) {
          setErrorMessage(data.message ?? data.error ?? '목록 조회에 실패했습니다.');
          setCards([]);
          return;
        }
        setCards(data.items ?? []);
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : '목록 조회 중 오류가 발생했습니다.');
        setCards([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [env, refreshTick]);

  const issuerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of cards) {
      set.add(item.issuer);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [cards]);

  const filteredCards = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return cards.filter((item) => {
      if (issuerFilter !== 'all' && item.issuer !== issuerFilter) return false;
      if (cardTypeFilter !== 'all' && item.cardType !== cardTypeFilter) return false;
      if (statusFilter !== 'all' && item.reviewStatus !== statusFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        item.issuer,
        item.productName,
        item.partner ?? '',
        item.edition ?? '',
        item.performanceDescription ?? '',
        item.benefitDescription ?? ''
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [cards, query, issuerFilter, cardTypeFilter, statusFilter]);

  const handleOpenCreate = () => {
    setEditingCard(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (card: AdminCardProduct) => {
    setEditingCard(card);
    setModalOpen(true);
  };

  const handleApprove = async (card: AdminCardProduct) => {
    if (env === 'prd') {
      const confirmed = await dialog.confirm({
        title: '[PRD] 카드 상품을 승인할까요?',
        description: `${card.issuer} · ${card.productName}을(를) 운영 DB에서 승인 상태로 변경해요.`,
        confirmText: '승인',
        variant: 'destructive'
      });
      if (!confirmed) return;
    }

    setApprovingId(card.id);
    try {
      const response = await fetch(`/api/cards/${card.id}?env=${env}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewStatus: 'approved' })
      });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        toast.destructive({ title: data.message ?? data.error ?? '승인 처리에 실패했습니다.' });
        return;
      }
      toast({ title: `[${env.toUpperCase()}] ${card.productName}을(를) 승인했어요.` });
      setCards((prev) => prev.map((item) => (item.id === card.id ? { ...item, reviewStatus: 'approved' } : item)));
    } catch (error) {
      toast.destructive({ title: error instanceof Error ? error.message : '승인 처리 중 오류가 발생했습니다.' });
    } finally {
      setApprovingId(null);
    }
  };

  const handleDelete = async (card: AdminCardProduct) => {
    if (card.linkedCardCount > 0) {
      await dialog.alert({
        title: '삭제할 수 없어요',
        description: `현재 ${card.linkedCardCount}개의 사용자 카드가 이 상품 조건에 연결되어 있어요.`
      });
      return;
    }

    const confirmed = await dialog.confirm({
      title: `[${env.toUpperCase()}] 카드 상품을 삭제할까요?`,
      description: `${card.issuer} · ${card.productName} 및 연결된 실적 규칙/구간이 모두 삭제돼요.`,
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;

    try {
      const response = await fetch(`/api/cards/${card.id}?env=${env}`, { method: 'DELETE' });
      const data = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        toast.destructive({ title: data.message ?? data.error ?? '삭제에 실패했습니다.' });
        return;
      }
      toast({ title: `[${env.toUpperCase()}] ${card.productName}을(를) 삭제했어요.` });
      triggerReload();
    } catch (error) {
      toast.destructive({ title: error instanceof Error ? error.message : '삭제 중 오류가 발생했습니다.' });
    }
  };

  const handleSync = async (targetEnv: 'dev' | 'prd') => {
    const confirmed = await dialog.confirm({
      title: `LOC → ${targetEnv.toUpperCase()} 동기화할까요?`,
      description: `LOC DB의 공용 카드 상품·조건·실적 규칙·구간을 ${targetEnv.toUpperCase()} DB에 upsert 반영해요. 기존 사용자 카드 연결은 유지돼요.`,
      confirmText: `${targetEnv.toUpperCase()}에 반영`,
      variant: targetEnv === 'prd' ? 'destructive' : 'default'
    });
    if (!confirmed) return;

    setSyncingTarget(targetEnv);
    try {
      const response = await fetch('/api/cards/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'loc', to: targetEnv })
      });
      const data = (await response.json()) as {
        message?: string;
        error?: string;
        synced?: { products: number; conditions: number; rules: number; tiers: number };
      };
      if (!response.ok) {
        toast.destructive({ title: data.message ?? data.error ?? '동기화에 실패했습니다.' });
        return;
      }
      const synced = data.synced;
      toast({
        title: `LOC → ${targetEnv.toUpperCase()} 동기화 완료 (상품 ${synced?.products ?? 0} · 규칙 ${synced?.rules ?? 0} · 구간 ${synced?.tiers ?? 0})`
      });
      if (env === targetEnv) {
        triggerReload();
      }
    } catch (error) {
      toast.destructive({ title: error instanceof Error ? error.message : '동기화 중 오류가 발생했습니다.' });
    } finally {
      setSyncingTarget(null);
    }
  };

  const hasActiveFilter = query.trim() !== '' || issuerFilter !== 'all' || cardTypeFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="space-y-4">
        <AdminNav />

        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CreditCard className="size-5 text-primary" />
            <h1 className="text-xl font-bold tracking-tight text-foreground">미리온돈 Admin · 카드 상품 관리</h1>
            <Badge variant={ENV_META[env].badgeVariant}>{ENV_META[env].label}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">{ENV_META[env].description} · 로컬 전용 관리 도구</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSync('dev')}
            disabled={syncingTarget !== null}
          >
            <ArrowRightLeft className="size-3.5" />
            {syncingTarget === 'dev' ? 'DEV 동기화 중...' : 'LOC → DEV'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-destructive/40 text-destructive hover:bg-destructive-tint hover:text-destructive"
            onClick={() => handleSync('prd')}
            disabled={syncingTarget !== null}
          >
            <ArrowRightLeft className="size-3.5" />
            {syncingTarget === 'prd' ? 'PRD 동기화 중...' : 'LOC → PRD'}
          </Button>

          <Button type="button" size="sm" onClick={handleOpenCreate}>
            <Plus className="size-4" />
            카드 등록
          </Button>
        </div>
        </header>
      </div>

      {env === 'prd' ? (
        <NoticeBox variant="error" icon={ShieldAlert}>
          현재 <strong>운영(PRD)</strong> 데이터베이스를 보고 있습니다. 직접 수정·삭제 시 실사용자에게 즉시 반영되므로, LOC에서 검증 후 <strong>LOC → PRD</strong> 동기화를 권장합니다.
        </NoticeBox>
      ) : null}

      {errorMessage ? <NoticeBox variant="error">{errorMessage}</NoticeBox> : null}

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="min-w-[220px] flex-1">
              <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="카드사, 상품명, 혜택 검색..." />
            </div>

            <Select value={issuerFilter} onValueChange={setIssuerFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="카드사 전체" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">카드사 전체</SelectItem>
                {issuerOptions.map((issuerName) => (
                  <SelectItem key={issuerName} value={issuerName}>
                    {issuerName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={cardTypeFilter} onValueChange={setCardTypeFilter}>
              <SelectTrigger className="w-[120px]">
                <SelectValue placeholder="종류 전체" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">종류 전체</SelectItem>
                <SelectItem value="credit">신용</SelectItem>
                <SelectItem value="debit">체크</SelectItem>
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[120px]">
                <SelectValue placeholder="상태 전체" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">상태 전체</SelectItem>
                <SelectItem value="approved">승인</SelectItem>
                <SelectItem value="pending">대기</SelectItem>
                <SelectItem value="rejected">반려</SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilter ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setIssuerFilter('all');
                  setCardTypeFilter('all');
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

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              전체 <strong className="text-foreground">{cards.length}</strong>건 중{' '}
              <strong className="text-foreground">{filteredCards.length}</strong>건 표시
            </span>
            <span>
              신용 {cards.filter((c) => c.cardType === 'credit').length}건 · 체크 {cards.filter((c) => c.cardType === 'debit').length}건
            </span>
          </div>

          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[120px]">카드사</TableHead>
                  <TableHead className="min-w-[220px]">상품명</TableHead>
                  <TableHead className="min-w-[220px]">실적 조건 · 구간</TableHead>
                  <TableHead className="w-[80px] text-center">상태</TableHead>
                  <TableHead className="w-[80px] text-right">연결</TableHead>
                  <TableHead className="w-[140px] text-right">작업</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      {env.toUpperCase()} DB에서 카드 상품 목록을 불러오는 중...
                    </TableCell>
                  </TableRow>
                ) : filteredCards.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      조건에 맞는 카드 상품이 없습니다.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCards.map((card) => {
                    const thresholdSummary = card.rules
                      .flatMap((rule) => rule.tiers.map((tier) => formatThreshold(tier.threshold)))
                      .filter(Boolean)
                      .join(' / ');

                    return (
                      <TableRow key={card.id}>
                        <TableCell className="align-top font-medium text-foreground">{card.issuer}</TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-foreground">{card.productName}</span>
                            <Badge variant={card.cardType === 'credit' ? 'wine' : 'income'} size="sm">
                              {card.cardType === 'credit' ? '신용' : '체크'}
                            </Badge>
                          </div>
                          {card.partner || card.edition ? (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {[card.partner, card.edition].filter(Boolean).join(' · ')}
                            </p>
                          ) : null}
                          {card.benefitDescription ? (
                            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{card.benefitDescription}</p>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral" size="sm">
                              {PERIOD_LABELS[card.performancePeriod] ?? card.performancePeriod}
                            </Badge>
                            {thresholdSummary ? (
                              <span className="text-xs font-medium text-foreground tabular-nums">{thresholdSummary}</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">규칙 없음</span>
                            )}
                          </div>
                          {card.performanceDescription ? (
                            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{card.performanceDescription}</p>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top text-center">{renderStatusBadge(card.reviewStatus)}</TableCell>
                        <TableCell className="align-top text-right tabular-nums">
                          <span className={card.linkedCardCount > 0 ? 'font-semibold text-primary' : 'text-muted-foreground'}>
                            {card.linkedCardCount}건
                          </span>
                        </TableCell>
                        <TableCell className="align-top text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            {card.reviewStatus !== 'approved' ? (
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                disabled={approvingId === card.id}
                                onClick={() => void handleApprove(card)}
                                aria-label="승인"
                                title="승인"
                              >
                                <Check className="size-3.5 text-positive" />
                              </Button>
                            ) : null}
                            {card.sourceUrl ? (
                              <a
                                href={card.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                title="공식 안내 페이지 열기"
                              >
                                <ExternalLink className="size-3.5" />
                              </a>
                            ) : null}
                            <Button type="button" size="icon-xs" variant="ghost" onClick={() => handleOpenEdit(card)} aria-label="수정">
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              onClick={() => void handleDelete(card)}
                              aria-label="삭제"
                              title={card.linkedCardCount > 0 ? `연결된 사용자 카드 ${card.linkedCardCount}건이 있어 삭제 불가` : '삭제'}
                            >
                              <Trash2 className={`size-3.5 ${card.linkedCardCount > 0 ? 'text-muted-foreground/40' : 'text-destructive'}`} />
                            </Button>
                          </div>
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

      {modalOpen ? (
        <CardProductModal
          key={editingCard?.id ?? 'create'}
          open={modalOpen}
          env={env}
          card={editingCard}
          onOpenChange={setModalOpen}
          onSaved={triggerReload}
        />
      ) : null}
    </div>
  );
};
