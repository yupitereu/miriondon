import type { CardPlateColor, CardPlateOrientation } from '@repo/domain';
import { cn } from '@repo/ui-core';

import { InstitutionLogo, resolveInstitutionLogoCode } from '@/entities/ledger';

type PlateStyle = {
  gradientClass: string;
  brandShort: string;
  isLight?: boolean;
};

type IssuerPlateRule = PlateStyle & {
  keywords: readonly string[];
};

export const CARD_PLATE_PRESETS: Record<CardPlateColor, Omit<PlateStyle, 'brandShort'>> = {
  obsidian: { gradientClass: 'from-[#2C313A] via-[#1C1F26] to-[#111318]' },
  charcoal: { gradientClass: 'from-[#4B5563] via-[#374151] to-[#1F2937]' },
  slate: { gradientClass: 'from-[#64748B] via-[#475569] to-[#334155]' },
  ash: { gradientClass: 'from-[#94A3B8] via-[#64748B] to-[#475569]' },
  cloud: { gradientClass: 'from-[#E2E8F0] via-[#CBD5E1] to-[#94A3B8]', isLight: true },
  silver: { gradientClass: 'from-[#F1F5F9] via-[#E2E8F0] to-[#CBD5E1]', isLight: true },
  pearl: { gradientClass: 'from-[#FFFFFF] via-[#F8FAFC] to-[#E2E8F0]', isLight: true },
  espresso: { gradientClass: 'from-[#7C6855] via-[#5E4E3F] to-[#3E3126]' },
  bronze: { gradientClass: 'from-[#B8734A] via-[#92522F] to-[#6B371B]' },
  tangerine: { gradientClass: 'from-[#FB923C] via-[#EA580C] to-[#9A3412]' },
  amber: { gradientClass: 'from-[#FBBF24] via-[#D97706] to-[#92400E]' },
  mustard: { gradientClass: 'from-[#FACC15] via-[#CA8A04] to-[#854D0E]' },
  lemon: { gradientClass: 'from-[#FEF08A] via-[#FDE047] to-[#EAB308]', isLight: true },
  champagne: { gradientClass: 'from-[#F6E6C9] via-[#E5C996] to-[#C9A465]', isLight: true },
  sand: { gradientClass: 'from-[#F5EFE6] via-[#E8DCCB] to-[#D6C3AA]', isLight: true },
  wine: { gradientClass: 'from-[#881337] via-[#5E1941] to-[#3B0A28]' },
  rose: { gradientClass: 'from-[#E11D48] via-[#9F1239] to-[#4C0519]' },
  crimson: { gradientClass: 'from-[#DC2626] via-[#B91C1C] to-[#7F1D1D]' },
  scarlet: { gradientClass: 'from-[#F87171] via-[#EF4444] to-[#DC2626]' },
  coral: { gradientClass: 'from-[#FB7185] via-[#F43F5E] to-[#BE123C]' },
  blush: { gradientClass: 'from-[#FCE7F3] via-[#F9A8D4] to-[#F472B6]', isLight: true },
  plum: { gradientClass: 'from-[#9333EA] via-[#6B21A8] to-[#3B0764]' },
  violet: { gradientClass: 'from-[#8B5CF6] via-[#6D28D9] to-[#4C1D95]' },
  lavender: { gradientClass: 'from-[#EDE9FE] via-[#DDD6FE] to-[#C4B5FD]', isLight: true },
  navy: { gradientClass: 'from-[#1E3A8A] via-[#172554] to-[#0B122E]' },
  indigo: { gradientClass: 'from-[#6366F1] via-[#4F46E5] to-[#312E81]' },
  ocean: { gradientClass: 'from-[#2563EB] via-[#1D4ED8] to-[#1E3A8A]' },
  sky: { gradientClass: 'from-[#38BDF8] via-[#0284C7] to-[#0369A1]' },
  aqua: { gradientClass: 'from-[#67E8F9] via-[#06B6D4] to-[#0E7490]', isLight: true },
  forest: { gradientClass: 'from-[#166534] via-[#14532D] to-[#052E16]' },
  olive: { gradientClass: 'from-[#84A94B] via-[#5D7A32] to-[#3F5320]' },
  emerald: { gradientClass: 'from-[#34D399] via-[#059669] to-[#065F46]' },
  teal: { gradientClass: 'from-[#2DD4BF] via-[#0D9488] to-[#115E59]' },
  lime: { gradientClass: 'from-[#A3E635] via-[#84CC16] to-[#4D7C0F]', isLight: true },
  mint: { gradientClass: 'from-[#A7F3D0] via-[#6EE7B7] to-[#34D399]', isLight: true },
  sage: { gradientClass: 'from-[#DCE7DC] via-[#B8CBB8] to-[#8EA88E]', isLight: true }
};

const ISSUER_PLATE_RULES: readonly IssuerPlateRule[] = [
  { keywords: ['국민', 'KB'], gradientClass: 'from-[#7C6855] via-[#5E4E3F] to-[#43372C]', brandShort: 'KB' },
  { keywords: ['신한'], gradientClass: 'from-[#2563EB] via-[#1D4ED8] to-[#172554]', brandShort: 'SH' },
  { keywords: ['현대'], gradientClass: 'from-[#2C313A] via-[#1C1F26] to-[#111318]', brandShort: 'HD' },
  { keywords: ['삼성'], gradientClass: 'from-[#3B82F6] via-[#1D4ED8] to-[#1E3A8A]', brandShort: 'SS' },
  { keywords: ['롯데'], gradientClass: 'from-[#BE123C] via-[#9F1239] to-[#4C0519]', brandShort: 'LT' },
  { keywords: ['하나'], gradientClass: 'from-[#14B8A6] via-[#0F766E] to-[#115E59]', brandShort: 'HN' },
  { keywords: ['우리'], gradientClass: 'from-[#38BDF8] via-[#0284C7] to-[#075985]', brandShort: 'WR' },
  { keywords: ['농협', 'NH'], gradientClass: 'from-[#22C55E] via-[#15803D] to-[#14532D]', brandShort: 'NH' },
  { keywords: ['BC', '비씨'], gradientClass: 'from-[#EF4444] via-[#DC2626] to-[#991B1B]', brandShort: 'BC' },
  { keywords: ['씨티', 'Citi', 'CITI'], gradientClass: 'from-[#0EA5E9] via-[#0369A1] to-[#1E3A8A]', brandShort: 'CT' },
  { keywords: ['카카오'], gradientClass: 'from-[#FDE047] via-[#FACC15] to-[#EAB308]', brandShort: 'KK', isLight: true },
  { keywords: ['토스'], gradientClass: 'from-[#3B82F6] via-[#1E40AF] to-[#0F172A]', brandShort: 'TS' },
  { keywords: ['케이뱅크', 'K뱅크', 'Kbank'], gradientClass: 'from-[#6366F1] via-[#4338CA] to-[#1E1B4B]', brandShort: 'KBK' },
  { keywords: ['네이버'], gradientClass: 'from-[#10B981] via-[#059669] to-[#065F46]', brandShort: 'NP' },
  { keywords: ['기업', 'IBK'], gradientClass: 'from-[#2563EB] via-[#1D4ED8] to-[#1E3A8A]', brandShort: 'IBK' },
  { keywords: ['제일', 'SC'], gradientClass: 'from-[#10B981] via-[#047857] to-[#064E3B]', brandShort: 'SC' },
  { keywords: ['수협', 'Sh'], gradientClass: 'from-[#38BDF8] via-[#0284C7] to-[#1E3A8A]', brandShort: 'SU' },
  { keywords: ['우체국'], gradientClass: 'from-[#F97316] via-[#C2410C] to-[#7C2D12]', brandShort: 'EP' },
  { keywords: ['새마을', 'MG'], gradientClass: 'from-[#0EA5E9] via-[#0369A1] to-[#0C4A6E]', brandShort: 'MG' },
  { keywords: ['신협', 'CU'], gradientClass: 'from-[#3B82F6] via-[#1E40AF] to-[#312E81]', brandShort: 'CU' },
  { keywords: ['iM', '대구', 'DGB'], gradientClass: 'from-[#2DD4BF] via-[#0D9488] to-[#115E59]', brandShort: 'iM' },
  { keywords: ['부산', 'BNK'], gradientClass: 'from-[#E11D48] via-[#9F1239] to-[#4C0519]', brandShort: 'BNK' },
  { keywords: ['경남'], gradientClass: 'from-[#F43F5E] via-[#BE123C] to-[#881337]', brandShort: 'KN' },
  { keywords: ['광주', 'KJB'], gradientClass: 'from-[#3B82F6] via-[#1D4ED8] to-[#172554]', brandShort: 'KJ' },
  { keywords: ['전북', 'JB'], gradientClass: 'from-[#60A5FA] via-[#2563EB] to-[#1E3A8A]', brandShort: 'JB' },
  { keywords: ['제주'], gradientClass: 'from-[#38BDF8] via-[#0284C7] to-[#0369A1]', brandShort: 'JJ' }
];

const DEFAULT_PLATE_STYLE: PlateStyle = {
  gradientClass: 'from-[#64748B] via-[#475569] to-[#1E293B]',
  brandShort: 'CD'
};

export const getIssuerPlateStyle = (issuer?: string): PlateStyle => {
  const normalized = (issuer ?? '').trim();
  if (!normalized) return DEFAULT_PLATE_STYLE;
  return ISSUER_PLATE_RULES.find((rule) => rule.keywords.some((keyword) => normalized.includes(keyword))) ?? DEFAULT_PLATE_STYLE;
};

export const resolvePlateStyle = (issuer?: string, color?: CardPlateColor | string | null): PlateStyle => {
  const issuerStyle = getIssuerPlateStyle(issuer);
  if (color && color in CARD_PLATE_PRESETS) {
    const preset = CARD_PLATE_PRESETS[color as CardPlateColor];
    return { ...preset, brandShort: issuerStyle.brandShort };
  }
  return issuerStyle;
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', Record<CardPlateOrientation, string>> = {
  sm: {
    vertical: 'h-[40px] w-[26px] rounded-[2px] p-[3px]',
    horizontal: 'h-[26px] w-[42px] rounded-[2px] px-1 py-[3px]'
  },
  md: {
    vertical: 'h-[48px] w-[32px] rounded-[3px] p-1',
    horizontal: 'h-[32px] w-[50px] rounded-[3px] px-1.5 py-1'
  },
  lg: {
    vertical: 'h-[92px] w-[58px] rounded-[4px] p-2',
    horizontal: 'h-[58px] w-[92px] rounded-[4px] px-2.5 py-2'
  }
};

export const MiniCardPlate = ({
  issuer,
  last4,
  kind = 'credit',
  color,
  orientation = 'vertical',
  label,
  inactive = false,
  size = 'md',
  className
}: {
  issuer?: string;
  last4?: string;
  kind?: 'credit' | 'debit';
  color?: CardPlateColor | string | null;
  orientation?: CardPlateOrientation;
  label?: string | null;
  inactive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) => {
  const { gradientClass, brandShort, isLight } = resolvePlateStyle(issuer, color);
  const labelLines = (label?.trim() || brandShort).split('\n').slice(0, 2);
  const isHorizontal = orientation === 'horizontal';
  const isLg = size === 'lg';
  const isSm = size === 'sm';
  const hasIssuerLogo = Boolean(resolveInstitutionLogoCode(issuer));

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 flex-col justify-between overflow-hidden bg-linear-to-br shadow-xs ring-1 ring-inset select-none',
        isLight ? 'text-slate-900 ring-slate-900/12' : 'text-white ring-white/20',
        SIZE_CLASSES[size][orientation],
        gradientClass,
        inactive && 'opacity-50 grayscale',
        className
      )}
    >
      <span className={cn('pointer-events-none absolute -top-3 -right-3 rounded-full blur-[3px]', isLg ? 'size-14' : 'size-8', isLight ? 'bg-white/55' : 'bg-white/16')} />
      <span className={cn('pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t', isLight ? 'from-slate-900/5 to-transparent' : 'from-black/18 to-transparent')} />
      {hasIssuerLogo && isHorizontal ? (
        <InstitutionLogo
          name={issuer}
          showFallback={false}
          className={cn(
            'pointer-events-none absolute z-10',
            isLg ? 'top-1.5 right-1.5 size-[8px]' : isSm ? 'top-[2px] right-[2px] size-[4px]' : 'top-[3px] right-[3px] size-[4.5px]'
          )}
        />
      ) : null}
      {isHorizontal ? (
        <>
          <span
            className={cn(
              'relative flex w-full min-w-0 flex-col self-start text-left leading-[1.15] font-extrabold tracking-tight',
              isLight ? 'text-slate-900/80' : 'text-white/90',
              isLg ? 'text-[8px]' : isSm ? 'text-[4px]' : 'text-[4.5px]',
              hasIssuerLogo && (isLg ? 'pr-[13px]' : isSm ? 'pr-[7px]' : 'pr-[8px]')
            )}
          >
            {labelLines.map((line, index) => (
              <span key={index} className="block max-w-full truncate">
                {line}
              </span>
            ))}
          </span>
          {isLg ? (
            <span
              className={cn(
                'pointer-events-none absolute top-1/2 right-2.5 inline-block h-3 w-4 -translate-y-1/2 rounded-[2px] border',
                isLight ? 'border-slate-700/20 bg-slate-900/10' : 'border-amber-100/35 bg-amber-200/45'
              )}
            />
          ) : (
            <span className={cn('pointer-events-none absolute top-1/2 right-1.5 inline-block h-[5px] w-[7px] -translate-y-1/2 rounded-[1px]', isLight ? 'bg-slate-900/18' : 'bg-white/30')} />
          )}
        </>
      ) : (
        <span className="relative flex w-full min-w-0 flex-col items-center">
          {isLg ? (
            <span className={cn('inline-block h-[16px] w-[12px] shrink-0 rounded-[2px] border', isLight ? 'border-slate-700/20 bg-slate-900/10' : 'border-amber-100/35 bg-amber-200/45')} />
          ) : (
            <span className={cn('inline-block shrink-0 rounded-[1px]', isSm ? 'h-[7px] w-[5px]' : 'h-[8px] w-[6px]', isLight ? 'bg-slate-900/18' : 'bg-white/30')} />
          )}
          <span
            className={cn(
              'flex w-full min-w-0 flex-col self-start text-left leading-[1.15] font-extrabold tracking-tight',
              isLight ? 'text-slate-900/80' : 'text-white/90',
              isLg ? 'mt-2 text-[8px]' : isSm ? 'mt-1 text-[4px]' : 'mt-1 text-[4.5px]'
            )}
          >
            {labelLines.map((line, index) => (
              <span key={index} className="block max-w-full truncate">
                {line}
              </span>
            ))}
          </span>
        </span>
      )}
      <span className={cn('relative flex shrink-0', isHorizontal ? 'items-end justify-between gap-1' : 'flex-col items-end gap-[1px]')}>
        {isLg && kind === 'debit' ? <span className={cn('leading-none font-bold tracking-wider uppercase', isLight ? 'text-slate-700/70' : 'text-white/65', 'text-[6px]')}>CHECK</span> : null}
        {!isHorizontal && hasIssuerLogo ? (
          <span className="flex items-center gap-[2px]">
            {last4 ? (
              <span className={cn('leading-none font-bold tracking-tight tabular-nums', isLight ? 'text-slate-900/90' : 'text-white/95', isLg ? 'text-[8px]' : isSm ? 'text-[4px]' : 'text-[4.5px]')}>
                {last4}
              </span>
            ) : null}
            <InstitutionLogo
              name={issuer}
              showFallback={false}
              className={cn(
                isLg ? 'size-[8px]' : isSm ? 'size-[4px]' : 'size-[4.5px]'
              )}
            />
          </span>
        ) : last4 ? (
          <span className={cn('leading-none font-bold tracking-tight tabular-nums', isLight ? 'text-slate-900/90' : 'text-white/95', isLg ? 'text-[8px]' : isSm ? 'text-[4px]' : 'text-[4.5px]')}>
            {last4}
          </span>
        ) : null}
      </span>
    </span>
  );
};
