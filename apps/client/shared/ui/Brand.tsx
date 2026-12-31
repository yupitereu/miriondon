import { cn } from '@repo/ui-core';
import { useId } from 'react';

type BrandTone = 'brand' | 'mono-light';
type BrandSize = 'sm' | 'md' | 'lg';

const WORDMARK_SIZES: Record<BrandSize, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl'
};

export const BrandSymbol = ({ className, tone = 'brand' }: { className?: string; tone?: BrandTone }) => {
  const uid = useId().replace(/:/g, '');
  const isMonoLight = tone === 'mono-light';

  const backGradId = `${uid}-back`;
  const frontGradId = `${uid}-front`;
  const highlightGradId = `${uid}-highlight`;
  const shadowFilterId = `${uid}-shadow`;

  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={backGradId} x1="0" y1="1" x2="0.8" y2="0">
          {isMonoLight ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.58" />
            </>
          ) : (
            <>
              <stop offset="0%" className="[stop-color:#49AB9F] dark:[stop-color:#218F84]" />
              <stop offset="100%" className="[stop-color:#A7E6DA] dark:[stop-color:#69D4C2]" />
            </>
          )}
        </linearGradient>

        <linearGradient id={frontGradId} x1="0" y1="0" x2="0.7" y2="1">
          {isMonoLight ? (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E6DAE8" />
            </>
          ) : (
            <>
              <stop offset="0%" className="[stop-color:#793270] dark:[stop-color:#D9ACEC]" />
              <stop offset="100%" className="[stop-color:#592154] dark:[stop-color:#B37ACD]" />
            </>
          )}
        </linearGradient>

        <radialGradient id={highlightGradId} cx="0.12" cy="0.05" r="0.85">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isMonoLight ? 0.35 : 0.25} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        <filter id={shadowFilterId} filterUnits="userSpaceOnUse" x="0" y="0" width="48" height="48" colorInterpolationFilters="sRGB">
          <feDropShadow dx="1" dy="1.4" stdDeviation="1.6" floodColor="#260A24" floodOpacity="0.22" />
        </filter>
      </defs>

      <rect x="20.5" y="10" width="19" height="27" rx="6.3" transform="rotate(14 30 23.5)" fill={`url(#${backGradId})`} />

      <g transform="rotate(-11 18 24.5)">
        <rect x="8.5" y="11" width="19.5" height="27" rx="6.3" fill={`url(#${frontGradId})`} filter={`url(#${shadowFilterId})`} />
        <rect x="8.5" y="11" width="19.5" height="27" rx="6.3" fill={`url(#${highlightGradId})`} />
        <rect
          x="13"
          y="17.5"
          width="7.2"
          height="3.3"
          rx="1.65"
          className={isMonoLight ? undefined : 'fill-white dark:fill-[#201B28]'}
          fill={isMonoLight ? 'hsl(var(--hero-to))' : undefined}
        />
      </g>
    </svg>
  );
};

export const BRAND_BETA_ENABLED = false;

export const BrandBetaBadge = ({ tone = 'brand', className }: { tone?: BrandTone; className?: string }) => {
  if (!BRAND_BETA_ENABLED) return null;
  const isMonoLight = tone === 'mono-light';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-bold tracking-[0.04em]',
        isMonoLight ? 'border-white/30 bg-white/15 text-white' : 'border-primary/25 bg-primary-tint text-primary',
        className
      )}
    >
      BETA
    </span>
  );
};

export const BrandWordmark = ({ tone = 'brand', size = 'md', beta = BRAND_BETA_ENABLED, className }: { tone?: BrandTone; size?: BrandSize; beta?: boolean; className?: string }) => {
  const isMonoLight = tone === 'mono-light';

  return (
    <span className={cn('inline-flex select-none items-baseline leading-none font-[850] tracking-[-0.055em]', WORDMARK_SIZES[size], className)}>
      <span
        className={
          isMonoLight
            ? 'text-white'
            : 'bg-[linear-gradient(155deg,#a65b9c_12%,#4b1545_88%)] bg-clip-text text-transparent dark:bg-[linear-gradient(155deg,#f1d5fc_12%,#ab69cd_88%)]'
        }
      >
        미리
      </span>
      <span
        className={
          isMonoLight
            ? 'text-white/75'
            : 'bg-[linear-gradient(155deg,#30a395_12%,#054b45_88%)] bg-clip-text text-transparent dark:bg-[linear-gradient(155deg,#b7faeb_12%,#33ae9d_88%)]'
        }
      >
        온돈
      </span>
      {beta ? <BrandBetaBadge tone={tone} className="ml-1.5 self-center" /> : null}
    </span>
  );
};
