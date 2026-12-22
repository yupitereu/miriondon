import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';

type FundingAccountSelectProps = {
  accounts: readonly { id: string; name: string }[];
  paymentAssetId: string;
  fundingAssetId: string | null;
  onChange: (id: string | null) => void;
  recurring?: boolean;
};

export const FundingAccountSelect = ({ accounts, paymentAssetId, fundingAssetId, onChange, recurring }: FundingAccountSelectProps) => {
  const sources = accounts.filter((account) => account.id !== paymentAssetId);
  const source = fundingAssetId && fundingAssetId !== paymentAssetId ? fundingAssetId : null;
  if (!sources.length && !source) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-foreground">송금 계좌</span>
      <Select value={source ?? 'none'} onValueChange={(value) => onChange(value === 'none' ? null : value)}>
        <SelectTrigger aria-label="송금 계좌">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">결제 계좌에서 바로 출금</SelectItem>
          {sources.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              {account.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {recurring && source ? <p className="text-xs text-muted-foreground">매월 납부 준비 필요 상태로 등록돼요.</p> : null}
    </div>
  );
};
