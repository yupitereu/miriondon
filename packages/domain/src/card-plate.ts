export const CARD_PLATE_ORIENTATION_VALUES = ['vertical', 'horizontal'] as const;
export type CardPlateOrientation = (typeof CARD_PLATE_ORIENTATION_VALUES)[number];

export const CARD_PLATE_LABEL_LINE_MAX_LENGTH = 15;
export const CARD_PLATE_LABEL_MAX_LENGTH = CARD_PLATE_LABEL_LINE_MAX_LENGTH * 2 + 1;

export const CARD_PLATE_ORIENTATION_OPTIONS: ReadonlyArray<{ value: CardPlateOrientation; label: string }> = [
  { value: 'vertical', label: '세로형' },
  { value: 'horizontal', label: '가로형' }
];

export const CARD_PLATE_COLOR_VALUES = [
  // 무채색 (진함 → 밝음)
  'obsidian',
  'charcoal',
  'slate',
  'ash',
  'cloud',
  'silver',
  'pearl',
  // 브라운·주황·노랑 (진함 → 밝음)
  'espresso',
  'bronze',
  'tangerine',
  'amber',
  'mustard',
  'lemon',
  'champagne',
  'sand',
  // 빨강·핑크 (진함 → 밝음)
  'wine',
  'rose',
  'crimson',
  'scarlet',
  'coral',
  'blush',
  // 보라 (진함 → 밝음)
  'plum',
  'violet',
  'lavender',
  // 파랑 (진함 → 밝음)
  'navy',
  'indigo',
  'ocean',
  'sky',
  'aqua',
  // 초록 (진함 → 밝음)
  'forest',
  'olive',
  'emerald',
  'teal',
  'lime',
  'mint',
  'sage'
] as const;

export type CardPlateColor = (typeof CARD_PLATE_COLOR_VALUES)[number];

export const CARD_PLATE_COLOR_OPTIONS: ReadonlyArray<{ value: CardPlateColor; label: string }> = [
  { value: 'obsidian', label: '옵시디언 블랙' },
  { value: 'charcoal', label: '차콜 그라파이트' },
  { value: 'slate', label: '슬레이트 그레이' },
  { value: 'ash', label: '애쉬 그레이' },
  { value: 'cloud', label: '라이트 그레이' },
  { value: 'silver', label: '실버 메탈' },
  { value: 'pearl', label: '펄 화이트' },
  { value: 'espresso', label: '에스프레소 브라운' },
  { value: 'bronze', label: '브론즈 코퍼' },
  { value: 'tangerine', label: '탠저린 오렌지' },
  { value: 'amber', label: '앰버 골드' },
  { value: 'mustard', label: '머스타드 옐로우' },
  { value: 'lemon', label: '레몬 옐로우' },
  { value: 'champagne', label: '샴페인 골드' },
  { value: 'sand', label: '샌드 베이지' },
  { value: 'wine', label: '딥 와인' },
  { value: 'rose', label: '로즈 버건디' },
  { value: 'crimson', label: '크림슨 레드' },
  { value: 'scarlet', label: '스칼렛 레드' },
  { value: 'coral', label: '코랄 레드' },
  { value: 'blush', label: '블러쉬 핑크' },
  { value: 'plum', label: '플럼 퍼플' },
  { value: 'violet', label: '바이올렛' },
  { value: 'lavender', label: '라벤더' },
  { value: 'navy', label: '미드나잇 네이비' },
  { value: 'indigo', label: '인디고' },
  { value: 'ocean', label: '오션 블루' },
  { value: 'sky', label: '스카이 블루' },
  { value: 'aqua', label: '아쿠아 블루' },
  { value: 'forest', label: '포레스트 그린' },
  { value: 'olive', label: '올리브 그린' },
  { value: 'emerald', label: '에메랄드' },
  { value: 'teal', label: '틸 그린' },
  { value: 'lime', label: '라임 그린' },
  { value: 'mint', label: '민트' },
  { value: 'sage', label: '세이지 그린' }
];
