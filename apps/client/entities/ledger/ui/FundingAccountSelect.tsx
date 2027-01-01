import { PaymentMethodSelect } from './PaymentMethodSelect';

type FundingAccountOption = {
  id: string;
  name: string;
  ownerMemberId?: string | null;
  kind?: string;
};

type FundingAccountSelectProps = {
  ledgerId: string;
  accounts: readonly FundingAccountOption[];
  memberNamesById: ReadonlyMap<string, string>;
  preferredOwnerMemberId?: string | null;
  paymentAssetId: string;
  fundingAssetId: string | null;
  onChange: (id: string | null) => void;
  recurring?: boolean;
};

export const FundingAccountSelect = ({
  ledgerId,
  accounts,
  memberNamesById,
  preferredOwnerMemberId,
  paymentAssetId,
  fundingAssetId,
  onChange,
  recurring
}: FundingAccountSelectProps) => {
  const sources = accounts.filter((account) => account.id !== paymentAssetId);
  const source = fundingAssetId && fundingAssetId !== paymentAssetId ? fundingAssetId : null;
  if (!sources.length && !source) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-foreground">송금 계좌</span>
      <PaymentMethodSelect
        ledgerId={ledgerId}
        ariaLabel="송금 계좌"
        value={source ?? 'none'}
        includeNoneOption
        noneOptionLabel="결제 계좌에서 바로 출금"
        memberNamesById={memberNamesById}
        preferredOwnerMemberId={preferredOwnerMemberId}
        options={sources.map((account) => ({
          value: account.id,
          label: account.name,
          ownerMemberId: account.ownerMemberId,
          kind: 'account',
          assetKind: account.kind
        }))}
        onValueChange={(value) => onChange(value === 'none' ? null : value)}
      />
      {recurring && source ? <p className="text-xs text-muted-foreground">매월 납부 준비 상태로 등록돼요.</p> : null}
    </div>
  );
};
