export const CARD_PLATE_ORIENTATION_VALUES = ['vertical', 'horizontal'] as const;
export type CardPlateOrientation = (typeof CARD_PLATE_ORIENTATION_VALUES)[number];

export const CARD_PLATE_LABEL_MAX_LENGTH = 15;

export const CARD_PLATE_ORIENTATION_OPTIONS: ReadonlyArray<{ value: CardPlateOrientation; label: string }> = [
  { value: 'vertical', label: '세로형' },
  { value: 'horizontal', label: '가로형' }
];

export const CARD_PLATE_COLOR_VALUES = ['obsidian', 'slate', 'silver', 'sand', 'ocean', 'indigo', 'sky', 'teal', 'emerald', 'amber', 'rose', 'coral'] as const;

export type CardPlateColor = (typeof CARD_PLATE_COLOR_VALUES)[number];

export const CARD_PLATE_COLOR_OPTIONS: ReadonlyArray<{ value: CardPlateColor; label: string }> = [
  { value: 'obsidian', label: '옵시디언 블랙' },
  { value: 'slate', label: '슬레이트 그레이' },
  { value: 'silver', label: '실버 메탈' },
  { value: 'sand', label: '샌드 베이지' },
  { value: 'ocean', label: '오션 블루' },
  { value: 'indigo', label: '인디고' },
  { value: 'sky', label: '스카이 블루' },
  { value: 'teal', label: '틸 그린' },
  { value: 'emerald', label: '에메랄드' },
  { value: 'amber', label: '앰버 골드' },
  { value: 'rose', label: '로즈 버건디' },
  { value: 'coral', label: '코랄 레드' }
];
