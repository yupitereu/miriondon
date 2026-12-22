import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssetCardSettings } from './AssetCardSettings';
import { AssetEditDialog } from './AssetEditDialog';
import { AssetRegistrationDialog } from './AssetRegistrationDialog';
import { CardEditDialog } from './CardEditDialog';

import type { LedgerSettingsResponseDto } from '@/shared/types';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const { get, post, patch, del, alert, confirm, toast } = vi.hoisted(() => ({
  get: vi.fn().mockResolvedValue({ data: null }),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  alert: vi.fn().mockResolvedValue(undefined),
  confirm: vi.fn().mockResolvedValue(true),
  toast: vi.fn()
}));

vi.mock('@/shared/api', () => ({ apiClient: { post, get, patch, delete: del }, apiAssetUrl: (value: string | null) => value ?? '' }));
vi.mock('@/entities/ledger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/entities/ledger')>()),
  MemberAvatar: ({ name }: { name: string }) => <span>{name}</span>,
  useLedgerMemberProfiles: () => ({ data: { profiles: [] } })
}));
vi.mock('./CardRegistrationDialog', () => ({ CardRegistrationDialog: () => null }));
vi.mock('@repo/ui-composition', () => ({
  ProfileAvatar: ({ name }: { name: string }) => <span>{name}</span>,
  dialog: { alert, confirm },
  toast,
  ResponsiveOverlay: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div>{children}</div> : null),
  ResponsiveOverlayBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResponsiveOverlayContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResponsiveOverlayDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  ResponsiveOverlayFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResponsiveOverlayHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ResponsiveOverlayTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>
}));
vi.mock('@/shared/ui', () => ({
  useUnsavedChanges: vi.fn(),
  SettingsEditDialog: ({ title, secondaryAction, children, onClose, onSave }: { title: string; secondaryAction?: ReactNode; children: ReactNode; onClose: () => void; onSave: () => void }) => (
    <div>
      <h2>{title}</h2>
      {children}
      {secondaryAction}
      <button type="button" onClick={onClose}>
        취소
      </button>
      <button type="button" onClick={onSave}>
        저장
      </button>
    </div>
  ),
  SettingsTextField: ({ label, value, onChange, invalid }: { label: string; value: string; onChange: (event: { target: { value: string } }) => void; invalid?: boolean }) => (
    <label>
      <span>{label}</span>
      <input aria-label={label} aria-invalid={invalid ? 'true' : undefined} value={value} onChange={onChange} />
    </label>
  ),
  SettingsSelectField: ({
    label,
    value,
    options,
    disabled,
    onChange
  }: {
    label: string;
    value: string;
    options: Array<{ value: string; label: string }>;
    disabled?: boolean;
    onChange: (value: string) => void;
  }) => (
    <label>
      <span>{label}</span>
      <select aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}));

const createSettings = (): LedgerSettingsResponseDto =>
  ({
    ledger: { id: 'ledger-1', name: '테스트 가계부', icon: 'home', role: 'owner', memberId: 'member-1' },
    members: [
      { id: 'member-1', name: '민구', pending: false },
      { id: 'member-2', name: '서연', pending: false }
    ],
    outsiders: [],
    assets: [
      { id: 'bank-1', name: '생활비 통장', institution: '국민은행', kind: 'cash_account', subtype: 'bank_account', ownerMemberId: 'member-1', inactive: false, balance: '0', memo: '', version: '1' },
      { id: 'bank-2', name: '서연 통장', institution: '신한은행', kind: 'cash_account', subtype: 'bank_account', ownerMemberId: 'member-2', inactive: false, balance: '0', memo: '', version: '1' },
      { id: 'cash-1', name: '지갑 현금', institution: '', kind: 'cash_account', subtype: 'cash', ownerMemberId: 'member-1', inactive: false, balance: '0', memo: '', version: '1' },
      { id: 'debt-1', name: '주담대', institution: '신한은행', kind: 'liability', subtype: 'loan_payable', ownerMemberId: 'member-2', inactive: false, balance: '0', memo: '', version: '1' }
    ],
    cards: [
      {
        id: 'card-credit',
        name: '현대카드 MM',
        productName: '현대카드 MM',
        issuer: '현대카드',
        cardType: 'credit',
        lastFour: '8706',
        ownerMemberId: 'member-1',
        paymentAssetId: 'bank-1',
        fundingAssetId: 'bank-1',
        paymentDay: 12,
        status: 'active',
        conditionId: 'cond-1',
        performanceRules: [],
        performanceDescription: null,
        exclusionText: null,
        benefitDescription: null,
        conditionSourceUrl: null,
        version: '3'
      },
      {
        id: 'card-debit',
        name: 'KB 체크카드',
        productName: 'KB 체크카드',
        issuer: 'KB국민카드',
        cardType: 'debit',
        lastFour: '1234',
        ownerMemberId: 'member-2',
        paymentAssetId: 'bank-2',
        fundingAssetId: 'bank-1',
        paymentDay: null,
        status: 'active',
        conditionId: 'cond-2',
        performanceRules: [],
        performanceDescription: null,
        exclusionText: null,
        benefitDescription: null,
        conditionSourceUrl: null,
        version: '2'
      }
    ],
    cardPaymentDaysByIssuer: { 현대카드: [12, 25] },
    cardBillingPeriodsByIssuer: { 현대카드: { 12: '전월 1일~말일' } },
    recurringRules: []
  }) as unknown as LedgerSettingsResponseDto;

const renderWithQuery = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('ledger-assets settings', () => {
  it('금 통장 초안은 저장 전까지 등록하지 않고 금융기관과 소수 보유량을 그대로 전송한다', async () => {
    renderWithQuery(
      <AssetRegistrationDialog
        settings={createSettings()}
        onClose={vi.fn()}
        initialAsset={{ value: '골드투자통장', unit: 'g', assetDraft: { kind: 'savings_investment', subtype: 'gold_account', institution: '국민은행', balance: null, quantity: '0.43', memo: null } }}
      />
    );
    for (const value of ['골드투자통장', '국민은행', '금/은 통장', '금', '0.43', 'g (그램)']) expect(screen.getByDisplayValue(value)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/ledgers/ledger-1/assets',
        expect.objectContaining({ name: '골드투자통장', kind: 'savings_investment', subtype: 'gold_account', institution: '국민은행', quantity: '0.43', quantityUnit: 'g', currency: 'KRW' })
      )
    );
  });
  it('현물에서 은을 선택해 kg으로 저장할 때 금융기관과 금 시세를 섞지 않는다', async () => {
    get.mockResolvedValueOnce({ data: { price: '1000.5000000000', provider: 'Gold API', priceType: '국제 은 시세', baseUnit: 'g', quotedAt: '2026-12-18T03:00:00Z' } });
    renderWithQuery(
      <AssetRegistrationDialog
        settings={createSettings()}
        onClose={vi.fn()}
        initialAsset={{ value: '실버바', unit: 'kg', assetDraft: { kind: 'savings_investment', subtype: 'physical_silver', institution: null, balance: null, quantity: '1.25', memo: null } }}
      />
    );
    for (const value of ['금/은 현물', '은', '1.25', 'kg (킬로그램)']) expect(screen.getByDisplayValue(value)).toBeTruthy();
    expect(screen.queryByText('금융기관 (선택)')).toBeNull();
    expect(await screen.findByText('1,250,625원')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/ledgers/ledger-1/assets/silver-price', expect.anything());
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ledgers/ledger-1/assets', expect.objectContaining({ subtype: 'physical_silver', quantity: '1.25', quantityUnit: 'kg', institution: '' })));
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('꿀이 삭제 요청은 확인을 한 번만 띄우고 취소 시 삭제하지 않는다', async () => {
    const settings = createSettings();
    const card = { ...settings.cards[0]!, status: 'inactive' };
    confirm.mockResolvedValueOnce(false);
    renderWithQuery(
      <StrictMode>
        <CardEditDialog confirmDeleteOnOpen card={card} settings={settings} onClose={vi.fn()} />
      </StrictMode>
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmText: '삭제', variant: 'destructive' }));
    expect(del).not.toHaveBeenCalled();
  });
  it('꿀이가 선택한 자산은 최종 확인 후에만 삭제된다', async () => {
    const settings = createSettings();
    const asset = { ...settings.assets.find((row) => row.id === 'cash-1')!, balance: '0' };
    let accept!: (value: boolean) => void;
    confirm.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        accept = resolve;
      })
    );
    del.mockResolvedValueOnce({ data: { ok: true } });
    renderWithQuery(<AssetEditDialog confirmDeleteOnOpen asset={asset} assetState={{ ...asset, principal: null }} settings={settings} onClose={vi.fn()} />);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(del).not.toHaveBeenCalled();
    accept(true);
    await waitFor(() => expect(del).toHaveBeenCalledWith('/ledgers/ledger-1/assets/cash-1'));
    expect(del).toHaveBeenCalledTimes(1);
  });
  it('validates blank card name, filters account options to bank accounts, and trims name on credit card save', async () => {
    const settings = createSettings();
    const onClose = vi.fn();
    patch.mockResolvedValue({ data: { ok: true } });

    renderWithQuery(<CardEditDialog card={settings.cards[0]!} settings={settings} onClose={onClose} />);

    const paymentSelect = screen.getByLabelText('결제 계좌') as HTMLSelectElement;
    expect(Array.from(paymentSelect.options).map((option) => option.text)).toEqual(['생활비 통장']);
    expect(screen.getByLabelText('송금 계좌')).toBeTruthy();
    expect(screen.getByLabelText('결제일')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('카드 표시명'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    expect(alert).toHaveBeenCalledWith({ title: '입력 내용을 확인해 주세요', description: '카드 표시명을 입력해 주세요.' });
    expect(patch).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('카드 표시명'), { target: { value: '  현대 MM  ' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/ledgers/ledger-1/cards/card-credit', {
        name: '현대 MM',
        ownerMemberId: 'member-1',
        lastFour: '8706',
        paymentAssetId: 'bank-1',
        fundingAssetId: 'bank-1',
        paymentDay: 12,
        version: '3'
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith({ title: '카드 정보를 저장했어요' });
  });

  it('hides funding account and payment day for debit cards', async () => {
    const settings = createSettings();
    const onClose = vi.fn();
    patch.mockResolvedValue({ data: { ok: true } });

    renderWithQuery(<CardEditDialog card={settings.cards[1]!} settings={settings} onClose={onClose} />);

    expect(screen.getByLabelText('출금 계좌')).toBeTruthy();
    expect(screen.queryByLabelText('송금 계좌')).toBeNull();
    expect(screen.queryByLabelText('결제일')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/ledgers/ledger-1/cards/card-debit', {
        name: 'KB 체크카드',
        ownerMemberId: 'member-2',
        lastFour: '1234',
        paymentAssetId: 'bank-2',
        fundingAssetId: 'bank-2',
        paymentDay: null,
        version: '2'
      })
    );
  });

  it('blocks asset deactivation when cards are linked and allows deactivation when unlinked', async () => {
    const settings = createSettings();
    const onClose = vi.fn();
    patch.mockResolvedValue({ data: { ok: true, version: '3' } });

    const bank = settings.assets[0]!;
    const cash = settings.assets.find((asset) => asset.id === 'cash-1')!;
    const { unmount } = renderWithQuery(<AssetEditDialog asset={bank} assetState={{ ...bank, principal: null }} settings={settings} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));

    expect(await screen.findByText('사용 중지할 수 없어요')).toBeTruthy();
    expect(screen.getByText('연결된 카드')).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();

    unmount();

    renderWithQuery(<AssetEditDialog asset={cash} assetState={{ ...cash, principal: null, version: '2' }} settings={settings} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/ledgers/ledger-1/assets/cash-1', {
        name: '지갑 현금',
        institution: '',
        kind: 'cash_account',
        memo: '',
        ownerMemberId: 'member-1',
        subtype: 'cash',
        inactive: true,
        version: '2'
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith({ title: '자산을 사용 중지했어요' });
  });

  it('groups credit and debit cards and filters both assets and cards by selectedOwners', () => {
    const settings = createSettings();
    renderWithQuery(<AssetCardSettings settings={settings} selectedOwners={new Set(['member-1'])} onAddAsset={vi.fn()} onEditAsset={vi.fn()} onEditCard={vi.fn()} />);

    expect(screen.getByText('신용카드')).toBeTruthy();
    expect(screen.queryByText('체크카드')).toBeNull();
    expect(screen.getAllByText('현대카드 MM')).toHaveLength(2);
    expect(screen.queryByText('KB 체크카드')).toBeNull();
    expect(screen.queryByText('주담대')).toBeNull();
  });

  it('deactivates an active card and deletes an inactive card and asset', async () => {
    const settings = createSettings();
    const onClose = vi.fn();
    patch.mockResolvedValue({ data: { ok: true } });
    del.mockResolvedValue({ data: { ok: true } });

    const { unmount } = renderWithQuery(<CardEditDialog card={settings.cards[0]!} settings={settings} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith('/ledgers/ledger-1/cards/card-credit', {
        name: '현대카드 MM',
        ownerMemberId: 'member-1',
        lastFour: '8706',
        paymentAssetId: 'bank-1',
        fundingAssetId: 'bank-1',
        paymentDay: 12,
        inactive: true,
        version: '3'
      })
    );
    expect(toast).toHaveBeenCalledWith({ title: '카드를 사용 중지했어요' });

    unmount();

    const inactiveCard = { ...settings.cards[0]!, status: 'inactive' };
    const { unmount: unmountInactiveCard } = renderWithQuery(<CardEditDialog card={inactiveCard} settings={settings} onClose={onClose} />);
    expect(screen.getByRole('button', { name: '다시 사용' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('/ledgers/ledger-1/cards/card-credit'));
    expect(toast).toHaveBeenCalledWith({ title: '카드를 삭제했어요' });

    unmountInactiveCard();

    const inactiveAsset = { ...settings.assets.find((asset) => asset.id === 'cash-1')!, inactive: true };
    const { unmount: unmountInactiveAsset } = renderWithQuery(<AssetEditDialog asset={inactiveAsset} assetState={{ ...inactiveAsset, principal: null }} settings={settings} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('/ledgers/ledger-1/assets/cash-1'));
    expect(toast).toHaveBeenCalledWith({ title: '자산을 삭제했어요' });

    unmountInactiveAsset();
    del.mockClear();

    const activeZeroAsset = { ...settings.assets.find((asset) => asset.id === 'cash-1')!, inactive: false, balance: '0' };
    renderWithQuery(<AssetEditDialog asset={activeZeroAsset} assetState={{ ...activeZeroAsset, principal: null }} settings={settings} onClose={onClose} />);
    expect(screen.getByRole('button', { name: '사용 중지' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));

    await waitFor(() => expect(del).toHaveBeenCalledWith('/ledgers/ledger-1/assets/cash-1'));
    expect(toast).toHaveBeenCalledWith({ title: '자산을 삭제했어요' });
  });
});
