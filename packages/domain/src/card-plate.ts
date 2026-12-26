export const CARD_PLATE_ORIENTATION_VALUES = ['vertical', 'horizontal'] as const;
export type CardPlateOrientation = (typeof CARD_PLATE_ORIENTATION_VALUES)[number];

export const CARD_PLATE_LABEL_MAX_LENGTH = 15;

export const CARD_PLATE_ORIENTATION_OPTIONS: ReadonlyArray<{ value: CardPlateOrientation; label: string }> = [
  { value: 'vertical', label: '세로형' },
  { value: 'horizontal', label: '가로형' }
];

export const CARD_PLATE_COLOR_VALUES = [
  'obsidian',
  'charcoal',
  'slate',
  'silver',
  'pearl',
  'sand',
  'espresso',
  'bronze',
  'champagne',
  'amber',
  'lemon',
  'tangerine',
  'coral',
  'crimson',
  'rose',
  'wine',
  'blush',
  'plum',
  'violet',
  'lavender',
  'indigo',
  'navy',
  'ocean',
  'sky',
  'aqua',
  'mint',
  'teal',
  'emerald',
  'olive',
  'sage'
] as const;

export type CardPlateColor = (typeof CARD_PLATE_COLOR_VALUES)[number];

export const CARD_PLATE_COLOR_OPTIONS: ReadonlyArray<{ value: CardPlateColor; label: string }> = [
  { value: 'obsidian', label: '옵시디언 블랙' },
  { value: 'charcoal', label: '차콜 그라파이트' },
  { value: 'slate', label: '슬레이트 그레이' },
  { value: 'silver', label: '실버 메탈' },
  { value: 'pearl', label: '펄 화이트' },
  { value: 'sand', label: '샌드 베이지' },
  { value: 'espresso', label: '에스프레소 브라운' },
  { value: 'bronze', label: '브론즈 코퍼' },
  { value: 'champagne', label: '샴페인 골드' },
  { value: 'amber', label: '앰버 골드' },
  { value: 'lemon', label: '레몬 옐로우' },
  { value: 'tangerine', label: '탠저린 오렌지' },
  { value: 'coral', label: '코랄 레드' },
  { value: 'crimson', label: '크림슨 레드' },
  { value: 'rose', label: '로즈 버건디' },
  { value: 'wine', label: '딥 와인' },
  { value: 'blush', label: '블러쉬 핑크' },
  { value: 'plum', label: '플럼 퍼플' },
  { value: 'violet', label: '바이올렛' },
  { value: 'lavender', label: '라벤더' },
  { value: 'indigo', label: '인디고' },
  { value: 'navy', label: '미드나잇 네이비' },
  { value: 'ocean', label: '오션 블루' },
  { value: 'sky', label: '스카이 블루' },
  { value: 'aqua', label: '아쿠아 블루' },
  { value: 'mint', label: '민트' },
  { value: 'teal', label: '틸 그린' },
  { value: 'emerald', label: '에메랄드' },
  { value: 'olive', label: '올리브 그린' },
  { value: 'sage', label: '세이지 그린' }
];
