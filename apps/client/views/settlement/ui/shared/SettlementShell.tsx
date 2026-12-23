'use client';

import { Button, Card, CardContent } from '@repo/ui-core';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { LEDGER_ICON_OPTIONS, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

/** 결산 화면(월별·연간)에서 공통으로 사용하는 프로필·가계부 선택 상태를 관리한다. */
export const useSettlementLedgerShell = () => {
  const { selectedLedgerId, selectLedger: setSelectedLedgerId } = useLedgerSelection();

  const profile = useRequiredLedgerProfile();

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = ledgers.find((ledger) => ledger.id === selectedLedgerId)?.id ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  return { profile, activeLedgerId, shellLedgers, setSelectedLedgerId };
};

/** 월별/연간 결산 라우트 전환 버튼. */
export const SettlementModeTabs = ({ mode }: { mode: 'monthly' | 'annual' }) => {
  const isMonthly = mode === 'monthly';
  return (
    <Button asChild variant="outline" size="sm" className="shrink-0 gap-1">
      <Link href={isMonthly ? '/settlement/annual' : '/settlement/monthly'}>
        <span>{isMonthly ? '연간 보기' : '월별 보기'}</span>
        <ArrowRight aria-hidden="true" className="size-3.5" />
      </Link>
    </Button>
  );
};

/** 결산 데이터 로딩 중 AppShell 레이아웃과 스피너를 표시한다. */
export const SettlementLoadingShell = ({
  title,
  mode,
  ledgers,
  ledgerId,
  onLedgerChange
}: {
  title: string;
  mode: 'monthly' | 'annual';
  ledgers: LedgerSummary[];
  ledgerId: string;
  onLedgerChange: (id: string) => void;
}) => {
  const tabs = <SettlementModeTabs mode={mode} />;
  return (
    <AppShell activeNav="settlement" title={title} ledgers={ledgers} ledgerId={ledgerId} onLedgerChange={onLedgerChange} mobileActions={tabs} desktopActions={tabs} disableConfirmationAutoOpen>
      <AppShellSpinner />
    </AppShell>
  );
};

/** 결산 조회 실패 시 재시도 버튼을 포함한 공통 오류 화면을 표시한다. */
export const SettlementErrorShell = ({
  title,
  mode,
  ledgers,
  ledgerId,
  onLedgerChange,
  message,
  onRetry
}: {
  title: string;
  mode: 'monthly' | 'annual';
  ledgers: LedgerSummary[];
  ledgerId: string;
  onLedgerChange: (id: string) => void;
  message: string;
  onRetry: () => void;
}) => {
  const tabs = <SettlementModeTabs mode={mode} />;
  return (
    <AppShell activeNav="settlement" title={title} ledgers={ledgers} ledgerId={ledgerId} onLedgerChange={onLedgerChange} mobileActions={tabs} desktopActions={tabs}>
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">{message}</p>
          <Button variant="outline" onClick={onRetry}>
            다시 불러오기
          </Button>
        </CardContent>
      </Card>
    </AppShell>
  );
};

/** 사용자의 등록된 가계부가 없을 때 공통 빈 상태 안내를 표시한다. */
export const SettlementEmptyLedgerShell = ({ title, mode }: { title: string; mode: 'monthly' | 'annual' }) => {
  const tabs = <SettlementModeTabs mode={mode} />;
  return (
    <AppShell activeNav="settlement" title={title} mobileActions={tabs} desktopActions={tabs}>
      <Card className="py-8 text-center">
        <p className="text-sm font-semibold text-foreground">등록된 가계부가 없어요.</p>
      </Card>
    </AppShell>
  );
};
