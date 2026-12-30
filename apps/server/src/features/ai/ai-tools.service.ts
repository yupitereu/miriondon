import { randomUUID } from 'node:crypto';

import { BadRequestException, Injectable } from '@nestjs/common';
import { getKstDateParts, getKstYearMonth } from '@repo/domain';
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  cardConditions,
  cardPerformanceRules,
  cardProducts,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  incomeDetails,
  incomeItems,
  incomes,
  installments,
  ledgerInvitations,
  ledgerMembers,
  ledgers,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';
import { AssetsService } from '../assets/assets.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { hasCardPerformanceCondition } from '../expenses/expense-payment';
import { decodePrepaidDetails, validPrepaidReceipt } from '../expenses/expense-prepaid';
import { readOccurrenceCardPoints } from '../expenses/occurrence-card-points';
import { FundsService } from '../funds/funds.service';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { shiftMonth, toMonthDate } from '../ledger-months/month-date';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { LedgerPlanService } from '../ledger-settings/plan/ledger-plan.service';
import { SettlementAnnualService } from '../settlement/settlement-annual.service';
import { SettlementMonthlyService } from '../settlement/settlement-monthly.service';

import { matchExpenseDuplicates, type ExistingExpenseCandidate } from './ai-expense-duplicates';
import { resolveExpenseSplits } from './ai-expense-splits';
import { productGuideTopics, readProductGuide } from './ai-product-guide';
import { AiRulesService } from './ai-rules.service';
import type { AiDraftItemDto, AiDuplicateCandidateDto, AiExpenseTaxInfoDto, AiIncomeLineDto, AiModelDraftItem } from './ai.dto';

export type AiToolDefinition = {
  type: 'function';
  name: string;
  description: string;
  strict: true;
  parameters: Record<string, unknown>;
};

export const AI_READ_TOOLS: readonly AiToolDefinition[] = [
  {
    type: 'function',
    name: 'get_product_guide',
    description: '미리온돈 기능별 정책과 사용법, 화면 경로와 제한을 조회합니다. 관련 주제를 1~4개만 선택하세요. 개인별 데이터는 제공하지 않습니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['topics'],
      properties: { topics: { type: 'array', items: { type: 'string', enum: productGuideTopics }, minItems: 1, maxItems: 4 } }
    }
  },
  {
    type: 'function',
    name: 'get_ledger_months',
    description: '현재 가계부에 실제로 생성된 장부의 최초·마지막 연월, 생성 월 수와 연속된 구간을 조회합니다. 몇 월까지 만들었는지, 특정 월 생성 여부와 빈 월을 확인할 때 사용합니다.',
    strict: true,
    parameters: { type: 'object', additionalProperties: false, required: [], properties: {} }
  },
  {
    type: 'function',
    name: 'get_ledger_settings',
    description: '가계부 설정 전반(세무기록 여부, 본인 구성원명, 플랜·정원·잔여 AI 크레딧, 구성원·미참여 구성원·초대 현황, 분류·기본 예산, 고정 수입·고정 지출 규칙 및 실행일·결제수단)을 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: [],
      properties: {}
    }
  },
  {
    type: 'function',
    name: 'get_assets_overview',
    description: '자산·부채 전체 현황(금융기관, 세부유형, 외화·금·은 보유량 및 시세, 원화 평가액, 순자산, 예정 현금흐름, 생활비 기준액, 총 미수금)을 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: [],
      properties: {}
    }
  },
  {
    type: 'function',
    name: 'get_transaction_confirmations',
    description: '예정일이 지난 미확인 입금과 지출, 카드 결제대금을 월 구분 없이 조회합니다. 완료 처리는 프로필 옆 ‘확인할 거래’에서 사용자가 직접 합니다.',
    strict: true,
    parameters: { type: 'object', additionalProperties: false, required: [], properties: {} }
  },
  {
    type: 'function',
    name: 'get_funds_summary',
    description: '특정 연·월의 납부 관리 현황(준비 필요·납부 대기·납부 완료 항목 및 합계, 결제 계좌별 잔액·보정액, 출금 원천 계좌)을 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'month'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        month: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_monthly_summary',
    description: '특정 연·월의 예산·이월 예산·남은 예산, 소비/저축 구분별·분류별·구성원별 지출 합계, 일별 지출 추이, 구성원별 수입(지급·공제·순수입) 합계를 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'month'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        month: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_annual_summary',
    description: '특정 연도의 월별 수입·지출·예산 추이(1~12월)와 연간 분류별 합계·전년 비교를 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_cards_summary',
    description: '특정 연·월의 카드별 소유자·결제일·연결 계좌·이용기간·결제 예정 금액, 카드 실적(인정 금액·구간·부족액), 카드 혜택 설명·티어, 계좌별 납부 예정액을 조회합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'month'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        month: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_recurring_candidates',
    description: '지정한 마지막 장부 월까지 2~12개월의 일반 거래에서 2개월 이상 반복되는 고정 지출·수입 후보를 찾습니다. 기존 규칙과 할부는 제외하며 등록 전 설정과 대조하세요.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'year', 'month', 'months'],
      properties: {
        kind: { type: 'string', enum: ['expense', 'income'] },
        year: { type: 'integer', minimum: 2000, maximum: 2100 },
        month: { type: 'integer', minimum: 1, maximum: 12 },
        months: { type: 'integer', minimum: 2, maximum: 12 }
      }
    }
  },
  {
    type: 'function',
    name: 'get_expenses',
    description:
      '특정 연·월, 연 전체(month=null), 또는 임의 기간(startDate~endDate, YYYY-MM-DD)의 개별 지출 내역을 사용처/키워드(query), 분류(categoryName), 구성원(memberName), 결제수단(paymentMethod), 최신순/금액순(sortBy=amount)으로 조회하고 매칭 합계(totalAmount)를 반환합니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'month', 'startDate', 'endDate', 'categoryName', 'memberName', 'paymentMethod', 'query', 'sortBy', 'limit'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        month: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { type: 'null' }] },
        startDate: { anyOf: [{ type: 'string', description: 'YYYY-MM-DD' }, { type: 'null' }] },
        endDate: { anyOf: [{ type: 'string', description: 'YYYY-MM-DD' }, { type: 'null' }] },
        categoryName: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        memberName: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        paymentMethod: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        query: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        sortBy: { anyOf: [{ type: 'string', enum: ['date', 'amount'] }, { type: 'null' }] },
        limit: { anyOf: [{ type: 'integer', minimum: 1, maximum: 30 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_incomes',
    description:
      '특정 연·월 또는 연 전체(month=null)의 개별 수입 내역(지급·공제 세부 항목, 과세/비과세, 입금 상태, 입금 계좌, 귀속월, 상세 정보)을 구성원(memberName), 제목·지급처(query, 공백과 기호 무시), 소득유형(incomeType), 입금상태(status)로 조회합니다. 기존 수입을 고정 수입으로 만들 때 반드시 조회하고, 원본이 명확하면 sourceIncomeId에 id를 지정하세요. 미지정 일정은 day를 null로 두세요. 원본 명세·계좌·지급일은 자동 계승합니다. 모호하면 초안 없이 질문하세요.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'month', 'memberName', 'query', 'incomeType', 'status', 'sortBy', 'limit'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        month: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { type: 'null' }] },
        memberName: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        query: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        incomeType: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        status: { anyOf: [{ type: 'string', enum: ['pending', 'received', 'all'] }, { type: 'null' }] },
        sortBy: { anyOf: [{ type: 'string', enum: ['date', 'amount'] }, { type: 'null' }] },
        limit: { anyOf: [{ type: 'integer', minimum: 1, maximum: 20 }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_installments',
    description:
      '할부 내역(카드명, 소유자, 거래일, 총원금·잔여원금, 수수료/이자, 월 납입액, 다음·완료 예정월)을 조회합니다. status(active|completed|all), cardName, query(사용처)로 필터링할 수 있습니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['status', 'cardName', 'query'],
      properties: {
        status: { anyOf: [{ type: 'string', enum: ['active', 'completed', 'all'] }, { type: 'null' }] },
        cardName: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        query: { anyOf: [{ type: 'string' }, { type: 'null' }] }
      }
    }
  },
  {
    type: 'function',
    name: 'get_receivables',
    description:
      '1/N 정산(받을 돈) 내역과 대상자(personName), 받은 금액, 남은 금액, 실제 입금 이력(입금일·입금 계좌)을 조회합니다. year, query(대상자명·사용처), status(pending|settled|all)로 필터링할 수 있습니다.',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['year', 'query', 'status'],
      properties: {
        year: { anyOf: [{ type: 'integer', minimum: 2000, maximum: 2100 }, { type: 'null' }] },
        query: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        status: { anyOf: [{ type: 'string', enum: ['pending', 'settled', 'all'] }, { type: 'null' }] }
      }
    }
  }
];

// 표시명과 원본 ID는 그대로 두고 검색할 때만 공백·구분 기호를 무시한다. 기호만 있는 검색도 전체 조회로 넓히지 않는다.
export const searchKey = (value?: string | null) => {
  const text = value?.normalize('NFKC').trim().toLowerCase() ?? '';
  return text.replace(/[^\p{L}\p{N}]/gu, '') || text;
};

export const matchesIncome = (title: string, payer: string | null, query: string) => [title, payer, [payer, title].join(' '), [title, payer].join(' ')].some((text) => searchKey(text).includes(query));

const sanitize = (value: string, maxLength = 120) =>
  value
    // eslint-disable-next-line no-control-regex -- 검색·표시 문자열의 제어 문자를 공백으로 치환한다.
    .replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, maxLength);

/** 영수증 요약 대신 상품 목록이 반환된 경우에만 대표 품목으로 줄인다. */
export function compactReceiptMemo(memo: string) {
  const items = memo.split(/\s*(?:[·ㆍ、;\n]|,(?!\d{3}(?:\D|$)))\s*/).filter(Boolean);
  if (items.length < 3 || items.some((item) => /[.!?]$/.test(item))) return memo;
  const first = items[0]!;
  return first.length <= 14 ? `${first} 외 ${items.length - 1}종` : `상품 ${items.length}종 구매`;
}

export function matchDraftCard<T extends { name: string; productName?: string | null; issuer: string | null; lastFour: string | null }>(
  list: readonly T[],
  raw: Pick<AiModelDraftItem, 'paymentMethodName' | 'cardIssuer' | 'cardLastFour'>
): { card: T | null; recommendations: T[] } {
  const normalize = (value?: string | null) => value?.toLowerCase().replace(/\s+/g, '') ?? '';
  const issuerKey = (value?: string | null) =>
    normalize(value?.replace(/^\s*\d{4}\s+/, ''))
      .replace(/카드$/, '')
      .replace(/^kb국민$/, '국민');
  const issuer = issuerKey(raw.cardIssuer);
  const name = normalize(raw.paymentMethodName);
  const suffix = raw.cardLastFour?.split('');
  if (suffix && suffix.length !== 4) return { card: null, recommendations: [] };
  const visibleDigits = suffix?.filter((digit) => digit !== '*').length ?? 0;
  if (!visibleDigits && !name && !issuer) return { card: null, recommendations: [] };
  const productKey = (value?: string | null) =>
    normalize(value)
      .replace(/^\(신\)/, '')
      .replace(/^kb국민(?:카드)?/, '');
  const candidates = list.filter(
    (card) =>
      (!issuer || issuerKey(card.issuer) === issuer) &&
      (!visibleDigits || (card.lastFour?.length === 4 && suffix?.every((digit, index) => digit === '*' || digit === card.lastFour?.[index]))) &&
      (!name ||
        normalize(card.name) === name ||
        normalize(card.productName) === name ||
        (issuerKey(card.issuer) && issuerKey(card.issuer) === issuerKey(raw.paymentMethodName)) ||
        (issuer === '국민' && productKey(name) && [productKey(card.name), productKey(card.productName)].includes(productKey(name))))
  );
  if (candidates.length === 1 && (visibleDigits >= 3 || name || issuer)) return { card: candidates[0]!, recommendations: [] };
  return { card: null, recommendations: candidates };
}

const yearArgsSchema = z.object({
  year: z.number().int().min(2000).max(2100).nullable().optional()
});

const monthArgsSchema = yearArgsSchema.extend({
  month: z.number().int().min(1).max(12).nullable().optional()
});

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

const expensesArgsSchema = monthArgsSchema.extend({
  startDate: z.string().regex(isoDatePattern).nullable().optional(),
  endDate: z.string().regex(isoDatePattern).nullable().optional(),
  categoryName: z.string().max(40).nullable().optional(),
  memberName: z.string().max(40).nullable().optional(),
  paymentMethod: z.string().max(40).nullable().optional(),
  query: z.string().max(60).nullable().optional(),
  sortBy: z.enum(['date', 'amount']).nullable().optional(),
  limit: z.number().int().min(1).max(30).nullable().optional()
});

const incomesArgsSchema = monthArgsSchema.extend({
  memberName: z.string().max(40).nullable().optional(),
  query: z.string().max(60).nullable().optional(),
  incomeType: z.string().max(40).nullable().optional(),
  status: z.enum(['pending', 'received', 'all']).nullable().optional(),
  sortBy: z.enum(['date', 'amount']).nullable().optional(),
  limit: z.number().int().min(1).max(20).nullable().optional()
});

const installmentsArgsSchema = z.object({
  status: z.enum(['active', 'completed', 'all']).nullable().optional(),
  cardName: z.string().max(40).nullable().optional(),
  query: z.string().max(60).nullable().optional()
});

const receivablesArgsSchema = z.object({
  year: z.number().int().min(2000).max(2100).nullable().optional(),
  query: z.string().max(60).nullable().optional(),
  status: z.enum(['pending', 'settled', 'all']).nullable().optional()
});

type RecurringSample = {
  identity?: string;
  items?: { label: string; amount: number; itemType: string; taxClass: string | null }[];
  title: string;
  payer?: string | null;
  member: string;
  method: string;
  category: string;
  date: string | null;
  amount: number;
};

/** 같은 달의 반복 결제만으로는 월 고정 거래라고 판단하지 않는다. */
export const groupRecurringCandidates = (rows: RecurringSample[]) => {
  const groups = new Map<string, RecurringSample[]>();
  for (const row of rows) {
    if (!row.date || !row.title.trim()) continue;
    const key = JSON.stringify([row.title.replace(/\s+/g, '').toLowerCase(), row.payer, row.identity ?? [row.member, row.method], row.category]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups.values()]
    .flatMap((group) => {
      const months = new Set(group.map((row) => row.date?.slice(0, 7))).size;
      if (months < 2) return [];
      const { title, payer, member, method, category, items } = group[0]!;
      return [
        {
          title,
          payer,
          member,
          method,
          category,
          ...(items ? { latestItems: items.filter((l) => l.amount > 0).slice(0, 40) } : {}),
          months,
          count: group.length,
          samples: group.slice(0, 12).map(({ date, amount }) => ({ date, amount }))
        }
      ];
    })
    .sort((a, b) => b.months - a.months);
};

// 이번 대화 요청에서 조회 도구가 반환한 거래만 고정 지출 원본으로 사용할 수 있다.
export type IncomeSource = {
  title: string;
  payer: string | null;
  ownerMemberId: string;
  assetId: string;
  incomeType: AiDraftItemDto['incomeType'];
  day: number | null;
  monthOffset: number;
  items: AiIncomeLineDto[];
  details?: Record<string, unknown>;
};
export type ExpenseSource = {
  merchant: string;
  day: number;
  amount: number;
  memberId: string;
  categoryId: string | null;
  cardId: string | null;
  assetId: string | null;
  discount: number;
  points: number | null;
  performance: boolean | null;
  reviewNote?: string;
};

@Injectable()
export class AiToolsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly settlementMonthly: SettlementMonthlyService,
    private readonly settlementAnnual: SettlementAnnualService,
    private readonly ledgerSettingsQuery: LedgerSettingsQueryService,
    private readonly ledgerPlan: LedgerPlanService,
    private readonly assetsService: AssetsService,
    private readonly fundsService: FundsService,
    private readonly ledgerMonths: LedgerMonthsService,
    private readonly rules: AiRulesService
  ) {}

  private decryptText(key: Buffer, ledgerId: string, table: string, id: string, field: string, cipher: Buffer | null | undefined): string | null {
    if (!cipher) return null;
    try {
      const version = this.crypto.keyVersion(cipher);
      return this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${version}`);
    } catch {
      return null;
    }
  }

  private resolveTargetMonth(year?: number | null, month?: number | null) {
    const now = getKstYearMonth();
    const y = year ?? now.year;
    const m = month ?? now.month;
    return { year: y, month: m, budgetMonth: `${y}-${String(m).padStart(2, '0')}-01` };
  }

  private async loadMemberNamesMap(ledgerId: string, key: Buffer) {
    const [[ledgerRow], memberRows] = await Promise.all([
      this.db.orm.select({ taxRecordingEnabled: ledgers.taxRecordingEnabled }).from(ledgers).where(eq(ledgers.id, ledgerId)).limit(1),
      this.db.orm
        .select({
          id: ledgerMembers.id,
          userId: ledgerMembers.userId,
          displayNameCipher: ledgerMembers.displayNameCipher,
          taxProfileCipher: ledgerMembers.taxProfileCipher,
          role: ledgerMembers.role,
          status: ledgerMembers.status
        })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.hiddenAt)))
    ]);

    const map = new Map<string, string>();
    const taxProfiles = new Map<string, { isWorker: boolean; isFreelancer: boolean; isBusiness: boolean; businesses: { id: string; name: string; active: boolean }[] }>();
    for (const row of memberRows) {
      map.set(row.id, sanitize(this.decryptText(key, ledgerId, 'ledger_members', row.id, 'display_name', row.displayNameCipher) ?? '구성원', 40));
      const rawTaxText = this.decryptText(key, ledgerId, 'ledger_members', row.id, 'tax_profile', row.taxProfileCipher);
      if (rawTaxText) {
        try {
          const parsed = JSON.parse(rawTaxText) as {
            taxStatus?: string;
            isWorker?: boolean;
            isBusiness?: boolean;
            isFreelancer?: boolean;
            businesses?: { id: string; name: string; active: boolean }[];
          };
          const businesses = Array.isArray(parsed.businesses) ? parsed.businesses : [];
          const hasActiveBusiness = businesses.some((business) => business.active);
          const isWorker = parsed.taxStatus === '근로자' || (parsed.taxStatus === '근로자의 부양가족' && !hasActiveBusiness) || Boolean(parsed.isWorker);
          const isBusiness = hasActiveBusiness || Boolean(parsed.isBusiness);
          const isFreelancer = Boolean(parsed.isFreelancer);
          taxProfiles.set(row.id, { isWorker, isFreelancer, isBusiness, businesses });
        } catch {
          // 손상된 세무 프로필은 무시한다.
        }
      }
    }
    return { memberRows, memberNames: map, memberTaxProfiles: taxProfiles, taxRecordingEnabled: Boolean(ledgerRow?.taxRecordingEnabled) };
  }

  async loadBaseContext(currentUserId: string, ledgerId: string, ledgerName: string, key: Buffer) {
    const { year, month } = getKstYearMonth();
    const [{ memberRows, memberNames, memberTaxProfiles, taxRecordingEnabled = false }, categoryRows, assetRows, cardRows, { rules: preferences }] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active')))
        .limit(50),
      this.db.orm
        .select({
          id: assets.id,
          ownerMemberId: assets.ownerMemberId,
          nameCipher: assets.nameCipher,
          kind: assets.kind,
          currency: assets.currency,
          balanceCipher: assets.balanceCipher,
          isPrivate: assets.isPrivate
        })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.status, 'active')))
        .limit(50),
      this.db.orm
        .select({
          id: cards.id,
          ownerMemberId: cards.ownerMemberId,
          displayNameCipher: cards.displayNameCipher,
          issuerCipher: cards.issuerCipher,
          lastFourCipher: cards.lastFourCipher,
          conditionId: cards.conditionId,
          productName: cardProducts.productName,
          performancePeriod: cardConditions.performancePeriod,
          performanceDescription: cardConditions.performanceDescription,
          exclusionText: cardConditions.exclusionText
        })
        .from(cards)
        .leftJoin(cardConditions, eq(cards.conditionId, cardConditions.id))
        .leftJoin(cardProducts, eq(cardConditions.productId, cardProducts.id))
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.status, 'active')))
        .limit(30),
      this.rules.load(ledgerId, currentUserId, key)
    ]);

    const rules = cardRows.length
      ? await this.db.orm
          .select({ conditionId: cardPerformanceRules.conditionId, period: cardPerformanceRules.periodType })
          .from(cardPerformanceRules)
          .where(
            inArray(
              cardPerformanceRules.conditionId,
              cardRows.map((row) => row.conditionId)
            )
          )
      : [];
    const myMember = memberRows.find((m) => m.userId === currentUserId);

    return {
      preferences: { shared: preferences.shared, personal: preferences.personal },
      ledgerName: sanitize(ledgerName, 60),
      taxRecordingEnabled,
      today: getKstDateParts(new Date()).iso,
      currentMonth: `${year}년 ${month}월`,
      myMemberName: myMember ? (memberNames.get(myMember.id) ?? null) : null,
      members: memberRows
        .filter((m) => m.status === 'joined' || m.status === 'pending' || m.status === 'unjoined')
        .map((m) => {
          const profile = taxRecordingEnabled ? memberTaxProfiles?.get(m.id) : undefined;
          return {
            name: memberNames.get(m.id) ?? '구성원',
            role: m.role,
            status: m.status,
            ...(profile
              ? {
                  taxProfile: {
                    isWorker: profile.isWorker,
                    isFreelancer: profile.isFreelancer,
                    isBusiness: profile.isBusiness,
                    businesses: profile.businesses.filter((b) => b.active).map((b) => b.name)
                  }
                }
              : {})
          };
        }),
      categories: categoryRows.map((row) => sanitize(row.name, 40)).filter(Boolean),
      assets: (() => {
        const currentMemberId = memberRows.find((m) => m.userId === currentUserId)?.id ?? null;
        return assetRows
          .filter((row) => !row.isPrivate || (currentMemberId !== null && row.ownerMemberId === currentMemberId))
          .map((row) => {
            const name = this.decryptText(key, ledgerId, 'assets', row.id, 'name', row.nameCipher);
            if (!name) return null;
            const balanceRaw = this.decryptText(key, ledgerId, 'assets', row.id, 'balance', row.balanceCipher);
            const balance = balanceRaw !== null && Number.isFinite(Number(balanceRaw)) ? Number(balanceRaw) : null;
            return { name: sanitize(name, 60), ownerName: memberNames.get(row.ownerMemberId) ?? null, kind: row.kind, currency: row.currency ?? 'KRW', balance, isPrivate: row.isPrivate };
          })
          .filter((item): item is { name: string; ownerName: string | null; kind: string; currency: string; balance: number | null; isPrivate: boolean } => Boolean(item));
      })(),
      cards: cardRows
        .map((row) => {
          const name = this.decryptText(key, ledgerId, 'cards', row.id, 'display_name', row.displayNameCipher);
          if (!name) return null;
          const periods = rules.filter((rule) => rule.conditionId === row.conditionId).map((rule) => rule.period);
          const hasPerformanceCondition = hasCardPerformanceCondition(row, periods);
          const exclusionText = row.exclusionText?.trim();
          return {
            name: sanitize(name, 60),
            ownerName: memberNames.get(row.ownerMemberId) ?? null,
            productName: row.productName,
            issuer: this.decryptText(key, ledgerId, 'cards', row.id, 'issuer', row.issuerCipher),
            lastFour: this.decryptText(key, ledgerId, 'cards', row.id, 'last_four', row.lastFourCipher),
            hasPerformanceCondition,
            performanceDescription: hasPerformanceCondition && row.performanceDescription ? sanitize(row.performanceDescription, 500) : null,
            exclusionText: hasPerformanceCondition && exclusionText ? sanitize(exclusionText, 2000) : null
          };
        })
        .filter((item) => item !== null)
    };
  }

  async executeTool(
    auth: AuthenticatedRequest['authenticated'],
    ledgerId: string,
    key: Buffer,
    secret: string,
    name: string,
    rawArgs: string,
    expenseSources?: Map<string, ExpenseSource>,
    incomeSources?: Map<string, IncomeSource>
  ): Promise<unknown> {
    let args: unknown = {};
    try {
      args = rawArgs ? JSON.parse(rawArgs) : {};
    } catch {
      return { error: '잘못된 도구 인자입니다.' };
    }

    switch (name) {
      case 'get_product_guide':
        return readProductGuide(args);
      case 'get_ledger_months': {
        if (!z.object({}).strict().safeParse(args).success) return { error: '생성월 조회에는 별도 인자가 필요하지 않습니다.' };
        const { createdMonthKeys } = await this.ledgerMonths.getLedgerMonthKeys(auth, ledgerId, secret);
        // 생성월 목록은 오름차순이다. 빠진 달을 포함하지 않도록 연속 구간만 묶는다.
        const ranges: { start: string; end: string }[] = [];
        let expected = '';
        for (const month of createdMonthKeys) {
          const last = ranges.at(-1);
          if (last && month === expected) last.end = month;
          else ranges.push({ start: month, end: month });
          const next = shiftMonth(Number(month.slice(0, 4)), Number(month.slice(5)), 1);
          expected = toMonthDate(next.year, next.month).slice(0, 7);
        }
        return { firstMonth: createdMonthKeys[0] ?? null, lastMonth: createdMonthKeys.at(-1) ?? null, count: createdMonthKeys.length, ranges };
      }
      case 'get_ledger_settings':
        return this.getLedgerSettings(auth, ledgerId, key, secret);
      case 'get_assets_overview':
        return this.getAssetsOverview(auth, ledgerId, key, secret);
      case 'get_transaction_confirmations': {
        const { items } = await this.fundsService.getConfirmations(auth, ledgerId, secret);
        return {
          count: items.length,
          items: items.slice(0, 50).map(({ kind, date, title, amount, preparationCount, pendingCount }) => ({ kind, date, title: sanitize(title, 60), amount, preparationCount, pendingCount }))
        };
      }
      case 'get_funds_summary': {
        const parsed = monthArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '연·월 인자가 올바르지 않습니다.' };
        return this.getFundsSummary(auth, ledgerId, secret, parsed.data.year, parsed.data.month);
      }
      case 'get_monthly_summary': {
        const parsed = monthArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '연·월 인자가 올바르지 않습니다.' };
        return this.getMonthlySummary(auth, ledgerId, key, secret, parsed.data.year, parsed.data.month);
      }
      case 'get_annual_summary': {
        const parsed = yearArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '연도 인자가 올바르지 않습니다.' };
        return this.getAnnualSummary(auth, ledgerId, key, secret, parsed.data.year);
      }
      case 'get_cards_summary': {
        const parsed = monthArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '연·월 인자가 올바르지 않습니다.' };
        return this.getCardsSummary(auth, ledgerId, key, secret, parsed.data.year, parsed.data.month);
      }
      case 'get_recurring_candidates': {
        const parsed = z
          .object({ kind: z.enum(['expense', 'income']), year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), months: z.number().int().min(2).max(12) })
          .strict()
          .safeParse(args);
        if (!parsed.success) return { error: '거래 종류와 기준 연월, 조회 개월 수를 확인해 주세요.' };
        const { kind, year, month, months } = parsed.data;
        const start = shiftMonth(year, month, 1 - months);
        const range = { start: toMonthDate(start.year, start.month), end: toMonthDate(year, month) };
        const limit = kind === 'expense' ? 1500 : 500;
        const rows =
          kind === 'expense'
            ? (await this.getExpenses(ledgerId, key, { limit }, range)).items.map((r) => ({
                title: r.merchant,
                identity: r.recurringIdentity,
                member: r.userName,
                method: r.paymentMethod,
                date: r.date,
                amount: r.approvedAmount ?? r.amount,
                category: r.categories.join(', ')
              }))
            : (await this.getIncomes(ledgerId, key, { limit }, range)).items.map((r) => ({
                title: r.title,
                identity: r.recurringIdentity,
                items: r.items,
                payer: r.payer,
                member: r.ownerName,
                method: r.assetName,
                date: r.paymentDate,
                amount: r.netAmount,
                category: r.incomeType
              }));
        const candidates = groupRecurringCandidates(rows);
        return { range, kind, truncated: rows.length === limit || candidates.length > 30, candidates: candidates.slice(0, 30) };
      }
      case 'get_expenses': {
        const parsed = expensesArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '지출 조회 인자가 올바르지 않습니다.' };
        return this.getExpenses(ledgerId, key, parsed.data, undefined, expenseSources);
      }
      case 'get_incomes': {
        const parsed = incomesArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '수입 조회 인자가 올바르지 않습니다.' };
        return this.getIncomes(ledgerId, key, parsed.data, undefined, incomeSources);
      }
      case 'get_installments': {
        const parsed = installmentsArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '할부 조회 인자가 올바르지 않습니다.' };
        return this.getInstallments(ledgerId, key, parsed.data);
      }
      case 'get_receivables': {
        const parsed = receivablesArgsSchema.safeParse(args);
        if (!parsed.success) return { error: '정산 조회 인자가 올바르지 않습니다.' };
        return this.getReceivables(ledgerId, key, parsed.data);
      }
      default:
        return { error: '허용되지 않은 도구입니다.' };
    }
  }

  private async getLedgerSettings(auth: AuthenticatedRequest['authenticated'], ledgerId: string, key: Buffer, secret: string) {
    const [settings, plan, { memberNames }, invitationRows] = await Promise.all([
      this.ledgerSettingsQuery.get(auth, ledgerId, secret),
      this.ledgerPlan.getPlan(auth, ledgerId, secret),
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({
          memberId: ledgerInvitations.memberId,
          createdBy: ledgerInvitations.createdBy,
          invitedRole: ledgerInvitations.invitedRole,
          status: ledgerInvitations.status,
          deliveryState: ledgerInvitations.deliveryState,
          expiresAt: ledgerInvitations.expiresAt,
          sentAt: ledgerInvitations.sentAt,
          acceptedAt: ledgerInvitations.acceptedAt,
          processedAt: ledgerInvitations.processedAt,
          createdAt: ledgerInvitations.createdAt
        })
        .from(ledgerInvitations)
        .where(eq(ledgerInvitations.ledgerId, ledgerId))
        .orderBy(desc(ledgerInvitations.createdAt))
        .limit(30)
    ]);

    const categoryNames = new Map(settings.categories.map((c) => [c.id, sanitize(c.name, 40)]));
    const assetNames = new Map(settings.assets.map((a) => [a.id, sanitize(a.name, 60)]));
    const cardNames = new Map(settings.cards.map((c) => [c.id, sanitize(c.name, 60)]));

    return {
      basic: {
        name: sanitize(settings.ledger.name, 60),
        taxEnabled: settings.ledger.taxEnabled,
        currentUserRole: settings.ledger.role,
        myMemberName: memberNames.get(settings.ledger.memberId) ?? null,
        firstMonth: settings.ledger.firstMonth
      },
      plan: {
        plan: plan.plan,
        status: plan.status,
        monthlyPrice: plan.monthlyPrice,
        monthlyCreditQuota: plan.monthlyCreditQuota,
        seatLimit: plan.seatLimit,
        usedSeats: settings.members.length,
        totalCredits: plan.credits.totalAvailable,
        trialEligible: plan.trialEligible,
        trialPassStatus: plan.trialPassStatus,
        trialMonths: plan.trialMonths,
        trialEndsOn: plan.trialEndsOn,
        trialPassExpiresAt: plan.trialPassExpiresAt,
        nextBillingDate: plan.nextBillingDate,
        scheduledChange: plan.scheduledChange ? { targetPlan: plan.scheduledChange.targetPlan, effectiveDate: plan.scheduledChange.effectiveDate } : null
      },
      assets: settings.assets.map((a) => ({ id: a.id, name: sanitize(a.name, 60), kind: a.kind, owner: memberNames.get(a.ownerMemberId), inactive: a.inactive, unit: a.quantityUnit ?? a.currency })),
      cards: settings.cards.map((c) => ({ id: c.id, name: sanitize(c.name, 60), owner: memberNames.get(c.ownerMemberId), status: c.status })),
      members: settings.members.map((m) => ({
        id: m.id,
        name: memberNames.get(m.id) ?? '구성원',
        role: m.role,
        status: m.pending ? 'pending' : 'joined',
        ...(m.invitationExpired ? { invitationExpired: true } : {})
      })),
      outsiders: settings.outsiders.map((o) => ({ id: o.id, name: memberNames.get(o.id) ?? '미참여 구성원' })),
      invitations: invitationRows.map((inv) => {
        const isExpired = inv.status === 'expired' || (inv.status === 'pending' && Boolean(inv.expiresAt && inv.expiresAt.getTime() < Date.now()));
        return {
          targetMemberName: memberNames.get(inv.memberId) ?? '구성원',
          invitedByName: memberNames.get(inv.createdBy) ?? '구성원',
          invitedRole: inv.invitedRole,
          status: inv.status,
          isExpired,
          deliveryState: inv.deliveryState,
          createdAt: inv.createdAt.toISOString().slice(0, 10),
          sentAt: inv.sentAt ? inv.sentAt.toISOString().slice(0, 10) : null,
          expiresAt: inv.expiresAt ? inv.expiresAt.toISOString().slice(0, 10) : null,
          acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString().slice(0, 10) : null,
          processedAt: inv.processedAt ? inv.processedAt.toISOString().slice(0, 10) : null
        };
      }),
      categories: settings.categories.map((c) => ({ id: c.id, name: sanitize(c.name, 40), type: c.type, status: c.status, defaultBudget: c.defaultBudget })),
      recurringRules: settings.recurringRules.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: sanitize(r.title, 60),
        payer: r.payer ? sanitize(r.payer, 50) : null,
        incomeType: r.incomeType,
        items: r.items.map(({ itemType, label, amount }) => ({ itemType, label: sanitize(label, 30), amount })),
        amount: r.amount,
        day: r.day,
        monthOffset: r.monthOffset,
        paymentMethod: r.cardId ? (cardNames.get(r.cardId) ?? '카드') : r.assetId ? (assetNames.get(r.assetId) ?? '계좌') : null,
        fundingAccountName: r.fundingAssetId ? (assetNames.get(r.fundingAssetId) ?? null) : null,
        categoryName: r.categoryId ? (categoryNames.get(r.categoryId) ?? null) : null,
        ownerName: memberNames.get(r.ownerMemberId) ?? null,
        status: r.status
      }))
    };
  }

  private async getAssetsOverview(auth: AuthenticatedRequest['authenticated'], ledgerId: string, key: Buffer, secret: string) {
    const [overview, { memberNames }] = await Promise.all([this.assetsService.getAssetsOverview(auth, ledgerId, secret), this.loadMemberNamesMap(ledgerId, key)]);

    let totalAssetValuation = 0;
    let totalLiabilityValuation = 0;

    const mappedAssets = overview.assets.map((asset) => {
      const val = asset.currentValuation ?? 0;
      if (asset.kind === 'liability') totalLiabilityValuation += Math.abs(val);
      else totalAssetValuation += val;

      return {
        name: sanitize(asset.name, 60),
        institution: asset.institution ? sanitize(asset.institution, 40) : null,
        kind: asset.kind,
        subtype: asset.subtype,
        currency: asset.currency ?? 'KRW',
        ownerName: memberNames.get(asset.ownerMemberId) ?? null,
        currentValuation: asset.currentValuation,
        ...(asset.principal !== null ? { principal: asset.principal } : {}),
        ...(asset.memo ? { memo: sanitize(asset.memo, 100) } : {}),
        ...(asset.counterparty ? { counterparty: sanitize(asset.counterparty, 40) } : {}),
        ...(asset.marketQuote
          ? {
              marketQuote: {
                assetKind: asset.marketQuote.assetKind,
                unitLabel: sanitize(asset.marketQuote.unitLabel, 20),
                quantity: asset.marketQuote.quantity,
                ratePerUnit: asset.marketQuote.ratePerUnit,
                rateSource: asset.marketQuote.rateSource,
                rateUpdatedAt: asset.marketQuote.rateUpdatedAt
              }
            }
          : {}),
        ...(asset.expectedFlows.length
          ? {
              expectedFlows: asset.expectedFlows.map((flow) => ({
                direction: flow.direction,
                kind: flow.kind,
                label: sanitize(flow.label, 60),
                subLabel: sanitize(flow.subLabel, 60),
                amount: flow.amount
              }))
            }
          : {})
      };
    });

    return {
      totals: {
        totalAssetValuation,
        totalLiabilityValuation,
        netWorth: totalAssetValuation - totalLiabilityValuation
      },
      livingBudgetBaseline: overview.livingBudgetBaseline,
      totalUncollected: overview.totalUncollected,
      receivablesByPerson: overview.receivablesByPerson.map((item) => ({
        personName: item.personMemberId ? (memberNames.get(item.personMemberId) ?? item.personName ?? '구성원') : (item.personName ?? '외부인'),
        amount: item.amount,
        count: item.count
      })),
      goldReferenceRate: overview.goldReferenceRate,
      silverReferenceRate: overview.silverReferenceRate,
      assets: mappedAssets
    };
  }

  private async getFundsSummary(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string, year?: number | null, month?: number | null) {
    const target = this.resolveTargetMonth(year, month);
    const funds = await this.fundsService.getFunds(auth, ledgerId, { year: target.year, month: target.month }, secret);

    const accountNames = new Map<string, string>();
    for (const acc of funds.accounts) accountNames.set(acc.id, sanitize(acc.name, 60));
    for (const acc of funds.sourceAccounts) accountNames.set(acc.id, sanitize(acc.name, 60));

    const summary = {
      needsPreparation: { count: 0, totalAmount: 0 },
      pending: { count: 0, totalAmount: 0 },
      paid: { count: 0, totalAmount: 0 }
    };

    for (const item of funds.items) {
      const amount = Number(item.amount) || 0;
      if (item.status === 'needs_preparation') {
        summary.needsPreparation.count += 1;
        summary.needsPreparation.totalAmount += amount;
      } else if (item.status === 'pending') {
        summary.pending.count += 1;
        summary.pending.totalAmount += amount;
      } else {
        summary.paid.count += 1;
        summary.paid.totalAmount += amount;
      }
    }

    const statusRank = { needs_preparation: 0, pending: 1, paid: 2 } as const;
    const sortedItems = [...funds.items].sort((a, b) => statusRank[a.status] - statusRank[b.status] || b.transactionDate.localeCompare(a.transactionDate));

    return {
      period: `${funds.year}년 ${funds.month}월`,
      statusSummary: summary,
      accounts: funds.accounts.map((acc) => ({
        name: sanitize(acc.name, 60),
        isCash: acc.isCash,
        balance: Number(acc.balance) || 0,
        adjustment: Number(acc.adjustment) || 0,
        ...(acc.adjustmentMemo ? { adjustmentMemo: sanitize(acc.adjustmentMemo, 80) } : {})
      })),
      sourceAccounts: funds.sourceAccounts.map((acc) => ({
        name: sanitize(acc.name, 60),
        kind: acc.kind,
        subtype: acc.subtype,
        isCash: acc.isCash,
        balance: Number(acc.balance) || 0
      })),
      adjustments: funds.adjustments.map((adj) => ({
        accountName: accountNames.get(adj.assetId) ?? '계좌',
        sourceAccountName: adj.sourceAssetId ? (accountNames.get(adj.sourceAssetId) ?? null) : null,
        amount: Number(adj.amount) || 0,
        ...(adj.memo ? { memo: sanitize(adj.memo, 80) } : {})
      })),
      totalItemCount: funds.items.length,
      items: sortedItems.slice(0, 50).map((item) => ({
        date: item.transactionDate,
        merchant: sanitize(item.merchant, 60),
        ...(item.installmentLabel ? { installmentLabel: sanitize(item.installmentLabel, 30) } : {}),
        paymentMethod: sanitize(item.paymentMethod, 40),
        paymentAccountName: accountNames.get(item.paymentAssetId) ?? '계좌',
        separateFundingAccount: item.fundingAssetId ? item.fundingAssetId !== item.paymentAssetId : null,
        fundingAccountName: item.fundingAssetId ? (accountNames.get(item.fundingAssetId) ?? null) : null,
        amount: Number(item.amount) || 0,
        status: item.status
      }))
    };
  }

  private async getAnnualSummary(auth: AuthenticatedRequest['authenticated'], ledgerId: string, key: Buffer, secret: string, year?: number | null) {
    const targetYear = year ?? getKstYearMonth().year;
    const [annual, { memberNames }] = await Promise.all([
      this.settlementAnnual.getAnnual(auth, ledgerId, { year: targetYear }, secret),
      this.loadMemberNamesMap(ledgerId, key)
    ]);
    const categoryNames = new Map(annual.categories.map((c) => [c.id, sanitize(c.name, 40)]));

    const incomeByMonth = new Map<number, number>();
    for (const row of annual.monthlyIncomeTotals) {
      const monthNet = Object.values(row.byMemberId).reduce((sum, item) => sum + item.net, 0);
      incomeByMonth.set(row.month, monthNet);
    }

    const monthlySeries = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const budget = annual.budgets.filter((b) => b.month === m).reduce((sum, b) => sum + b.amount, 0);
      const expense = annual.expenses.filter((e) => e.month === m).reduce((sum, e) => sum + e.amount, 0);
      const income = incomeByMonth.get(m) ?? 0;
      return { month: m, budget, expense, netIncome: income };
    }).filter((row) => row.budget > 0 || row.expense > 0 || row.netIncome > 0);

    const byCategory = annual.annualTotals
      .map((item) => ({ name: categoryNames.get(item.categoryId) ?? '기타', budget: item.budget, expense: item.expense }))
      .filter((item) => item.budget > 0 || item.expense > 0)
      .sort((a, b) => b.expense - a.expense);

    return {
      year: annual.year,
      totalExpense: byCategory.reduce((sum, c) => sum + c.expense, 0),
      totalBudget: byCategory.reduce((sum, c) => sum + c.budget, 0),
      totalNetIncome: monthlySeries.reduce((sum, m) => sum + m.netIncome, 0),
      expenseStructure: {
        fixedSpent: annual.expenseStructure.fixedSpent,
        variableSpent: annual.expenseStructure.variableSpent,
        installmentSpent: annual.expenseStructure.installmentSpent,
        byMember: Object.entries(annual.expenseStructure.byMemberId)
          .filter(([, entry]) => entry.fixedSpent !== 0 || entry.variableSpent !== 0 || entry.installmentSpent !== 0)
          .map(([memberId, entry]) => ({
            memberName: memberNames.get(memberId) ?? '구성원',
            fixedSpent: entry.fixedSpent,
            variableSpent: entry.variableSpent,
            installmentSpent: entry.installmentSpent
          }))
      },
      monthlySeries,
      byCategory
    };
  }

  private async getCardsSummary(auth: AuthenticatedRequest['authenticated'], ledgerId: string, key: Buffer, secret: string, year?: number | null, month?: number | null) {
    const target = this.resolveTargetMonth(year, month);
    const [monthly, settings, { memberNames }] = await Promise.all([
      this.settlementMonthly.getMonthly(auth, ledgerId, { year: target.year, month: target.month }, secret),
      this.ledgerSettingsQuery.get(auth, ledgerId, secret),
      this.loadMemberNamesMap(ledgerId, key)
    ]);

    const assetNames = new Map(settings.assets.map((a) => [a.id, sanitize(a.name, 60)]));
    const cardConfigById = new Map(settings.cards.map((c) => [c.id, c]));

    const mapTier = (t: { step: number; threshold: number; benefits: Array<{ name: string; limit: string }> }) => ({
      step: t.step,
      threshold: t.threshold,
      benefits: t.benefits.map((b) => ({ name: sanitize(b.name, 60), limit: sanitize(b.limit, 40) }))
    });

    const cardsSummary = monthly.cards.map((card) => {
      const cfg = cardConfigById.get(card.id);
      return {
        name: sanitize(card.name, 60),
        ownerName: memberNames.get(card.ownerMemberId) ?? null,
        issuer: sanitize(card.issuer, 40),
        cardType: card.cardType,
        ...(cfg?.performanceRules.some((rule) => rule.anchorType === 'annual_fee_month') ? { annualFeeMonth: cfg.annualFeeMonth ?? null } : {}),
        paymentDay: cfg?.paymentDay ?? null,
        paymentAssetName: cfg?.paymentAssetId ? (assetNames.get(cfg.paymentAssetId) ?? null) : null,
        separateFundingAccount: cfg?.fundingAssetId && cfg.paymentAssetId ? cfg.fundingAssetId !== cfg.paymentAssetId : null,
        fundingAssetName: cfg?.fundingAssetId ? (assetNames.get(cfg.fundingAssetId) ?? null) : null,
        installmentRule: cfg?.installmentRule ?? null,
        exclusionText: cfg?.exclusionText ? sanitize(cfg.exclusionText, 1000) : null,
        performanceDescription: cfg?.performanceDescription ? sanitize(cfg.performanceDescription, 500) : null,
        benefitDescription: card.benefitDescription ? sanitize(card.benefitDescription, 200) : null,
        currentPerformance: card.currentPerformance,
        previousPerformance: card.previousPerformance,
        bills: card.bills,
        rules: card.rules.map((r) => ({
          title: sanitize(r.title, 60),
          periodCaption: r.periodCaption ?? null,
          isNoCondition: Boolean(r.isNoCondition),
          applied: r.applied ? { title: sanitize(r.applied.title, 40), basisLabel: sanitize(r.applied.basisLabel, 40), amount: r.applied.amount } : null,
          currentAmount: r.currentAmount,
          tiers: r.tiers.map(mapTier)
        })),
        tiers: card.tiers.map(mapTier)
      };
    });

    const accountPayments = monthly.accountPayments.map((ap) => ({
      accountName: sanitize(ap.accountName, 60),
      totalDue: ap.totalDue,
      previousMonthUnpaid: ap.previousMonthUnpaid,
      entries: ap.entries.map((e) => ({ name: sanitize(e.name, 60), amount: e.amount, date: e.date, kind: e.kind }))
    }));

    return {
      period: `${target.year}년 ${target.month}월`,
      cards: cardsSummary,
      accountPayments
    };
  }

  private async getMonthlySummary(auth: AuthenticatedRequest['authenticated'], ledgerId: string, key: Buffer, secret: string, year?: number | null, month?: number | null) {
    const target = this.resolveTargetMonth(year, month);
    const [monthly, { memberNames }] = await Promise.all([
      this.settlementMonthly.getMonthly(auth, ledgerId, { year: target.year, month: target.month }, secret),
      this.loadMemberNamesMap(ledgerId, key)
    ]);

    let totalExpense = 0;
    let totalBudget = 0;
    let totalCarryOver = 0;
    const byNature = {
      consumption: { budget: 0, carryOver: 0, expense: 0 },
      saving: { budget: 0, carryOver: 0, expense: 0 }
    };
    const expenseByMemberTotals = new Map<string, number>();

    const byCategory = monthly.categories
      .map((cat) => {
        totalExpense += cat.spent;
        totalBudget += cat.budget;
        totalCarryOver += cat.carryOver;
        const bucket = cat.nature === 'saving' ? byNature.saving : byNature.consumption;
        bucket.budget += cat.budget;
        bucket.carryOver += cat.carryOver;
        bucket.expense += cat.spent;

        for (const [memberId, amt] of Object.entries(cat.spentByMemberId)) {
          if (typeof amt === 'number' && Number.isFinite(amt)) {
            expenseByMemberTotals.set(memberId, (expenseByMemberTotals.get(memberId) ?? 0) + amt);
          }
        }

        return {
          name: sanitize(cat.name, 40),
          nature: cat.nature,
          budget: cat.budget,
          carryOver: cat.carryOver,
          availableBudget: cat.budget + cat.carryOver,
          expense: cat.spent,
          remaining: cat.budget + cat.carryOver - cat.spent
        };
      })
      .filter((cat) => cat.budget > 0 || cat.carryOver !== 0 || cat.expense > 0)
      .sort((a, b) => b.expense - a.expense);

    let totalNetIncome = 0;
    const incomeByMember: Array<{ memberName: string; payments: number; deductions: number; netIncome: number }> = [];
    for (const [memberId, entry] of Object.entries(monthly.incomeByMemberId)) {
      totalNetIncome += entry.net;
      if (entry.payments !== 0 || entry.deductions !== 0 || entry.net !== 0) {
        incomeByMember.push({
          memberName: memberNames.get(memberId) ?? '구성원',
          payments: entry.payments,
          deductions: entry.deductions,
          netIncome: entry.net
        });
      }
    }

    const expenseByMember = [...expenseByMemberTotals.entries()]
      .filter(([, amount]) => amount !== 0)
      .map(([memberId, amount]) => ({ memberName: memberNames.get(memberId) ?? '구성원', expense: amount }));

    const dailyExpenses: Array<{ day: number; amount: number }> = [];
    let prevCum = 0;
    for (const pt of monthly.dailyCumulativeCurrent) {
      const delta = pt.amount - prevCum;
      if (delta !== 0) dailyExpenses.push({ day: pt.day, amount: delta });
      prevCum = pt.amount;
    }
    const peakDay = dailyExpenses.reduce<{ day: number; amount: number } | null>((best, cur) => (!best || cur.amount > best.amount ? cur : best), null);

    return {
      period: `${monthly.year}년 ${monthly.month}월`,
      totalBudget,
      totalCarryOver,
      totalAvailableBudget: totalBudget + totalCarryOver,
      totalExpense,
      totalRemainingBudget: totalBudget + totalCarryOver - totalExpense,
      totalNetIncome,
      byNature,
      expenseStructure: {
        fixedSpent: monthly.expenseStructure.fixedSpent,
        variableSpent: monthly.expenseStructure.variableSpent,
        installmentSpent: monthly.expenseStructure.installmentSpent,
        byMember: Object.entries(monthly.expenseStructure.byMemberId)
          .filter(([, entry]) => entry.fixedSpent !== 0 || entry.variableSpent !== 0 || entry.installmentSpent !== 0)
          .map(([memberId, entry]) => ({
            memberName: memberNames.get(memberId) ?? '구성원',
            fixedSpent: entry.fixedSpent,
            variableSpent: entry.variableSpent,
            installmentSpent: entry.installmentSpent
          }))
      },
      byCategory,
      expenseByMember,
      incomeByMember,
      peakDay,
      dailyExpenses
    };
  }

  private async getExpenses(ledgerId: string, key: Buffer, input: z.infer<typeof expensesArgsSchema>, recurringRange?: { start: string; end: string }, expenseSources?: Map<string, ExpenseSource>) {
    const now = getKstYearMonth();
    const targetYear = input.year ?? now.year;
    const hasDateRange = Boolean(input.startDate || input.endDate);
    const isYearly = !hasDateRange && input.month === null;
    const targetMonth = input.month ?? now.month;
    const sortBy = input.sortBy ?? 'date';
    const limit = input.limit ?? 20;
    const categoryFilter = input.categoryName?.trim();
    const memberFilter = searchKey(input.memberName);
    const paymentMethodFilter = searchKey(input.paymentMethod);
    const queryFilter = searchKey(input.query);

    const dateConditions = [];
    if (recurringRange) {
      dateConditions.push(
        gte(expenseOccurrences.budgetMonth, recurringRange.start),
        lte(expenseOccurrences.budgetMonth, recurringRange.end),
        isNull(expenseOccurrences.installmentNo),
        isNull(expenseOccurrences.sourceRuleId)
      );
    } else if (hasDateRange) {
      if (input.startDate) dateConditions.push(gte(expenses.transactionDate, input.startDate));
      if (input.endDate) dateConditions.push(lte(expenses.transactionDate, input.endDate));
    } else if (isYearly) {
      dateConditions.push(gte(expenseOccurrences.budgetMonth, `${targetYear}-01-01`), lte(expenseOccurrences.budgetMonth, `${targetYear}-12-01`));
    } else {
      dateConditions.push(eq(expenseOccurrences.budgetMonth, `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`));
    }

    const scanLimit = hasDateRange || isYearly ? 1500 : 500;

    const [{ memberNames }, rows, categoryRows, cardRows, assetRows] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({ occurrence: expenseOccurrences, expense: expenses })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(and(eq(expenseOccurrences.ledgerId, ledgerId), ...dateConditions, isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
        .orderBy(desc(expenses.transactionDate), desc(expenseOccurrences.createdAt))
        .limit(scanLimit),
      this.db.orm.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.ledgerId, ledgerId)),
      this.db.orm.select({ id: cards.id, displayNameCipher: cards.displayNameCipher }).from(cards).where(eq(cards.ledgerId, ledgerId)),
      this.db.orm
        .select({ id: assets.id, nameCipher: assets.nameCipher })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.isPrivate, false)))
    ]);

    const occIds = rows.map((row) => row.occurrence.id);
    const splitRows = occIds.length
      ? await this.db.orm
          .select({
            id: expenseSplits.id,
            occurrenceId: expenseSplits.occurrenceId,
            categoryId: expenseSplits.categoryId,
            grossCipher: expenseSplits.grossCipher,
            discountCipher: expenseSplits.discountCipher,
            feeCipher: expenseSplits.feeCipher,
            taxFactsCipher: expenseSplits.taxFactsCipher
          })
          .from(expenseSplits)
          .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occIds)))
      : [];

    const categoryMap = new Map(categoryRows.map((c) => [c.id, sanitize(c.name, 40)]));
    const cardMap = new Map(cardRows.map((c) => [c.id, sanitize(this.decryptText(key, ledgerId, 'cards', c.id, 'display_name', c.displayNameCipher) ?? '카드', 40)]));
    const assetMap = new Map(assetRows.map((a) => [a.id, sanitize(this.decryptText(key, ledgerId, 'assets', a.id, 'name', a.nameCipher) ?? '계좌', 40)]));

    type DecryptedSplit = { categoryName: string; amount: number; taxFacts: Record<string, unknown> | null };
    const splitsByOcc = new Map<string, DecryptedSplit[]>();
    const discountByOcc = new Map<string, number>();
    for (const split of splitRows) {
      const catName = categoryMap.get(split.categoryId);
      if (!catName) continue;
      const gross = Number(this.decryptText(key, ledgerId, 'expense_splits', split.id, 'gross', split.grossCipher) ?? 0);
      const discount = Number(this.decryptText(key, ledgerId, 'expense_splits', split.id, 'discount', split.discountCipher) ?? 0);
      const fee = Number(this.decryptText(key, ledgerId, 'expense_splits', split.id, 'fee', split.feeCipher) ?? 0);
      const safeDiscount = Number.isFinite(discount) ? discount : 0;
      const net = (Number.isFinite(gross) ? gross : 0) - safeDiscount + (Number.isFinite(fee) ? fee : 0);
      let taxFacts: Record<string, unknown> | null = null;
      const taxRaw = this.decryptText(key, ledgerId, 'expense_splits', split.id, 'tax_facts', split.taxFactsCipher);
      if (taxRaw) {
        try {
          const parsed = JSON.parse(taxRaw) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) taxFacts = parsed;
        } catch {
          taxFacts = null;
        }
      }
      const list = splitsByOcc.get(split.occurrenceId) ?? [];
      list.push({ categoryName: catName, amount: net, taxFacts });
      splitsByOcc.set(split.occurrenceId, list);
      if (split.discountCipher != null) {
        discountByOcc.set(split.occurrenceId, (discountByOcc.get(split.occurrenceId) ?? 0) + safeDiscount);
      }
    }

    const mapped = rows
      .map(({ occurrence, expense }) => {
        const merchant = sanitize(this.decryptText(key, ledgerId, 'expenses', expense.id, 'merchant', expense.merchantCipher) ?? '', 60);
        const memo = sanitize(this.decryptText(key, ledgerId, 'expenses', expense.id, 'memo', expense.memoCipher) ?? '', 200);
        const description = sanitize(this.decryptText(key, ledgerId, 'expenses', expense.id, 'description', expense.descriptionCipher) ?? '', 80);
        const payable = Number(this.decryptText(key, ledgerId, 'expense_occurrences', occurrence.id, 'payable', occurrence.payableCipher) ?? 0);
        const approvedAmount = Number(this.decryptText(key, ledgerId, 'expenses', expense.id, 'approved_amount', expense.approvedAmountCipher) ?? 0);
        const discountAmount =
          discountByOcc.get(occurrence.id) ?? Number(this.decryptText(key, ledgerId, 'expenses', expense.id, 'discount_amount', expense.discountAmountCipher) ?? 0);
        const feeAmount = Number(this.decryptText(key, ledgerId, 'expense_occurrences', occurrence.id, 'fee', occurrence.feeCipher) ?? 0);
        const occSplits = splitsByOcc.get(occurrence.id) ?? [];
        const categoriesList = [...new Set(occSplits.map((s) => s.categoryName))];
        const method = expense.cardId ? (cardMap.get(expense.cardId) ?? '카드') : expense.assetId ? (assetMap.get(expense.assetId) ?? '계좌') : '기타';
        const ownerName = memberNames.get(expense.ownerMemberId) ?? '구성원';
        const userName = memberNames.get(expense.userMemberId) ?? '구성원';

        const matchedCategoryAmount = categoryFilter ? occSplits.filter((s) => s.categoryName === categoryFilter).reduce((sum, s) => sum + s.amount, 0) : null;
        const effectiveAmount = categoryFilter ? (matchedCategoryAmount ?? 0) : Number.isFinite(payable) ? payable : 0;
        const taxFactsList = occSplits.map((s) => s.taxFacts).filter((t): t is Record<string, unknown> => Boolean(t));

        const occurrencePointsRaw = readOccurrenceCardPoints(occurrence, expense, (cipher, table, rowId, field) => this.decryptText(key, ledgerId, table, rowId, field, cipher));

        return {
          id: occurrence.id,
          ...(recurringRange ? { recurringIdentity: JSON.stringify([expense.userMemberId, expense.cardId, expense.assetId]) } : {}),
          date: expense.transactionDate,
          merchant,
          ...(description ? { description } : {}),
          ...(memo ? { memo } : {}),
          amount: effectiveAmount,
          ...(occurrencePointsRaw !== null ? { cardPoints: Number(occurrencePointsRaw) } : {}),
          ...decodePrepaidDetails(this.decryptText(key, ledgerId, 'expenses', expense.id, 'prepaid_details', expense.prepaidDetailsCipher)),
          ...(Number.isFinite(approvedAmount) && approvedAmount > 0 && approvedAmount !== effectiveAmount ? { approvedAmount } : {}),
          ...(Number.isFinite(discountAmount) && discountAmount > 0 ? { discountAmount } : {}),
          ...(Number.isFinite(feeAmount) && feeAmount > 0 ? { feeAmount } : {}),
          categories: categoriesList,
          ...(occSplits.length > 1 ? { splits: occSplits.map((s) => ({ categoryName: s.categoryName, amount: s.amount })) } : {}),
          ...(taxFactsList.length > 0 ? { taxFacts: taxFactsList } : {}),
          ownerName,
          userName,
          paymentMethod: method,
          status: occurrence.status,
          installmentNo: occurrence.installmentNo
        };
      })
      .filter((item) => (!categoryFilter ? true : item.categories.includes(categoryFilter)))
      .filter((item) => (!memberFilter ? true : searchKey(item.userName).includes(memberFilter) || searchKey(item.ownerName).includes(memberFilter)))
      .filter((item) => (!paymentMethodFilter ? true : searchKey(item.paymentMethod).includes(paymentMethodFilter)))
      .filter((item) => {
        if (!queryFilter) return true;
        return searchKey(item.merchant).includes(queryFilter) || searchKey(item.memo).includes(queryFilter) || searchKey(item.description).includes(queryFilter);
      });

    const totalAmount = mapped.reduce((sum, item) => sum + item.amount, 0);
    if (sortBy === 'amount') mapped.sort((a, b) => b.amount - a.amount);
    const items = mapped.slice(0, limit);

    if (expenseSources) {
      const byId = new Map(rows.map((row) => [row.occurrence.id, row]));
      for (const item of items) {
        const { expense, occurrence } = byId.get(item.id)!;
        const categories = new Set(splitRows.filter((split) => split.occurrenceId === item.id).map((split) => split.categoryId));
        expenseSources.set(item.id, {
          merchant: item.merchant,
          day: Number(item.date.slice(-2)),
          amount: item.approvedAmount ?? item.amount,
          memberId: expense.userMemberId,
          categoryId: categories.size === 1 ? [...categories][0]! : null,
          cardId: expense.cardId,
          assetId: expense.assetId,
          discount: item.discountAmount ?? 0,
          points: item.cardPoints ?? null,
          performance: occurrence.performanceState === 'included' ? true : occurrence.performanceState === 'excluded' ? false : null,
          reviewNote:
            categories.size > 1 ? '원본에 여러 분류가 있어요. 고정 지출에 사용할 분류 하나를 선택해 주세요.' : item.installmentNo ? '할부 거래예요. 매월 반복할 지출 금액을 확인해 주세요.' : undefined
        });
      }
    }
    const period = hasDateRange ? `${input.startDate ?? '처음'} ~ ${input.endDate ?? '현재'}` : isYearly ? `${targetYear}년 전체` : `${targetYear}년 ${targetMonth}월`;

    const truncated = rows.length === scanLimit;
    return { period, sortBy, matchedCount: mapped.length, totalAmount, count: items.length, truncated, items };
  }

  private async getIncomes(ledgerId: string, key: Buffer, input: z.infer<typeof incomesArgsSchema>, recurringRange?: { start: string; end: string }, incomeSources?: Map<string, IncomeSource>) {
    const now = getKstYearMonth();
    const targetYear = input.year ?? now.year;
    const isYearly = input.month === null;
    const targetMonth = input.month ?? now.month;
    const sortBy = input.sortBy ?? 'date';
    const limit = input.limit ?? 20;
    const memberFilter = searchKey(input.memberName);
    const queryFilter = searchKey(input.query);
    const incomeTypeFilter = input.incomeType?.trim().toLowerCase();
    const statusFilter = input.status ?? 'all';

    const monthCondition = recurringRange
      ? and(gte(incomes.budgetMonth, recurringRange.start), lte(incomes.budgetMonth, recurringRange.end), isNull(incomes.sourceRuleId))
      : isYearly
        ? and(gte(incomes.budgetMonth, `${targetYear}-01-01`), lte(incomes.budgetMonth, `${targetYear}-12-01`))
        : eq(incomes.budgetMonth, `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`);

    const statusCondition = statusFilter === 'all' ? undefined : eq(incomes.status, statusFilter);
    const scanLimit = isYearly ? 500 : 300;

    const [{ memberNames }, incomeRows, assetRows] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select()
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), monthCondition, statusCondition, isNull(incomes.deletedAt)))
        .orderBy(desc(incomes.paymentDate), desc(incomes.createdAt))
        .limit(scanLimit),
      this.db.orm
        .select({ id: assets.id, nameCipher: assets.nameCipher })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.isPrivate, false)))
    ]);

    const assetMap = new Map(assetRows.map((a) => [a.id, sanitize(this.decryptText(key, ledgerId, 'assets', a.id, 'name', a.nameCipher) ?? '계좌', 40)]));

    const incomeIds = incomeRows.map((r) => r.id);
    const [itemRows, detailRows] = incomeIds.length
      ? await Promise.all([
          this.db.orm
            .select()
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
            .orderBy(asc(incomeItems.sortOrder)),
          this.db.orm
            .select()
            .from(incomeDetails)
            .where(and(eq(incomeDetails.ledgerId, ledgerId), inArray(incomeDetails.incomeId, incomeIds)))
        ])
      : [[], []];

    const itemsByIncome = new Map<string, Array<{ itemType: string; label: string; amount: number; taxClass: string | null }>>();
    const sourceLines = new Map<string, AiIncomeLineDto[]>();
    const totalsByIncome = new Map<string, { gross: number; deduction: number }>();
    for (const item of itemRows) {
      const amt = Number(this.decryptText(key, ledgerId, 'income_items', item.id, 'amount', item.amountCipher) ?? 0);
      const safeAmt = Number.isFinite(amt) ? amt : 0;
      const label = sanitize(this.decryptText(key, ledgerId, 'income_items', item.id, 'label', item.labelCipher) ?? '', 40);
      const taxClass = this.decryptText(key, ledgerId, 'income_items', item.id, 'tax_class', item.taxClassCipher);
      const list = itemsByIncome.get(item.incomeId) ?? [];
      list.push({ itemType: item.itemType, label, amount: safeAmt, taxClass: taxClass ?? null });
      itemsByIncome.set(item.incomeId, list);
      if (incomeSources && item.amountCipher) {
        const lines = sourceLines.get(item.incomeId) ?? [];
        lines.push({
          itemType: item.itemType === 'payment' ? 'payment' : 'deduction',
          label,
          amount: safeAmt,
          taxClass: taxClass === 'taxable' || taxClass === 'non_taxable' ? taxClass : null,
          templateCode: item.templateCode
        });
        sourceLines.set(item.incomeId, lines);
      }

      const acc = totalsByIncome.get(item.incomeId) ?? { gross: 0, deduction: 0 };
      if (item.itemType === 'payment') acc.gross += safeAmt;
      else acc.deduction += safeAmt;
      totalsByIncome.set(item.incomeId, acc);
    }

    const detailsByIncome = new Map<string, Record<string, unknown>>();
    for (const detail of detailRows) {
      const merged: Record<string, unknown> = {};
      const empType = this.decryptText(key, ledgerId, 'income_details', detail.id, 'employment_type', detail.employmentTypeCipher);
      if (empType) merged.employment = empType;
      if (detail.relatedAssetId) merged.relatedAssetName = assetMap.get(detail.relatedAssetId) ?? null;
      const factsRaw = this.decryptText(key, ledgerId, 'income_details', detail.id, 'attributed_facts', detail.attributedFactsCipher);
      if (factsRaw) {
        try {
          const parsed = JSON.parse(factsRaw) as Record<string, unknown>;
          for (const [k, v] of Object.entries(parsed)) {
            if (v !== null && v !== undefined && v !== '') merged[k] = v;
          }
        } catch {
          // ignore malformed JSON
        }
      }
      if (Object.keys(merged).length > 0) detailsByIncome.set(detail.incomeId, merged);
    }

    const mapped = incomeRows
      .map((row) => {
        const title = sanitize(this.decryptText(key, ledgerId, 'incomes', row.id, 'title', row.titleCipher) ?? '', 60);
        const payer = sanitize(this.decryptText(key, ledgerId, 'incomes', row.id, 'payer', row.payerCipher) ?? '', 40);
        const sums = totalsByIncome.get(row.id) ?? { gross: 0, deduction: 0 };
        const ownerName = memberNames.get(row.ownerMemberId) ?? '구성원';
        const lineItems = itemsByIncome.get(row.id) ?? [];
        const details = detailsByIncome.get(row.id);
        return {
          id: row.id,
          ...(recurringRange ? { recurringIdentity: JSON.stringify([row.ownerMemberId, row.assetId]) } : {}),
          budgetMonth: row.budgetMonth.slice(0, 7),
          paymentDate: row.paymentDate,
          attributionMonth: row.attributionMonth.slice(0, 7),
          status: row.status,
          incomeType: row.incomeType,
          ownerName,
          assetName: assetMap.get(row.assetId) ?? '계좌',
          title,
          payer: payer || null,
          grossAmount: sums.gross,
          deductionAmount: sums.deduction,
          netAmount: sums.gross - sums.deduction,
          items: lineItems,
          ...(details ? { details } : {})
        };
      })
      .filter((item) => (!memberFilter ? true : searchKey(item.ownerName).includes(memberFilter)))
      .filter((item) => (!incomeTypeFilter ? true : item.incomeType.toLowerCase().includes(incomeTypeFilter)))
      .filter((item) => {
        if (!queryFilter) return true;
        return matchesIncome(item.title, item.payer, queryFilter);
      });

    const totalNetAmount = mapped.reduce((sum, item) => sum + item.netAmount, 0);
    if (sortBy === 'amount') mapped.sort((a, b) => b.netAmount - a.netAmount);
    const items = mapped.slice(0, limit);

    if (incomeSources) {
      const byId = new Map(incomeRows.map((row) => [row.id, row]));
      for (const item of items) {
        const row = byId.get(item.id)!;
        const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
        const details = { ...item.details };
        delete details.relatedAssetName;
        const detail = detailRows.find((d) => d.incomeId === row.id);
        if (detail?.relatedAssetId) details.relatedAssetId = detail.relatedAssetId;
        incomeSources.set(row.id, {
          title: item.title,
          payer: item.payer,
          ownerMemberId: row.ownerMemberId,
          assetId: row.assetId,
          incomeType: row.incomeType as IncomeSource['incomeType'],
          day: row.paymentDate ? Number(row.paymentDate.slice(-2)) : null,
          monthOffset: row.paymentDate ? monthIndex(row.budgetMonth) - monthIndex(row.paymentDate) : 0,
          items: sourceLines.get(row.id) ?? [],
          details
        });
      }
    }
    return {
      period: isYearly ? `${targetYear}년 전체` : `${targetYear}년 ${targetMonth}월`,
      sortBy,
      truncated: mapped.length > limit || incomeRows.length === scanLimit,
      matchedCount: mapped.length,
      totalNetAmount,
      count: items.length,
      items
    };
  }

  private async getInstallments(ledgerId: string, key: Buffer, input: z.infer<typeof installmentsArgsSchema>) {
    const status = input.status ?? 'active';
    const cardFilter = input.cardName?.trim().toLowerCase();
    const queryFilter = searchKey(input.query);

    const statusFilter = status === 'active' ? eq(installments.status, 'active') : status === 'completed' ? inArray(installments.status, ['completed', 'early_paid']) : undefined;

    const [{ memberNames }, instRows, cardRows] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({ inst: installments, expense: expenses })
        .from(installments)
        .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
        .where(and(eq(installments.ledgerId, ledgerId), statusFilter, isNull(expenses.deletedAt)))
        .orderBy(desc(installments.updatedAt))
        .limit(50),
      this.db.orm.select({ id: cards.id, displayNameCipher: cards.displayNameCipher }).from(cards).where(eq(cards.ledgerId, ledgerId))
    ]);

    const cardMap = new Map(cardRows.map((c) => [c.id, sanitize(this.decryptText(key, ledgerId, 'cards', c.id, 'display_name', c.displayNameCipher) ?? '카드', 40)]));

    const expenseIds = instRows.map((r) => r.expense.id);
    const occRows = expenseIds.length
      ? await this.db.orm
          .select()
          .from(expenseOccurrences)
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.expenseId, expenseIds), isNull(expenseOccurrences.deletedAt)))
      : [];

    type InstStats = {
      remainingCount: number;
      totalPrincipal: number;
      remainingPrincipal: number;
      totalFee: number;
      remainingFee: number;
      nextPaymentMonth: string | null;
      nextPaymentAmount: number | null;
      expectedEndMonth: string | null;
      lastPayable: number | null;
    };
    const statsByExpense = new Map<string, InstStats>();
    for (const occ of occRows) {
      const principal = Number(this.decryptText(key, ledgerId, 'expense_occurrences', occ.id, 'principal', occ.principalCipher) ?? 0);
      const fee = Number(this.decryptText(key, ledgerId, 'expense_occurrences', occ.id, 'fee', occ.feeCipher) ?? 0);
      const payable = Number(this.decryptText(key, ledgerId, 'expense_occurrences', occ.id, 'payable', occ.payableCipher) ?? 0);
      const safePrincipal = Number.isFinite(principal) ? principal : 0;
      const safeFee = Number.isFinite(fee) ? fee : 0;
      const safePayable = Number.isFinite(payable) ? payable : 0;
      const monthStr = occ.budgetMonth.slice(0, 7);

      const prev = statsByExpense.get(occ.expenseId) ?? {
        remainingCount: 0,
        totalPrincipal: 0,
        remainingPrincipal: 0,
        totalFee: 0,
        remainingFee: 0,
        nextPaymentMonth: null,
        nextPaymentAmount: null,
        expectedEndMonth: null,
        lastPayable: null
      };

      prev.totalPrincipal += safePrincipal;
      prev.totalFee += safeFee;
      prev.lastPayable = safePayable;
      if (!prev.expectedEndMonth || monthStr > prev.expectedEndMonth) prev.expectedEndMonth = monthStr;

      if (occ.status !== 'paid') {
        prev.remainingCount += 1;
        prev.remainingPrincipal += safePrincipal;
        prev.remainingFee += safeFee;
        if (!prev.nextPaymentMonth || monthStr < prev.nextPaymentMonth) {
          prev.nextPaymentMonth = monthStr;
          prev.nextPaymentAmount = safePayable;
        }
      }
      statsByExpense.set(occ.expenseId, prev);
    }

    const items = instRows
      .map(({ inst, expense }) => {
        const merchant = sanitize(this.decryptText(key, ledgerId, 'expenses', expense.id, 'merchant', expense.merchantCipher) ?? '', 60);
        const cardName = expense.cardId ? (cardMap.get(expense.cardId) ?? '카드') : null;
        const ownerName = memberNames.get(expense.ownerMemberId) ?? '구성원';
        const st = statsByExpense.get(expense.id);
        return {
          id: inst.id,
          merchant,
          cardName,
          ownerName,
          transactionDate: expense.transactionDate,
          kind: inst.kind,
          status: inst.status,
          totalCount: inst.totalCount,
          remainingCount: st?.remainingCount ?? 0,
          totalPrincipal: st?.totalPrincipal ?? 0,
          remainingPrincipal: st?.remainingPrincipal ?? 0,
          totalFee: st?.totalFee ?? 0,
          remainingFee: st?.remainingFee ?? 0,
          monthlyPayment: st?.nextPaymentAmount ?? st?.lastPayable ?? 0,
          nextPaymentMonth: st?.nextPaymentMonth ?? null,
          expectedEndMonth: st?.expectedEndMonth ?? null,
          completedAt: inst.completedAt ? inst.completedAt.toISOString().slice(0, 10) : null
        };
      })
      .filter((item) => (!cardFilter ? true : (item.cardName ?? '').toLowerCase().includes(cardFilter)))
      .filter((item) => (!queryFilter ? true : searchKey(item.merchant).includes(queryFilter)));

    return {
      filter: status,
      count: items.length,
      totalRemainingPrincipal: items.reduce((sum, i) => sum + i.remainingPrincipal, 0),
      totalRemainingFee: items.reduce((sum, i) => sum + i.remainingFee, 0),
      items
    };
  }

  private async getReceivables(ledgerId: string, key: Buffer, input: z.infer<typeof receivablesArgsSchema>) {
    const status = input.status ?? 'pending';
    const yearFilter = input.year ?? null;
    const queryFilter = searchKey(input.query);

    const yearCondition = yearFilter ? and(gte(expenses.transactionDate, `${yearFilter}-01-01`), lte(expenses.transactionDate, `${yearFilter}-12-31`)) : undefined;
    const stateCondition = status === 'all' ? undefined : eq(receivables.state, 'active');

    const [{ memberNames }, recRows, assetRows] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({ rec: receivables, expense: expenses })
        .from(receivables)
        .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, receivables.ledgerId), eq(expenseOccurrences.id, receivables.occurrenceId)))
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(and(eq(receivables.ledgerId, ledgerId), stateCondition, yearCondition, isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
        .orderBy(desc(expenses.transactionDate))
        .limit(queryFilter || yearFilter ? 300 : 80),
      this.db.orm
        .select({ id: assets.id, nameCipher: assets.nameCipher })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.isPrivate, false)))
    ]);

    const assetMap = new Map(assetRows.map((a) => [a.id, sanitize(this.decryptText(key, ledgerId, 'assets', a.id, 'name', a.nameCipher) ?? '계좌', 40)]));

    const recIds = recRows.map((r) => r.rec.id);
    const receiptRows = recIds.length
      ? await this.db.orm
          .select()
          .from(receivableReceipts)
          .where(and(eq(receivableReceipts.ledgerId, ledgerId), inArray(receivableReceipts.receivableId, recIds)))
      : [];

    const receivedById = new Map<string, number>();
    const receiptsById = new Map<string, Array<{ date: string; amount: number; entryKind: string; toAssetName: string }>>();
    for (const receipt of receiptRows) {
      const amt = Number(this.decryptText(key, ledgerId, 'receivable_receipts', receipt.id, 'amount', receipt.amountCipher) ?? 0);
      const safeAmt = Number.isFinite(amt) ? amt : 0;
      receivedById.set(receipt.receivableId, (receivedById.get(receipt.receivableId) ?? 0) + safeAmt);
      const list = receiptsById.get(receipt.receivableId) ?? [];
      list.push({
        date: receipt.createdAt.toISOString().slice(0, 10),
        amount: safeAmt,
        entryKind: receipt.entryKind,
        toAssetName: assetMap.get(receipt.toAssetId) ?? '계좌'
      });
      receiptsById.set(receipt.receivableId, list);
    }

    const matched = recRows
      .map(({ rec, expense }) => {
        const merchant = sanitize(this.decryptText(key, ledgerId, 'expenses', expense.id, 'merchant', expense.merchantCipher) ?? '', 60);
        const personName = rec.counterpartyMemberId
          ? (memberNames.get(rec.counterpartyMemberId) ?? '구성원')
          : sanitize(this.decryptText(key, ledgerId, 'receivables', rec.id, 'counterparty_name', rec.counterpartyNameCipher) ?? '외부인', 40);
        const targetAmount = Number(this.decryptText(key, ledgerId, 'receivables', rec.id, 'target', rec.targetCipher) ?? 0);
        const receivedAmount = receivedById.get(rec.id) ?? 0;
        const remaining = Math.max(0, (Number.isFinite(targetAmount) ? targetAmount : 0) - receivedAmount);
        const receipts = receiptsById.get(rec.id) ?? [];
        return {
          id: rec.id,
          date: expense.transactionDate,
          merchant,
          personName,
          state: rec.state,
          targetAmount: Number.isFinite(targetAmount) ? targetAmount : 0,
          receivedAmount,
          remainingAmount: remaining,
          ...(receipts.length > 0 ? { receipts } : {})
        };
      })
      .filter((item) => (status === 'pending' ? item.remainingAmount > 0 : status === 'settled' ? item.remainingAmount === 0 : true))
      .filter((item) => (!queryFilter ? true : searchKey(item.personName).includes(queryFilter) || searchKey(item.merchant).includes(queryFilter)));

    const items = matched.slice(0, 30);

    return {
      filter: status,
      year: yearFilter,
      matchedCount: matched.length,
      totalTarget: matched.reduce((sum, i) => sum + i.targetAmount, 0),
      totalReceived: matched.reduce((sum, i) => sum + i.receivedAmount, 0),
      totalRemaining: matched.reduce((sum, i) => sum + i.remainingAmount, 0),
      count: items.length,
      items
    };
  }

  async resolveDrafts(
    ledgerId: string,
    key: Buffer,
    myMemberId: string,
    rawDrafts: AiModelDraftItem[],
    fromFile = false,
    cardContext: Awaited<ReturnType<AiToolsService['loadBaseContext']>>['cards'] = [],
    expenseSources: ReadonlyMap<string, ExpenseSource> = new Map(),
    incomeSources: ReadonlyMap<string, IncomeSource> = new Map()
  ): Promise<AiDraftItemDto[]> {
    const todayIso = getKstDateParts(new Date()).iso;
    const [{ memberRows, memberNames, memberTaxProfiles, taxRecordingEnabled = false }, categoryRows, cardRows, assetRows] = await Promise.all([
      this.loadMemberNamesMap(ledgerId, key),
      this.db.orm
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active'))),
      this.db.orm
        .select({
          id: cards.id,
          ownerMemberId: cards.ownerMemberId,
          displayNameCipher: cards.displayNameCipher,
          cardType: cards.cardType,
          issuerCipher: cards.issuerCipher,
          lastFourCipher: cards.lastFourCipher,
          productName: cardProducts.productName
        })
        .from(cards)
        .leftJoin(cardConditions, eq(cards.conditionId, cardConditions.id))
        .leftJoin(cardProducts, eq(cardConditions.productId, cardProducts.id))
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.status, 'active'))),
      this.db.orm
        .select({ id: assets.id, ownerMemberId: assets.ownerMemberId, nameCipher: assets.nameCipher, kind: assets.kind })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.status, 'active'), eq(assets.isPrivate, false)))
    ]);

    const activeMembers = memberRows.filter((m) => m.status === 'joined' || m.status === 'pending' || m.status === 'unjoined').map((m) => ({ id: m.id, name: memberNames.get(m.id) ?? '구성원' }));
    const activeCategories = categoryRows.map((c) => ({ id: c.id, name: sanitize(c.name, 40) }));
    const activeCards = cardRows
      .map((c) => {
        const name = this.decryptText(key, ledgerId, 'cards', c.id, 'display_name', c.displayNameCipher);
        return name
          ? {
              id: c.id,
              ownerMemberId: c.ownerMemberId,
              name: sanitize(name, 60),
              cardType: c.cardType,
              productName: c.productName,
              issuer: this.decryptText(key, ledgerId, 'cards', c.id, 'issuer', c.issuerCipher),
              lastFour: this.decryptText(key, ledgerId, 'cards', c.id, 'last_four', c.lastFourCipher)
            }
          : null;
      })
      .filter((item) => item !== null);
    const activeAssets = assetRows
      .map((a) => {
        const name = this.decryptText(key, ledgerId, 'assets', a.id, 'name', a.nameCipher);
        return name ? { id: a.id, ownerMemberId: a.ownerMemberId, name: sanitize(name, 60), kind: a.kind } : null;
      })
      .filter((item) => item !== null);

    const matchByName = <T extends { name: string }>(list: T[], query: string | null): T | null => {
      const normalized = query?.trim().toLowerCase();
      if (!normalized) return null;
      const exact = list.filter((item) => item.name.toLowerCase() === normalized);
      const matches = exact.length ? exact : list.filter((item) => item.name.toLowerCase().includes(normalized) || normalized.includes(item.name.toLowerCase()));
      return matches.length === 1 ? (matches[0] ?? null) : null;
    };

    const shiftIsoDate = (iso: string, days: number): string => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
      return dt.toISOString().slice(0, 10);
    };
    const dateDiffDays = (a: string, b: string): number => {
      const [ay, am, ad] = a.split('-').map(Number);
      const [by, bm, bd] = b.split('-').map(Number);
      return Math.round((Date.UTC(ay!, am! - 1, ad!) - Date.UTC(by!, bm! - 1, bd!)) / 86_400_000);
    };
    const normalizeLabel = (value: string) => value.toLowerCase().replace(/[\s\-_()[\].,/]+/g, '');

    const resolvedDates = rawDrafts.map((raw) => (raw.date && isoDatePattern.test(raw.date) ? raw.date : todayIso));
    const expenseDates = resolvedDates.filter((_, idx) => rawDrafts[idx]?.kind === 'expense' && !rawDrafts[idx]?.recurring);
    const incomeDates = resolvedDates.filter((_, idx) => rawDrafts[idx]?.kind === 'income' && !rawDrafts[idx]?.recurring);

    const categoryById = new Map(activeCategories.map((c) => [c.id, c.name]));
    const cardById = new Map(activeCards.map((c) => [c.id, c.name]));
    const assetById = new Map(activeAssets.map((a) => [a.id, a.name]));

    const existingExpenses: ExistingExpenseCandidate[] = [];
    if (expenseDates.length > 0) {
      const minDate = shiftIsoDate([...expenseDates].sort()[0]!, -2);
      const maxDate = shiftIsoDate([...expenseDates].sort().at(-1)!, 2);
      const existingRows = await this.db.orm
        .select({
          occurrenceId: expenseOccurrences.id,
          payableCipher: expenseOccurrences.payableCipher,
          budgetMonth: expenseOccurrences.budgetMonth,
          installmentNo: expenseOccurrences.installmentNo,
          occurrenceCardPointsCipher: expenseOccurrences.cardPointsCipher,
          discountAmountCipher: expenses.discountAmountCipher,
          prepaidDetailsCipher: expenses.prepaidDetailsCipher,
          cardPointsCipher: expenses.cardPointsCipher,
          expenseId: expenses.id,
          transactionDate: expenses.transactionDate,
          merchantCipher: expenses.merchantCipher,
          approvedAmountCipher: expenses.approvedAmountCipher,
          cardId: expenses.cardId,
          assetId: expenses.assetId
        })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(
          and(
            eq(expenseOccurrences.ledgerId, ledgerId),
            gte(expenses.transactionDate, minDate),
            lte(expenses.transactionDate, maxDate),
            isNull(expenseOccurrences.deletedAt),
            isNull(expenses.deletedAt)
          )
        )
        .limit(10001);
      if (existingRows.length > 10000) throw new BadRequestException('기존 거래가 10,000건을 넘어요. 기간을 좁혀 다시 시도해 주세요.');

      const occIds = existingRows.map((r) => r.occurrenceId);
      const splitRows = occIds.length
        ? await this.db.orm
            .select({ id: expenseSplits.id, occurrenceId: expenseSplits.occurrenceId, categoryId: expenseSplits.categoryId, discountCipher: expenseSplits.discountCipher })
            .from(expenseSplits)
            .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occIds)))
        : [];
      const firstCategoryByOcc = new Map<string, string>();
      const splitDiscountByOcc = new Map<string, number>();
      for (const sp of splitRows) {
        if (!firstCategoryByOcc.has(sp.occurrenceId)) {
          const catName = categoryById.get(sp.categoryId);
          if (catName) firstCategoryByOcc.set(sp.occurrenceId, catName);
        }
        if (sp.discountCipher != null) {
          const splitDiscount = Number(this.decryptText(key, ledgerId, 'expense_splits', sp.id, 'discount', sp.discountCipher) ?? 0);
          splitDiscountByOcc.set(sp.occurrenceId, (splitDiscountByOcc.get(sp.occurrenceId) ?? 0) + (Number.isFinite(splitDiscount) ? splitDiscount : 0));
        }
      }

      for (const row of existingRows) {
        const merchant = sanitize(this.decryptText(key, ledgerId, 'expenses', row.expenseId, 'merchant', row.merchantCipher) ?? '', 60);
        const approvedRaw = Number(this.decryptText(key, ledgerId, 'expenses', row.expenseId, 'approved_amount', row.approvedAmountCipher) ?? 0);
        const payableRaw = Number(this.decryptText(key, ledgerId, 'expense_occurrences', row.occurrenceId, 'payable', row.payableCipher) ?? 0);
        const approvedAmount = Number.isFinite(approvedRaw) ? approvedRaw : 0;
        const payableAmount = Number.isFinite(payableRaw) ? payableRaw : 0;
        const displayAmount = approvedAmount > 0 ? approvedAmount : payableAmount;
        const paymentMethodName = row.cardId ? (cardById.get(row.cardId) ?? '카드') : row.assetId ? (assetById.get(row.assetId) ?? '계좌') : null;
        existingExpenses.push({
          id: row.occurrenceId,
          date: row.transactionDate,
          title: merchant,
          amount: displayAmount,
          approvedAmount,
          payableAmount,
          paymentMethodName,
          categoryName: firstCategoryByOcc.get(row.occurrenceId) ?? null,
          cardId: row.cardId,
          assetId: row.assetId,
          budgetMonth: row.budgetMonth.slice(0, 7),
          installmentNo: row.installmentNo,
          ...decodePrepaidDetails(this.decryptText(key, ledgerId, 'expenses', row.expenseId, 'prepaid_details', row.prepaidDetailsCipher)),
          cardPoints: (() => {
            const raw = readOccurrenceCardPoints(
              { id: row.occurrenceId, installmentNo: row.installmentNo, cardPointsCipher: row.occurrenceCardPointsCipher },
              { id: row.expenseId, cardPointsCipher: row.cardPointsCipher },
              (cipher, table, rowId, field) => this.decryptText(key, ledgerId, table, rowId, field, cipher)
            );
            return raw != null ? Number(raw) : null;
          })(),
          cardDiscount:
            splitDiscountByOcc.get(row.occurrenceId) ?? Number(this.decryptText(key, ledgerId, 'expenses', row.expenseId, 'discount_amount', row.discountAmountCipher) ?? 0)
        });
      }
    }

    const ownerFilter = (raw: AiModelDraftItem) => {
      const owner = matchByName(activeMembers, raw.paymentOwnerName ?? null);
      return (m: { ownerMemberId: string }) => !raw.paymentOwnerName || m.ownerMemberId === owner?.id;
    };
    const expenseInputs = rawDrafts.flatMap((raw, idx) => {
      if (raw.kind !== 'expense' || raw.recurring) return [];
      const allowed = ownerFilter(raw);
      const { card, recommendations } = matchDraftCard(activeCards.filter(allowed), raw);
      const asset = card || recommendations.length || raw.cardIssuer || raw.cardLastFour ? null : matchByName(activeAssets.filter(allowed), raw.paymentMethodName);
      const uniqueCard = Boolean(card);
      return [{ raw, card, asset, recommendations, cardId: card?.id ?? null, assetId: asset?.id ?? null, date: resolvedDates[idx]!, uniqueCard }];
    });
    const expenseMatches = matchExpenseDuplicates(expenseInputs, existingExpenses, fromFile);
    let expenseIndex = 0;

    type ExistingIncomeCandidate = AiDuplicateCandidateDto & { assetId: string; grossAmount: number; normalizedTitle: string };
    const existingIncomes: ExistingIncomeCandidate[] = [];
    if (incomeDates.length > 0) {
      const minDate = shiftIsoDate([...incomeDates].sort()[0]!, -2);
      const maxDate = shiftIsoDate([...incomeDates].sort().at(-1)!, 2);
      const incomeRows = await this.db.orm
        .select()
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), gte(incomes.paymentDate, minDate), lte(incomes.paymentDate, maxDate), isNull(incomes.deletedAt)))
        .limit(10001);
      if (incomeRows.length > 10000) throw new BadRequestException('기존 수입이 10,000건을 넘어요. 기간을 좁혀 다시 시도해 주세요.');
      const incomeIds = incomeRows.map((r) => r.id);
      const itemRows = incomeIds.length
        ? await this.db.orm
            .select()
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
        : [];
      const sumsById = new Map<string, { gross: number; ded: number }>();
      for (const it of itemRows) {
        const amt = Number(this.decryptText(key, ledgerId, 'income_items', it.id, 'amount', it.amountCipher) ?? 0);
        if (!Number.isFinite(amt)) continue;
        const acc = sumsById.get(it.incomeId) ?? { gross: 0, ded: 0 };
        if (it.itemType === 'payment') acc.gross += amt;
        else acc.ded += amt;
        sumsById.set(it.incomeId, acc);
      }
      for (const row of incomeRows) {
        if (!row.paymentDate) continue;
        const title = sanitize(this.decryptText(key, ledgerId, 'incomes', row.id, 'title', row.titleCipher) ?? '', 60);
        const sums = sumsById.get(row.id) ?? { gross: 0, ded: 0 };
        existingIncomes.push({
          id: row.id,
          date: row.paymentDate,
          budgetMonth: row.budgetMonth.slice(0, 7),
          title,
          amount: Math.max(0, sums.gross - sums.ded),
          grossAmount: sums.gross,
          paymentMethodName: assetById.get(row.assetId) ?? null,
          categoryName: row.incomeType,
          assetId: row.assetId,
          normalizedTitle: normalizeLabel(title)
        });
      }
    }

    const resolveExpenseTaxInfo = (
      rawTaxInfo: AiModelDraftItem['taxInfo'],
      ownerId: string | null,
      isCard: boolean,
      totalAmount: number | null
    ): AiExpenseTaxInfoDto | undefined => {
      if (!taxRecordingEnabled || !rawTaxInfo || !ownerId) return undefined;
      const profile = memberTaxProfiles?.get(ownerId);
      if (!profile) return undefined;
      const wantsFreelancer = profile.isFreelancer && rawTaxInfo.taxScope === 'freelancer';
      if (wantsFreelancer) {
        const allowedProof =
          rawTaxInfo.proofType === '신용·체크카드' || rawTaxInfo.proofType === '현금영수증(지출증빙)' || rawTaxInfo.proofType === '간이영수증·기타' ? rawTaxInfo.proofType : undefined;
        return {
          taxScope: 'freelancer',
          isBusinessExpense: true,
          ...(allowedProof ? { proofType: allowedProof } : {})
        };
      }
      const wantsBusiness = profile.isBusiness && (rawTaxInfo.taxScope === 'business' || rawTaxInfo.isBusinessExpense === true);
      if (wantsBusiness) {
        const activeBusinesses = profile.businesses.filter((b) => b.active);
        const matchedBusiness = rawTaxInfo.businessName ? matchByName(activeBusinesses, rawTaxInfo.businessName) : activeBusinesses.length === 1 ? activeBusinesses[0] : null;
        const vat =
          typeof rawTaxInfo.inputVatAmount === 'number' && rawTaxInfo.inputVatAmount > 0 && (totalAmount == null || rawTaxInfo.inputVatAmount <= totalAmount)
            ? rawTaxInfo.inputVatAmount
            : null;
        return {
          taxScope: 'business',
          isBusinessExpense: true,
          ...(matchedBusiness ? { businessId: matchedBusiness.id } : {}),
          ...(rawTaxInfo.proofType ? { proofType: rawTaxInfo.proofType } : {}),
          ...(vat !== null ? { inputVatAmount: vat } : {})
        };
      }
      if (!profile.isWorker) return undefined;
      const yearEndTaxType = rawTaxInfo.yearEndTaxType ?? null;
      const cashReceiptType = !isCard ? (rawTaxInfo.cashReceiptType ?? null) : null;
      if (!yearEndTaxType && !cashReceiptType) return undefined;
      return {
        taxScope: 'worker',
        ...(yearEndTaxType ? { yearEndTaxType } : {}),
        ...(cashReceiptType ? { cashReceiptType } : {})
      };
    };

    const existingIncomeById = new Map(existingIncomes.map((inc) => [inc.id, inc]));

    return rawDrafts.map((raw, idx) => {
      const missingFields: string[] = [];
      const date = resolvedDates[idx]!;
      const source = raw.kind === 'expense' && raw.recurring && raw.sourceExpenseId ? expenseSources.get(raw.sourceExpenseId) : undefined;
      const incomeSource = raw.kind === 'income' && raw.recurring && raw.sourceIncomeId ? incomeSources.get(raw.sourceIncomeId) : undefined;
      const title = sanitize(incomeSource?.title ?? source?.merchant ?? raw.title, 80);
      const normalizedTitle = normalizeLabel(title);
      const incomeItems = incomeSource?.items ?? (raw.kind === 'income' && raw.incomeItems?.length ? raw.incomeItems : undefined);
      const net = incomeItems?.reduce((sum, line) => sum + (line.itemType === 'payment' ? line.amount : -line.amount), 0);
      const amount = source?.amount ?? net ?? raw.amount;
      const allowZeroAmount = Boolean(raw.recurring && raw.kind === 'expense');
      const inconsistentIncome = !incomeSource && net !== undefined && (net <= 0 || (raw.amount != null && net !== raw.amount));
      if (amount == null || (allowZeroAmount ? amount < 0 : amount <= 0)) missingFields.push('amount');

      const matchedMember = incomeSource
        ? activeMembers.find((m) => m.id === incomeSource.ownerMemberId)
        : source
          ? activeMembers.find((m) => m.id === source.memberId)
          : raw.memberName
            ? matchByName(activeMembers, raw.memberName)
            : (activeMembers.find((m) => m.id === myMemberId) ?? null);
      // 이름을 지정했지만 한 사람으로 좁혀지지 않으면 본인 거래로 바꾸지 않는다.
      if (!matchedMember) missingFields.push('member');
      const memberId = matchedMember?.id ?? null;
      const memberName = matchedMember?.name ?? null;

      // 고정 규칙은 일반 거래와 대조하지 않는다. 검토 화면에서 최신 고정 규칙과 비교한다.
      if (raw.recurring) {
        const isExpense = raw.kind === 'expense';
        const original = incomeSource ?? source;
        const recurring = {
          ...raw.recurring,
          day: raw.recurring.day ?? original?.day ?? null,
          monthOffset: incomeSource ? (incomeSource.monthOffset === 1 ? 1 : 0) : raw.recurring.monthOffset
        };
        const match = isExpense && !source ? matchDraftCard(activeCards.filter(ownerFilter(raw)), raw) : null;
        const card = source ? activeCards.find((c) => c.id === source.cardId) : match?.card;
        const performance = card
          ? matchDraftCard(cardContext, source ? { ...raw, paymentMethodName: card.name, cardLastFour: card.lastFour, cardIssuer: card.issuer } : raw).card?.hasPerformanceCondition
          : undefined;
        const asset = original
          ? activeAssets.find((a) => a.id === original.assetId)
          : card || match?.recommendations.length || (isExpense && (raw.cardIssuer || raw.cardLastFour))
            ? null
            : matchByName(isExpense ? activeAssets.filter(ownerFilter(raw)) : activeAssets, raw.paymentMethodName);
        const category = source ? activeCategories.find((c) => c.id === source.categoryId) : isExpense ? matchByName(activeCategories, raw.categoryName) : null;
        if (!recurring.day) missingFields.push('day');
        if (!isExpense && !(incomeSource?.incomeType ?? raw.incomeType)) missingFields.push('incomeType');
        if (!asset && !card) missingFields.push(isExpense ? 'paymentMethod' : 'asset');
        if (isExpense && !category) missingFields.push('category');
        if (!isExpense && !(incomeSource ? incomeSource.payer : raw.payer)) missingFields.push('payer');
        const reviewNote =
          incomeSource && ![0, 1].includes(incomeSource.monthOffset)
            ? '원본의 예산 반영월이 입금 당월·익월에 해당하지 않아요. 반영 방식을 선택해 주세요.'
            : !isExpense && !incomeSource && raw.reviewNote
              ? raw.reviewNote
              : source
                ? source.reviewNote
                : inconsistentIncome
                  ? '지급·공제 합계와 실수령액을 확인해 주세요.'
                  : isExpense && (raw.installmentMonths || raw.prepaidAmount || raw.splits?.length || raw.reviewNote)
                    ? '할부·선불금·분할은 고정 지출에 그대로 적용할 수 없어 금액과 분류를 확인해 주세요.'
                    : undefined;
        return {
          id: randomUUID(),
          kind: raw.kind,
          recurring,
          incomeItems,
          incomeDetails: incomeSource?.details,
          reviewNote,
          date: '',
          title,
          amount,
          categoryId: category?.id ?? null,
          categoryName: category?.name ?? null,
          cardId: card?.id ?? null,
          assetId: asset?.id ?? null,
          paymentMethodName: card?.name ?? asset?.name ?? (original ? null : raw.paymentMethodName),
          memberId: matchedMember?.id ?? null,
          memberName: matchedMember?.name ?? null,
          cardDiscount: card ? (source ? source.discount : raw.cardDiscount) : null,
          cardPoints: card ? (source ? source.points : raw.cardPoints) : null,
          includeInCardPerformance: performance === false ? false : card ? (source ? source.performance : raw.includeInCardPerformance) : null,
          hasPerformanceCondition: performance,
          ...(isExpense
            ? (() => {
                const resolvedTaxInfo = resolveExpenseTaxInfo(raw.taxInfo, card?.ownerMemberId ?? asset?.ownerMemberId ?? matchedMember?.id ?? null, Boolean(card), amount);
                return resolvedTaxInfo ? { taxInfo: resolvedTaxInfo } : {};
              })()
            : {}),
          memo: null,
          status: isExpense ? 'needs_preparation' : 'pending',
          incomeType: isExpense ? null : (incomeSource?.incomeType ?? raw.incomeType),
          payer: incomeSource ? incomeSource.payer : source ? title.slice(0, 50) : raw.payer || (isExpense ? title.slice(0, 50) : null),
          installmentMonths: null,
          missingFields
        };
      }

      if (raw.kind === 'expense') {
        const { splits, reviewNote: splitNote } = resolveExpenseSplits(raw, activeCategories);
        const prepaidReceiptType = taxRecordingEnabled && raw.prepaidAmount ? (raw.prepaidReceiptType ?? null) : null;
        const prepaidReceiptAmount = taxRecordingEnabled && raw.prepaidAmount && prepaidReceiptType && prepaidReceiptType !== '미발급' ? (raw.prepaidReceiptAmount ?? null) : null;
        const receiptValid = !taxRecordingEnabled || validPrepaidReceipt({
          prepaidAmount: String(raw.prepaidAmount ?? 0),
          prepaidReceiptType,
          prepaidReceiptAmount: String(prepaidReceiptAmount ?? 0)
        });
        const reviewNote = raw.reviewNote ?? splitNote ?? (receiptValid ? undefined : '선불금 현금영수증 발급 유형과 발급 금액을 확인해 주세요.');
        const matchedCategory = splits ? null : matchByName(activeCategories, raw.categoryName);
        if (splits ? splits.some((split) => !split.categoryId) : !matchedCategory) missingFields.push('category');
        if (splitNote || !receiptValid) missingFields.push('statement');

        const { card: matchedCard, asset: matchedAsset, recommendations, uniqueCard } = expenseInputs[expenseIndex]!;
        const { autoExcluded, duplicateCandidates } = expenseMatches[expenseIndex++]!;
        if (!matchedCard && !matchedAsset) missingFields.push('paymentMethod');

        const condition = uniqueCard
          ? matchDraftCard(
              cardContext.filter((c) => !raw.paymentOwnerName || c.ownerName === memberNames.get(matchedCard!.ownerMemberId)),
              raw
            ).card
          : null;
        const reviewPerformance = matchedCard && condition?.hasPerformanceCondition !== false;
        const hasConditionInfo = Boolean(condition?.exclusionText || condition?.performanceDescription);
        const includeInCardPerformance = typeof raw.includeInCardPerformance === 'boolean' && (hasConditionInfo || raw.performanceReason?.trim()) ? raw.includeInCardPerformance : null;
        if (reviewPerformance && includeInCardPerformance === null) missingFields.push('performance');
        const discountPerformanceRule =
          matchedCard && (raw.cardDiscount ?? 0) > 0 ? (includeInCardPerformance === false ? 'excluded' : includeInCardPerformance === true ? (raw.discountPerformanceRule ?? null) : null) : null;
        const defaultStatus = matchedCard?.cardType === 'credit' ? 'needs_preparation' : 'paid';
        const status = raw.status === 'needs_preparation' || raw.status === 'pending' || raw.status === 'paid' ? raw.status : defaultStatus;

        if (duplicateCandidates.length > 0) missingFields.push('duplicate');

        return {
          id: randomUUID(),
          kind: 'expense',
          sourceRowId: raw.sourceRowId ?? randomUUID(),
          paymentOwnerName: memberNames.get((matchedCard ?? matchedAsset)?.ownerMemberId ?? '') ?? raw.paymentOwnerName,
          installmentRound: raw.installmentRound,
          installmentPrincipal: raw.installmentPrincipal,
          installmentFee: raw.installmentFee,
          installmentKind: raw.installmentKind,
          recoveries: raw.recoveries?.map((rec) => ({
            ...rec,
            counterpartyMemberId: matchByName(activeMembers, rec.memberName)?.id ?? null,
            depositAccountId: matchByName(activeAssets, rec.depositAccountName ?? null)?.id ?? null
          })),
          userExcluded: raw.userExcluded === true,
          autoExcluded: autoExcluded && !reviewNote,
          ...(raw.approvalTime ? { approvalTime: raw.approvalTime } : {}),
          reviewNote,
          splits,
          cardDiscount: raw.cardDiscount ?? null,
          ...(matchedCard ? { hasPerformanceCondition: condition?.hasPerformanceCondition ?? true } : {}),
          ...(reviewPerformance
            ? {
                includeInCardPerformance,
                ...(discountPerformanceRule ? { discountPerformanceRule } : {}),
                performanceReason: hasConditionInfo
                  ? sanitize(raw.performanceReason ?? '', 120)
                  : raw.performanceReason?.trim()
                    ? sanitize(raw.performanceReason, 120)
                    : '카드 실적 제외 조건을 확인할 수 없어요.'
              }
            : {}),
          prepaidAmount: raw.prepaidAmount ?? null,
          prepaidReceiptType,
          prepaidReceiptAmount,
          ...(() => {
            const resolvedTaxInfo = resolveExpenseTaxInfo(raw.taxInfo, matchedCard?.ownerMemberId ?? matchedAsset?.ownerMemberId ?? memberId, Boolean(matchedCard), amount);
            return resolvedTaxInfo ? { taxInfo: resolvedTaxInfo } : {};
          })(),
          cardPoints: raw.cardPoints ?? null,
          date,
          title,
          amount,
          categoryId: matchedCategory?.id ?? null,
          categoryName: matchedCategory?.name ?? (!splits && raw.categoryName ? sanitize(raw.categoryName, 40) : null),
          cardId: matchedCard?.id ?? null,
          ...(recommendations.length ? { recommendedCardIds: recommendations.map((card) => card.id) } : {}),
          assetId: matchedAsset?.id ?? null,
          paymentMethodName: matchedCard
            ? [matchedCard.name, matchedCard.lastFour && '(' + matchedCard.lastFour + ')'].filter(Boolean).join(' ')
            : (matchedAsset?.name ?? ([raw.paymentMethodName || raw.cardIssuer, raw.cardLastFour && '(' + raw.cardLastFour + ')'].filter(Boolean).join(' ') || null)),
          memberId,
          memberName: memberName ?? raw.memberName,
          memo: raw.memo ? sanitize(fromFile ? compactReceiptMemo(raw.memo) : raw.memo, 200) : null,
          status,
          incomeType: null,
          payer: null,
          installmentMonths: raw.installmentMonths ?? null,
          missingFields,
          ...(duplicateCandidates.length > 0 ? { duplicateCandidates } : {})
        };
      }

      const depositAssets = activeAssets.filter((a) => a.kind !== 'liability');
      const matchedAsset = matchByName(depositAssets, raw.paymentMethodName);
      if (!matchedAsset) missingFields.push('asset');
      if (fromFile && !raw.incomeType) missingFields.push('incomeType');
      if (!raw.payer?.trim()) missingFields.push('payer');
      const status = date > todayIso || raw.status === 'pending' ? 'pending' : 'received';

      const serverIncomeMatches = amount
        ? existingIncomes.filter((inc) => {
            if (inc.amount !== amount && inc.grossAmount !== amount) return false;
            const diff = Math.abs(dateDiffDays(inc.date, date));
            if (diff > 2) return false;
            const titleSimilar =
              Boolean(normalizedTitle && inc.normalizedTitle) &&
              (inc.normalizedTitle === normalizedTitle || inc.normalizedTitle.includes(normalizedTitle) || normalizedTitle.includes(inc.normalizedTitle));
            const sameAsset = Boolean(matchedAsset && inc.assetId === matchedAsset.id);
            return titleSimilar || (diff <= 1 && sameAsset);
          })
        : [];
      const aiIncomeMatches = (raw.suspectedDuplicateIds ?? []).map((id) => existingIncomeById.get(id)).filter((inc): inc is ExistingIncomeCandidate => Boolean(inc));
      const mergedIncomes = new Map<string, ExistingIncomeCandidate>();
      for (const inc of [...serverIncomeMatches, ...aiIncomeMatches]) mergedIncomes.set(inc.id, inc);

      const duplicateCandidates: AiDuplicateCandidateDto[] = [...mergedIncomes.values()].slice(0, 3).map(({ id, budgetMonth, date: d, title: t, amount: a, paymentMethodName, categoryName }) => ({
        id,
        budgetMonth,
        date: d,
        title: t,
        amount: a,
        paymentMethodName,
        categoryName
      }));
      if (duplicateCandidates.length > 0) missingFields.push('duplicate');

      return {
        id: randomUUID(),
        kind: 'income',
        incomeItems,
        reviewNote: raw.reviewNote ?? (inconsistentIncome ? '지급·공제 합계와 실수령액을 확인해 주세요.' : undefined),
        date,
        title,
        amount,
        categoryId: null,
        categoryName: null,
        cardId: null,
        assetId: matchedAsset?.id ?? null,
        paymentMethodName: matchedAsset?.name ?? (raw.paymentMethodName ? sanitize(raw.paymentMethodName, 60) : null),
        memberId,
        memberName,
        memo: null,
        status,
        incomeType: raw.incomeType ?? 'other_income',
        payer: raw.payer ? sanitize(raw.payer, 50) : null,
        installmentMonths: null,
        missingFields,
        ...(duplicateCandidates.length > 0 ? { duplicateCandidates } : {})
      };
    });
  }
}
