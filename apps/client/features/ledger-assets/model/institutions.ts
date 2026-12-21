const BANKS = [
  'KB국민은행',
  '신한은행',
  '우리은행',
  '하나은행',
  'NH농협은행',
  'IBK기업은행',
  '카카오뱅크',
  '토스뱅크',
  '케이뱅크',
  'SC제일은행',
  '씨티은행',
  '우체국',
  '새마을금고',
  '신협',
  '수협은행',
  'iM뱅크(대구)',
  '부산은행',
  '경남은행',
  '광주은행',
  '전북은행',
  '제주은행',
  'KDB산업은행',
  'SBI저축은행',
  'OK저축은행'
] as const;

const SECURITIES = [
  '미래에셋증권',
  '삼성증권',
  '키움증권',
  '한국투자증권',
  'NH투자증권',
  'KB증권',
  '토스증권',
  '카카오페이증권',
  '신한투자증권',
  '하나증권',
  '메리츠증권',
  '대신증권',
  '유안타증권',
  '한화투자증권',
  'IBK투자증권',
  '교보증권',
  '현대차증권',
  'LS증권',
  '신영증권'
] as const;

const INSURERS = ['삼성생명', '한화생명', '교보생명', '미래에셋생명', '신한라이프', 'KB라이프', '삼성화재', '현대해상', 'DB손해보험', 'KB손해보험'] as const;

const CRYPTO_EXCHANGES = ['업비트', '빗썸', '코인원', '코빗', '고팍스', '바이낸스', '코인베이스', '바이비트', 'OKX'] as const;

export const getInstitutionSuggestions = (subtype: string): readonly string[] => {
  switch (subtype) {
    case 'stock_bond_fund':
      return SECURITIES;
    case 'pension':
      return [...SECURITIES, ...BANKS, ...INSURERS];
    case 'insurance':
      return INSURERS;
    case 'digital_asset':
      return CRYPTO_EXCHANGES;
    case 'bank_account':
      return [...BANKS, ...SECURITIES];
    case 'savings':
    case 'foreign_currency_account':
    case 'gold_account':
    case 'silver_account':
    default:
      return BANKS;
  }
};
