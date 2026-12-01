import { cn } from '@repo/ui-core';

type IssuerPlateRule = {
  keywords: readonly string[];
  gradientClass: string;
  brandShort: string;
};

const ISSUER_PLATE_RULES: readonly IssuerPlateRule[] = [
  // 전업·겸영 카드사
  { keywords: ['국민', 'KB'], gradientClass: 'from-[#6D5A47] to-[#4A3C2E]', brandShort: 'KB' },
  { keywords: ['신한'], gradientClass: 'from-[#1D4E89] to-[#102E56]', brandShort: 'SH' },
  { keywords: ['현대'], gradientClass: 'from-[#2A2D34] to-[#121418]', brandShort: 'HD' },
  { keywords: ['삼성'], gradientClass: 'from-[#1E40AF] to-[#172554]', brandShort: 'SS' },
  { keywords: ['롯데'], gradientClass: 'from-[#881337] to-[#4C0519]', brandShort: 'LT' },
  { keywords: ['하나'], gradientClass: 'from-[#0F766E] to-[#134E4A]', brandShort: 'HN' },
  { keywords: ['우리'], gradientClass: 'from-[#0284C7] to-[#075985]', brandShort: 'WR' },
  { keywords: ['농협', 'NH'], gradientClass: 'from-[#15803D] to-[#14532D]', brandShort: 'NH' },
  { keywords: ['BC', '비씨'], gradientClass: 'from-[#B91C1C] to-[#7F1D1D]', brandShort: 'BC' },
  { keywords: ['씨티', 'Citi', 'CITI'], gradientClass: 'from-[#0369A1] to-[#1E3A8A]', brandShort: 'CT' },
  // 인터넷은행·페이
  { keywords: ['카카오'], gradientClass: 'from-[#3C3522] to-[#262011]', brandShort: 'KK' },
  { keywords: ['토스'], gradientClass: 'from-[#1E3A8A] to-[#0F172A]', brandShort: 'TS' },
  { keywords: ['케이뱅크', 'K뱅크', 'Kbank'], gradientClass: 'from-[#4338CA] to-[#1E1B4B]', brandShort: 'KBK' },
  { keywords: ['네이버'], gradientClass: 'from-[#059669] to-[#065F46]', brandShort: 'NP' },
  // 시중·특수은행·상호금융
  { keywords: ['기업', 'IBK'], gradientClass: 'from-[#1D4ED8] to-[#1E3A8A]', brandShort: 'IBK' },
  { keywords: ['제일', 'SC'], gradientClass: 'from-[#047857] to-[#064E3B]', brandShort: 'SC' },
  { keywords: ['수협', 'Sh'], gradientClass: 'from-[#0284C7] to-[#1E3A8A]', brandShort: 'SU' },
  { keywords: ['우체국'], gradientClass: 'from-[#C2410C] to-[#7C2D12]', brandShort: 'EP' },
  { keywords: ['새마을', 'MG'], gradientClass: 'from-[#0369A1] to-[#0C4A6E]', brandShort: 'MG' },
  { keywords: ['신협', 'CU'], gradientClass: 'from-[#1E40AF] to-[#312E81]', brandShort: 'CU' },
  // 지방은행
  { keywords: ['iM', '대구', 'DGB'], gradientClass: 'from-[#0D9488] to-[#115E59]', brandShort: 'iM' },
  { keywords: ['부산', 'BNK'], gradientClass: 'from-[#9F1239] to-[#4C0519]', brandShort: 'BNK' },
  { keywords: ['경남'], gradientClass: 'from-[#BE123C] to-[#881337]', brandShort: 'KN' },
  { keywords: ['광주', 'KJB'], gradientClass: 'from-[#1D4ED8] to-[#172554]', brandShort: 'KJ' },
  { keywords: ['전북', 'JB'], gradientClass: 'from-[#2563EB] to-[#1E3A8A]', brandShort: 'JB' },
  { keywords: ['제주'], gradientClass: 'from-[#0284C7] to-[#0369A1]', brandShort: 'JJ' }
];

const DEFAULT_PLATE_STYLE: Pick<IssuerPlateRule, 'gradientClass' | 'brandShort'> = {
  gradientClass: 'from-[#475569] to-[#1E293B]',
  brandShort: 'CD'
};

const getIssuerPlateStyle = (issuer?: string): Pick<IssuerPlateRule, 'gradientClass' | 'brandShort'> => {
  const normalized = (issuer ?? '').trim();
  if (!normalized) return DEFAULT_PLATE_STYLE;
  return ISSUER_PLATE_RULES.find((rule) => rule.keywords.some((keyword) => normalized.includes(keyword))) ?? DEFAULT_PLATE_STYLE;
};

export const MiniCardPlate = ({
  issuer,
  last4,
  kind = 'credit',
  inactive = false,
  size = 'md',
  className
}: {
  issuer?: string;
  last4?: string;
  kind?: 'credit' | 'debit';
  inactive?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) => {
  const { gradientClass, brandShort } = getIssuerPlateStyle(issuer);
  const isSm = size === 'sm';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 flex-col justify-between overflow-hidden bg-gradient-to-br text-white shadow-xs ring-1 ring-inset ring-white/15 select-none',
        isSm ? 'h-9 w-6 p-1' : 'h-11 w-7.5 p-1',
        gradientClass,
        inactive && 'opacity-55 grayscale',
        className
      )}
    >
      <span className="pointer-events-none absolute -top-2 -right-2 size-6 rounded-full bg-white/12 blur-[2px]" />
      <span className="relative flex flex-col gap-1">
        <span className={cn('leading-none font-bold tracking-tight text-white/85', isSm ? 'text-[6px]' : 'text-[7px]')}>{brandShort}</span>
        <span className={cn('inline-block rounded-[1px] bg-amber-200/85 ring-1 ring-amber-400/40', isSm ? 'h-2 w-1.5' : 'h-2.5 w-2')} />
      </span>
      <span className="relative flex flex-col items-end gap-0.5">
        {kind === 'debit' ? <span className={cn('leading-none font-semibold text-white/65', isSm ? 'text-[5px]' : 'text-[6px]')}>CHK</span> : null}
        {last4 ? <span className={cn('leading-none font-bold tracking-tight text-white/95 tabular-nums', isSm ? 'text-[6px]' : 'text-[7px]')}>{last4}</span> : null}
      </span>
    </span>
  );
};
