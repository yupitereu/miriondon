import { Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { Building2 } from 'lucide-react';

type InstitutionMatchRule = {
  code: string;
  keywords: readonly string[];
};

/**
 * 금융결제원 기관코드 기반 로고 매핑 테이블.
 * 증권사·계열사 등 더 구체적인 키워드를 일반 은행명보다 앞에 배치한다.
 */
const INSTITUTION_MATCH_RULES: readonly InstitutionMatchRule[] = [
  // 증권사 (200번대) — 일반 브랜드명보다 먼저 매칭
  { code: '218', keywords: ['kb증권', '국민증권'] },
  { code: '271', keywords: ['토스증권'] },
  { code: '288', keywords: ['카카오페이증권', '카카오페이', '카페이'] },
  { code: '278', keywords: ['신한투자증권', '신한투자', '신한금융투자', '신한증권'] },
  { code: '270', keywords: ['하나증권', '하나금융투자', '하나투자'] },
  { code: '247', keywords: ['nh투자증권', 'nh투자', '나무증권', '농협투자', 'nh증권'] },
  { code: '238', keywords: ['미래에셋증권', '미래에셋'] },
  { code: '240', keywords: ['삼성증권'] },
  { code: '243', keywords: ['한국투자증권', '한국투자', '한투증권', '한투'] },
  { code: '264', keywords: ['키움증권', '키움'] },
  { code: '287', keywords: ['메리츠증권', '메리츠'] },
  { code: '209', keywords: ['유안타증권', '유안타'] },
  { code: '261', keywords: ['교보증권'] },
  { code: '262', keywords: ['하이투자증권', '하이투자', 'im증권'] },
  { code: '263', keywords: ['현대차증권'] },
  { code: '265', keywords: ['ls증권', '이베스트투자증권', '이베스트'] },
  { code: '266', keywords: ['sk증권'] },
  { code: '267', keywords: ['대신증권', '크레온'] },
  { code: '269', keywords: ['한화투자증권', '한화증권'] },
  { code: '279', keywords: ['db금융투자', 'db증권'] },
  { code: '280', keywords: ['유진투자증권', '유진투자'] },
  { code: '290', keywords: ['부국증권'] },
  { code: '291', keywords: ['신영증권'] },
  { code: '292', keywords: ['케이프투자증권', '케이프'] },
  { code: '294', keywords: ['한국포스증권', '포스증권', '우리투자증권'] },

  // 은행 (000번대)
  { code: '090', keywords: ['카카오뱅크', '카뱅', '카카오'] },
  { code: '092', keywords: ['토스뱅크', '토스'] },
  { code: '089', keywords: ['케이뱅크', 'k뱅크', 'kbank'] },
  { code: '004', keywords: ['kb국민', '국민은행', '국민', 'kb'] },
  { code: '088', keywords: ['신한은행', '신한'] },
  { code: '081', keywords: ['하나은행', 'keb하나', '하나'] },
  { code: '020', keywords: ['우리은행', '우리'] },
  { code: '011', keywords: ['nh농협', '농협은행', '농협', '지역농협', 'nh'] },
  { code: '003', keywords: ['ibk기업', '기업은행', '기업', 'ibk'] },
  { code: '002', keywords: ['kdb산업', '산업은행', '산업', 'kdb'] },
  { code: '007', keywords: ['수협은행', '수협', 'sh수협'] },
  { code: '023', keywords: ['sc제일', '제일은행', 'sc은행', 'sc'] },
  { code: '027', keywords: ['씨티은행', '씨티', '한국씨티', 'citi'] },
  { code: '031', keywords: ['im뱅크', '대구은행', 'dgb', '대구'] },
  { code: '032', keywords: ['부산은행', 'bnk부산', '부산'] },
  { code: '039', keywords: ['경남은행', 'bnk경남', '경남'] },
  { code: '034', keywords: ['광주은행', '광주'] },
  { code: '035', keywords: ['제주은행', '제주'] },
  { code: '037', keywords: ['전북은행', '전북'] },
  { code: '045', keywords: ['새마을금고', '새마을', 'mg새마을'] },
  { code: '048', keywords: ['신협', '신용협동조합'] },
  { code: '050', keywords: ['저축은행', 'sbi저축', 'ok저축', '웰컴저축', '애큐온저축', '페퍼저축'] },
  { code: '064', keywords: ['산림조합'] },
  { code: '071', keywords: ['우체국'] },
  { code: '054', keywords: ['hsbc'] },
  { code: '055', keywords: ['도이치'] },
  { code: '060', keywords: ['boa', 'bankofamerica'] },
  { code: '062', keywords: ['중국공상', 'icbc'] },
  { code: '063', keywords: ['중국건설', 'ccb'] },

  // 전업 카드사 · 페이
  { code: 'hyundai-card', keywords: ['현대카드', '현대'] },
  { code: 'samsung-card', keywords: ['삼성카드', '삼성'] },
  { code: 'lotte-card', keywords: ['롯데카드', '롯데', '디지로카'] },
  { code: 'bc-card', keywords: ['bc카드', '비씨카드', '비씨', 'bc'] },
  { code: 'naver-pay', keywords: ['네이버페이', '네이버', 'npay'] }
];

const SIZE_CLASSES = {
  xs: 'size-4',
  sm: 'size-5',
  md: 'size-6',
  lg: 'size-8'
} as const;

const FALLBACK_ICON_CLASSES = {
  xs: 'size-3',
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-4'
} as const;

/** 자유 입력 금융기관명을 금융결제원 기관코드 SVG 파일 키로 정규화해 반환한다. */
export const resolveInstitutionLogoCode = (institution?: string | null): string | null => {
  if (!institution) return null;
  const normalized = institution.replace(/\s+/g, '').toLowerCase();
  if (!normalized) return null;
  for (const rule of INSTITUTION_MATCH_RULES) {
    if (rule.keywords.some((keyword) => normalized.includes(keyword))) {
      return rule.code;
    }
  }
  return null;
};

export type InstitutionLogoSize = keyof typeof SIZE_CLASSES;

/** 국내 주요 은행·증권사 공식 심볼 SVG를 원형 아이콘으로 렌더링하고 미매칭 시 중립 폴백 아이콘을 표시한다. */
export const InstitutionLogo = ({
  name,
  size = 'xs',
  showFallback = true,
  showNameOnHover = false,
  decorative = true,
  className
}: {
  name?: string | null;
  size?: InstitutionLogoSize;
  showFallback?: boolean;
  showNameOnHover?: boolean;
  decorative?: boolean;
  className?: string;
}) => {
  const code = resolveInstitutionLogoCode(name);
  const label = name?.trim();
  const node = !code ? (
    !showFallback ? null : (
      <span
        role={decorative ? undefined : 'img'}
        aria-hidden={decorative || undefined}
        aria-label={decorative ? undefined : (label || '금융기관')}
        className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground', SIZE_CLASSES[size], className)}
      >
        <Building2 aria-hidden="true" className={FALLBACK_ICON_CLASSES[size]} />
      </span>
    )
  ) : (
    <img
      src={`/institutions/${code}.svg`}
      alt={decorative ? '' : (label || '금융기관')}
      aria-hidden={decorative || undefined}
      loading="lazy"
      decoding="async"
      className={cn('shrink-0 rounded-full object-cover', SIZE_CLASSES[size], className)}
    />
  );

  if (!node) return null;

  if (showNameOnHover && label) {
    return (
      <Tooltip delayDuration={120}>
        <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
          <span role="img" aria-label={label} className="inline-flex shrink-0 align-middle">
            {node}
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  }

  return node;
};
