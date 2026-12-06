'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { AssetBalanceEditDialog } from '@/previews/assets/AssetsDialogs';
import { ASSET_GROUP_ORDER, formatQuantityWithUnit, type AssetDetailItem } from '@/previews/assets/assets-model';
import { AssetDeactivationBlockDialog, type AssetDeactivationBlockInfo } from '@/previews/settings/AssetDeactivationBlockDialog';
import { SettingsAssetFormOverlay } from '@/previews/settings/SettingsAssetFormOverlay';
import { type LedgerAssetRecord } from '@/previews/settings/settings-model';
import { AiReviewActionGroups, AiReviewChanges, reviewRowClassName, type AiReviewAction } from '@/shared/AiReviewActionGroups';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { formatWon } from '@/shared/design-format';

type AssetIssue = 'name' | 'balance' | 'duplicate' | 'connected';
type AssetReviewRow = {
  asset: LedgerAssetRecord;
  action: AiReviewAction;
  issues: AssetIssue[];
  excluded?: boolean;
  duplicate?: LedgerAssetRecord;
  connectedCards?: string[];
  connectedFixedIncomes?: string[];
  connectedFixedExpenses?: string[];
  original?: LedgerAssetRecord;
  balanceDraft?: AssetDetailItem;
};
const actionLabels: Record<AiReviewAction, string> = {
  add: '신규 자산 추가',
  edit: '기존 자산 수정',
  delete: '기존 자산 삭제',
  deactivate: '자산 사용 중지',
  reactivate: '자산 다시 사용'
};
const exampleAsset = (id: string, name: string, currentBalance: number, inactive = false): LedgerAssetRecord => ({
  id,
  name,
  currentBalance,
  inactive,
  institution: '미리은행',
  group: 'cash-liquid',
  typeLabel: '입출금 계좌',
  owner: '영수',

  updatedAt: '2026.11.17'
});
const balanceRow = (original: AssetDetailItem, draft: AssetDetailItem): AssetReviewRow => ({
  asset: { ...draft, institution: draft.institution ?? '', inactive: false },
  original: { ...original, institution: original.institution ?? '', inactive: false },
  balanceDraft: draft,
  action: 'edit',
  issues: []
});
const accountBalance: AssetDetailItem = { ...exampleAsset('asset-edit', '급여 통장', 2000000), owner: '영수' };
const foreignBalance: AssetDetailItem = {
  ...exampleAsset('balance-usd', '달러 통장', 1385000),
  owner: '영수',
  group: 'savings-invest',
  typeLabel: '외화 계좌',
  marketQuote: { assetKind: 'fx', unitLabel: 'USD', quantity: 1000, ratePerUnit: 1385, rateSource: '공통 환율 참고 시세', rateUpdatedAt: '2026.11.17', valuationMode: 'reference-rate' }
};
const debtBalance: AssetDetailItem = { ...exampleAsset('balance-debt', '주택 대출', 10000000), owner: '영수', group: 'debt', typeLabel: '대출' };
const initialRows: AssetReviewRow[] = [
  { asset: exampleAsset('asset-name', '', 450000), action: 'add', issues: ['name'] },
  { asset: exampleAsset('asset-balance', '생활비 보조 계좌', 0), action: 'add', issues: ['balance'] },
  { asset: exampleAsset('asset-duplicate', '생활비 계좌', 1200000), action: 'add', issues: ['duplicate'], duplicate: exampleAsset('existing-living', '생활비 통장', 1200000) },
  { asset: exampleAsset('asset-add', '비상금 통장', 800000), action: 'add', issues: [] },
  { asset: exampleAsset('asset-edit', '주거래 통장', 2000000), action: 'edit', issues: [], original: exampleAsset('asset-edit', '급여 통장', 2000000) },
  balanceRow(accountBalance, { ...accountBalance, currentBalance: 1800000 }),
  balanceRow(foreignBalance, { ...foreignBalance, currentBalance: 1662000, marketQuote: { ...foreignBalance.marketQuote!, quantity: 1200 } }),
  balanceRow(debtBalance, { ...debtBalance, currentBalance: 9500000 }),
  {
    asset: exampleAsset('asset-stop-blocked', '연결된 계좌', 50000),
    action: 'deactivate',
    issues: ['balance', 'connected'],
    connectedCards: ['생활비 카드'],
    connectedFixedIncomes: ['월급'],
    connectedFixedExpenses: ['관리비']
  },
  { asset: exampleAsset('asset-stop', '미사용 계좌', 0), action: 'deactivate', issues: [] },
  { asset: exampleAsset('asset-delete', '예전 계좌', 0, true), action: 'delete', issues: [] },
  { asset: exampleAsset('asset-reactivate', '저축 계좌', 0, true), action: 'reactivate', issues: [] }
];

export const AiAssetReviewExample = ({
  open,
  onOpenChange,
  mode = 'asset',
  renamedAsset,
  onComplete,
  onBalanceComplete,
  onCancel
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: 'asset' | 'balance';
  renamedAsset?: string;
  onComplete?: (name: string) => void;
  onBalanceComplete?: () => void;
  onCancel?: () => void;
}) => {
  const [rows, setRows] = useState(() =>
    initialRows
      .filter((row) => (mode === 'balance' ? Boolean(row.balanceDraft) : !row.balanceDraft))
      .map((row) =>
        mode === 'balance' && row.asset.id === 'asset-edit' && renamedAsset && row.balanceDraft
          ? {
              ...row,
              asset: { ...row.asset, name: renamedAsset },
              original: row.original ? { ...row.original, name: renamedAsset } : undefined,
              balanceDraft: { ...row.balanceDraft, name: renamedAsset }
            }
          : row
      )
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [duplicateDecision, setDuplicateDecision] = useState<'' | 'exclude' | 'include'>('');
  const [blockInfo, setBlockInfo] = useState<AssetDeactivationBlockInfo | null>(null);
  const editing = rows.find((row) => row.asset.id === editingId);
  const needsReview = rows.filter((row) => !row.excluded && row.issues.length > 0);
  const ready = rows.filter((row) => !row.excluded && row.issues.length === 0);
  const excluded = rows.filter((row) => row.excluded);

  const showBlockers = (row: AssetReviewRow) => {
    if (row.asset.currentBalance === 0 && !row.connectedCards?.length && !row.connectedFixedIncomes?.length && !row.connectedFixedExpenses?.length) return false;
    setBlockInfo({
      assetName: row.asset.name,
      currentBalance: row.asset.currentBalance,
      connectedCards: row.connectedCards ?? [],
      connectedFixedIncomes: row.connectedFixedIncomes ?? [],
      connectedFixedExpenses: row.connectedFixedExpenses ?? []
    });
    return true;
  };
  const openAsset = (row: AssetReviewRow) => {
    setDuplicateDecision('');
    setEditingId(row.asset.id);
  };
  const renderRows = (items: AssetReviewRow[]) => (
    <ul className="divide-y divide-border">
      {items.map((row) => (
        <li key={row.asset.id} className={reviewRowClassName(row.action, row.excluded, row.issues.length > 0)}>
          <button
            type="button"
            onClick={() => openAsset(row)}
            aria-label={`${row.asset.name || '자산명 미확인'} 상세 확인`}
            className="flex min-h-11 w-full cursor-pointer items-start justify-between gap-3 px-3.5 pt-3.5 pb-1 text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-1.5">
                {row.issues.includes('name') ? <Badge variant="destructive">자산명 확인</Badge> : <strong className="text-sm">{row.asset.name}</strong>}
                <Badge variant="neutral">{row.asset.typeLabel}</Badge>
                {row.asset.inactive ? <Badge variant="neutral">사용 중지</Badge> : null}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <MemberAvatar name={row.asset.owner} mode="icon-hover" size="xs" />
                <span className="truncate">{row.asset.institution}</span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <strong className="text-sm tabular-nums">
                {row.issues.includes('balance') && row.action === 'add'
                  ? '금액 미확인'
                  : row.balanceDraft?.marketQuote
                    ? formatQuantityWithUnit(row.balanceDraft.marketQuote)
                    : formatWon(row.asset.currentBalance)}
              </strong>
              <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </span>
          </button>

          <div className="flex min-h-11 items-center justify-between gap-2 px-3.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {row.action === 'edit' && row.original ? (
                <AiReviewChanges
                  changes={[
                    ...(row.balanceDraft
                      ? [
                          {
                            label: row.asset.group === 'debt' ? '남은 원금' : '보유량',
                            before: row.original.marketQuote ? formatQuantityWithUnit(row.original.marketQuote) : formatWon(row.original.currentBalance),
                            after: row.asset.marketQuote ? formatQuantityWithUnit(row.asset.marketQuote) : formatWon(row.asset.currentBalance)
                          }
                        ]
                      : []),
                    { label: '자산명', before: row.original.name, after: row.asset.name },
                    { label: '금융기관', before: row.original.institution, after: row.asset.institution },
                    { label: '유형', before: row.original.typeLabel, after: row.asset.typeLabel },
                    { label: '소유자', before: row.original.owner, after: row.asset.owner },
                    {
                      label: '자산 구분',
                      before: ASSET_GROUP_ORDER.find((group) => group.key === row.original?.group)?.label ?? '',
                      after: ASSET_GROUP_ORDER.find((group) => group.key === row.asset.group)?.label ?? ''
                    },
                    { label: '메모', before: row.original.memo ?? '', after: row.asset.memo ?? '' }
                  ]}
                />
              ) : null}
              {row.issues.includes('duplicate') ? <Badge variant="destructive">중복 확인</Badge> : null}
              {row.issues.includes('balance') && row.action === 'add' ? <Badge variant="destructive">금액 확인</Badge> : null}
              {(row.issues.includes('balance') && row.action !== 'add') || row.issues.includes('connected') ? (
                <>
                  <Badge variant="destructive">{row.action === 'delete' ? '정리 후 삭제 가능' : '정리 후 사용 중지 가능'}</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      showBlockers(row);
                    }}
                  >
                    정리 항목
                  </Button>
                </>
              ) : null}
            </div>
            <Switch
              aria-label={`${row.asset.name || '자산명 미확인'} 적용`}
              checked={!row.excluded}
              onCheckedChange={(checked) => setRows((prev) => prev.map((item) => (item.asset.id === row.asset.id ? { ...item, excluded: !checked } : item)))}
              label={row.excluded ? '적용 안 함' : '적용'}
            />
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <ResponsiveOverlay
        open={open}
        onOpenChange={(next) => {
          if (!next) onCancel?.();
          onOpenChange(next);
        }}
      >
        <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{mode === 'balance' ? '자산 보유량 검토' : '자산 내역 검토'}</ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <p className="text-xs text-muted-foreground">AI에게 요청한 내용이 잘 반영되었는지 검토하고 저장해 주세요.</p>
            <Accordion key={needsReview.length ? 'needs-review' : 'ready'} type="multiple" defaultValue={[needsReview.length ? 'needs-review' : 'ready']}>
              {needsReview.length ? (
                <AccordionItem value="needs-review">
                  <AccordionTrigger>확인 필요 {needsReview.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={needsReview} renderRows={renderRows} labels={mode === 'balance' ? { ...actionLabels, edit: '보유량 수정' } : actionLabels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {ready.length ? (
                <AccordionItem value="ready">
                  <AccordionTrigger>준비 완료 {ready.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={ready} renderRows={renderRows} labels={mode === 'balance' ? { ...actionLabels, edit: '보유량 수정' } : actionLabels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
              {excluded.length ? (
                <AccordionItem value="excluded">
                  <AccordionTrigger>적용 안 함 {excluded.length}건</AccordionTrigger>
                  <AccordionContent>
                    <AiReviewActionGroups items={excluded} renderRows={renderRows} labels={mode === 'balance' ? { ...actionLabels, edit: '보유량 수정' } : actionLabels} />
                  </AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button
              variant="outline"
              onClick={() => {
                onCancel?.();
                onOpenChange(false);
              }}
            >
              취소
            </Button>
            <Button
              disabled={needsReview.length > 0 || !ready.length}
              onClick={() => {
                const renamed = rows.find((row) => row.asset.id === 'asset-edit');
                if (mode === 'asset' && renamed) onComplete?.(renamed.excluded ? (renamed.original?.name ?? renamed.asset.name) : renamed.asset.name);
                if (mode === 'balance') onBalanceComplete?.();
                onOpenChange(false);
              }}
            >
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
      {editing?.balanceDraft ? (
        <AssetBalanceEditDialog
          key={editing.asset.id}
          open
          asset={editing.balanceDraft}
          onOpenChange={(next) => {
            if (!next) setEditingId(null);
          }}
          onSave={(payload) => {
            setRows((prev) =>
              prev.map((row) => {
                if (row.asset.id !== payload.assetId || !row.balanceDraft) return row;
                const marketQuote =
                  row.balanceDraft.marketQuote && payload.quantity !== undefined && payload.unitLabel !== undefined && payload.ratePerUnit !== undefined
                    ? { ...row.balanceDraft.marketQuote, quantity: payload.quantity, unitLabel: payload.unitLabel, ratePerUnit: payload.ratePerUnit }
                    : row.balanceDraft.marketQuote;
                return {
                  ...row,
                  asset: { ...row.asset, currentBalance: payload.currentBalance, marketQuote },
                  balanceDraft: { ...row.balanceDraft, currentBalance: payload.currentBalance, marketQuote }
                };
              })
            );
          }}
        />
      ) : editing ? (
        <SettingsAssetFormOverlay
          key={editing.asset.id}
          open
          onOpenChange={(next) => {
            if (!next) setEditingId(null);
          }}
          editingAsset={editing.action === 'add' ? null : editing.asset}
          draftAsset={editing.action === 'add' ? editing.asset : undefined}
          owners={[editing.asset.owner]}
          hasConnections={Boolean(editing.connectedCards?.length || editing.connectedFixedIncomes?.length || editing.connectedFixedExpenses?.length)}
          initialReviewFields={editing.issues.filter((issue): issue is 'name' | 'balance' => issue === 'name' || (issue === 'balance' && editing.action === 'add'))}
          reviewContent={
            editing.issues.includes('duplicate') && editing.duplicate ? (
              <Card>
                <p className="text-sm font-semibold">중복 의심 기존 자산</p>
                <div className="text-sm text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    {editing.duplicate.name} · {formatWon(editing.duplicate.currentBalance)}
                  </p>
                  <p>
                    {editing.duplicate.institution} · {editing.duplicate.typeLabel} · {editing.duplicate.owner}
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">중복 자산이 맞는지 확인해 주세요</span>
                  <Select
                    value={duplicateDecision}
                    onValueChange={(value) => {
                      if (value === 'exclude' || value === 'include') setDuplicateDecision(value);
                    }}
                  >
                    <SelectTrigger aria-label="중복 자산 여부" invalid={!duplicateDecision}>
                      <SelectValue placeholder="선택해 주세요" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exclude">중복 자산이에요. 추가하지 않을래요.</SelectItem>
                      <SelectItem value="include">중복 자산이 아니에요. 추가할게요.</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </Card>
            ) : undefined
          }
          duplicateReview={
            editing.issues.includes('duplicate')
              ? {
                  decision: duplicateDecision,
                  onExclude: () => {
                    setRows((prev) => prev.map((row) => (row.asset.id === editing.asset.id ? { ...row, excluded: true } : row)));
                    setEditingId(null);
                  }
                }
              : undefined
          }
          onSave={(payload) => {
            setRows((prev) =>
              prev.map((row) =>
                row.asset.id === editing.asset.id
                  ? {
                      ...row,
                      asset: { ...row.asset, ...payload, id: row.asset.id },
                      issues: row.issues.filter((issue) => (issue === 'duplicate' && duplicateDecision !== 'include') || (issue === 'balance' && row.action !== 'add') || issue === 'connected')
                    }
                  : row
              )
            );
            setEditingId(null);
          }}
        />
      ) : null}
      <AssetDeactivationBlockDialog info={blockInfo} onClose={() => setBlockInfo(null)} />
    </>
  );
};
