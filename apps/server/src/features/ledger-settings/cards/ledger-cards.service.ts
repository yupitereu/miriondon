import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CARD_RULE_PERIODS } from '@repo/domain';
import { and, desc, eq, exists, inArray, isNull, ne, or, sql } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { assets, cardConditionAssignments, cardConditions, cardConditionTiers, cardPerformanceRules, cardProducts, cards, ledgerMembers, operations } from '../../../infra/database/schema';
import { RedisService } from '../../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

import { CardDiscoveryService } from './card-discovery.service';
import { writeCardSearchLog } from './card-search-log';
import { cardSourceIdentity } from './card-web-search.service';
import type { CardProductDto, NewCardInput, NewManualCardProductInput } from './ledger-cards.dto';

const MAX_MANUAL_CARD_FILE_BYTES = 4 * 1024 * 1024;
const MAX_MANUAL_CARD_TOTAL_BYTES = 4 * 1024 * 1024;
const MANUAL_CARD_ANALYZE_MINUTE_LIMIT = 5;
const MANUAL_CARD_ANALYZE_DAY_LIMIT = 30;
const MANUAL_CARD_CREATE_MINUTE_LIMIT = 5;
const MANUAL_CARD_CREATE_DAY_LIMIT = 20;

const matchesManualCardMagicBytes = (mimetype: string, buffer: Buffer): boolean => {
  if (mimetype === 'application/pdf') return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  if (mimetype === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimetype === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === 'image/webp') return buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  return false;
};

const institutionNames = [
  'KB국민카드',
  '국민카드',
  'KB국민',
  '신한카드',
  '삼성카드',
  '현대카드',
  '롯데카드',
  '하나카드',
  '우리카드',
  'NH농협카드',
  '농협카드',
  'BC카드',
  '비씨카드',
  'IBK기업은행',
  '광주카드',
  '전북카드',
  '부산카드',
  '대구카드',
  '경남카드',
  '제주카드',
  '수협카드',
  '기업은행',
  '카카오뱅크',
  '토스뱅크',
  '케이뱅크',
  '미래에셋증권',
  '삼성증권',
  '한국투자증권',
  'NH투자증권',
  '신한투자증권',
  'KB증권',
  '키움증권',
  '하나증권',
  '대신증권',
  '유안타증권',
  '한화투자증권',
  '교보증권',
  '유진투자증권',
  '메리츠증권',
  'KB',
  '국민',
  '신한',
  '현대',
  '삼성',
  '롯데',
  '하나',
  '우리',
  '농협',
  'NH',
  'BC',
  '비씨',
  '기업',
  '미래에셋',
  '토스',
  '카카오',
  '광주',
  '전북',
  '부산',
  '대구',
  '경남',
  '제주',
  '수협',
  '카드사',
  '증권사'
];
const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·ㆍ.()-]/g, '');
const institutionOnly = (query: string, additional: string[]) => {
  const normalized = normalize(query);
  return (
    /^[가-힣a-z0-9]+(?:증권|은행)$/.test(normalized) ||
    [...institutionNames, ...additional].some((name) => {
      const candidate = normalize(name);
      return Boolean(candidate) && (normalized === candidate || (candidate.length > 2 && normalized === candidate.replace(/(카드|증권|은행)$/, '')));
    })
  );
};

const MANUAL_PERIOD_META: Record<
  NewManualCardProductInput['performanceRules'][number]['period'],
  { periodType: string; periodUnit: string; periodLength: number; anchorType: string; periodOffset: number; aggregationType: string }
> = {
  [CARD_RULE_PERIODS.NONE]: { periodType: 'none', periodUnit: 'none', periodLength: 0, anchorType: 'none', periodOffset: 0, aggregationType: 'none' },
  [CARD_RULE_PERIODS.PREV_MONTH]: { periodType: 'fixed', periodUnit: 'month', periodLength: 1, anchorType: 'calendar_month', periodOffset: -1, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.CURRENT_MONTH]: { periodType: 'fixed', periodUnit: 'month', periodLength: 1, anchorType: 'calendar_month', periodOffset: 0, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.ROLLING_3M_AVG]: { periodType: 'rolling', periodUnit: 'month', periodLength: 3, anchorType: 'calendar_month', periodOffset: 0, aggregationType: 'average' },
  [CARD_RULE_PERIODS.PREV_3M_AVG]: { periodType: 'rolling', periodUnit: 'month', periodLength: 3, anchorType: 'calendar_month', periodOffset: -1, aggregationType: 'average' },
  [CARD_RULE_PERIODS.CALENDAR_QUARTER]: { periodType: 'fixed', periodUnit: 'quarter', periodLength: 1, anchorType: 'calendar_quarter', periodOffset: 0, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.PREV_QUARTER]: { periodType: 'fixed', periodUnit: 'quarter', periodLength: 1, anchorType: 'calendar_quarter', periodOffset: -1, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.CALENDAR_YEAR]: { periodType: 'fixed', periodUnit: 'year', periodLength: 1, anchorType: 'calendar_year', periodOffset: 0, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.ISSUED_YEAR]: { periodType: 'fixed', periodUnit: 'year', periodLength: 1, anchorType: 'card_issued_month', periodOffset: 0, aggregationType: 'sum' },
  [CARD_RULE_PERIODS.ANCHOR_YEAR]: { periodType: 'fixed', periodUnit: 'year', periodLength: 1, anchorType: 'anchor_month', periodOffset: 0, aggregationType: 'sum' }
};

@Injectable()
export class LedgerCardsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly redis: RedisService,
    private readonly access: LedgerAccessService,
    private readonly discovery: CardDiscoveryService
  ) {}

  private async findProducts(query: string, ledgerId?: string, offset = 0, limit = 20): Promise<CardProductDto[]> {
    const patterns = query
      .split(/\s+/)
      .map(normalize)
      .filter(Boolean)
      .map((term) => `%${term.replace(/[\\%_]/g, '\\$&')}%`);
    const productRows = await this.db.orm
      .select()
      .from(cardProducts)
      .where(
        and(
          ledgerId ? or(isNull(cardProducts.submittedLedgerId), eq(cardProducts.submittedLedgerId, ledgerId)) : isNull(cardProducts.submittedLedgerId),
          exists(this.db.orm.select({ id: cardConditions.id }).from(cardConditions).where(eq(cardConditions.productId, cardProducts.id))),
          ...patterns.map(
            (pattern) =>
              sql`regexp_replace(lower(${cardProducts.productName} || ' ' || ${cardProducts.issuer} || ' ' || coalesce(${cardProducts.partner}, '') || ' ' || coalesce(${cardProducts.edition}, '')), '[[:space:]·ㆍ.()\\-]', '', 'g') LIKE ${pattern} ESCAPE '\\'`
          )
        )
      )
      .orderBy(cardProducts.productName)
      .limit(limit)
      .offset(offset);
    if (!productRows.length) return [];
    const conditions = await this.db.orm
      .select()
      .from(cardConditions)
      .where(
        inArray(
          cardConditions.productId,
          productRows.map((p) => p.id)
        )
      )
      .orderBy(desc(cardConditions.version));
    const feeRules = await this.db.orm
      .select({ conditionId: cardPerformanceRules.conditionId })
      .from(cardPerformanceRules)
      .where(
        and(
          inArray(
            cardPerformanceRules.conditionId,
            conditions.map((condition) => condition.id)
          ),
          eq(cardPerformanceRules.anchorType, 'annual_fee_month')
        )
      );
    const feeConditions = new Set(feeRules.map((rule) => rule.conditionId));
    return productRows.flatMap((p) => {
      const condition = conditions.find((item) => item.productId === p.id);
      return condition
        ? [
            {
              id: p.id,
              name: p.productName,
              issuer: p.issuer,
              partner: p.partner,
              edition: p.edition,
              cardType: p.cardType === 'debit' ? 'debit' : 'credit',
              requiresAnnualFeeMonth: feeConditions.has(condition.id),
              sourceUrl: condition.sourceUrl
            }
          ]
        : [];
    });
  }

  private async isInstitutionOnly(query: string) {
    const rows = await this.db.orm.select({ issuer: cardProducts.issuer, partner: cardProducts.partner }).from(cardProducts).where(isNull(cardProducts.submittedLedgerId)).limit(1000);
    return institutionOnly(
      query,
      rows.flatMap((row) => [row.issuer, ...(row.partner && /(?:카드|증권|은행|캐피탈|저축은행|생명|화재|보험)$/.test(normalize(row.partner)) ? [row.partner] : [])])
    );
  }

  async search(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: string, secret: string, offset = 0) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const pageSize = 20;
      const rows = await this.findProducts(query, ledgerId, offset, pageSize + 1);
      const hasMore = rows.length > pageSize;
      const products = rows.slice(0, pageSize);
      const institutionOnly = await this.isInstitutionOnly(query);
      if (offset > 0) return { products, hasMore, institutionOnly };
      const searchLogId = randomUUID();
      await writeCardSearchLog(searchLogId, 'catalog_search', 'completed', { query, products, hasMore, institutionOnly });
      try {
        await this.redis.setJson(`card-search:context:${searchLogId}`, { userId: auth.user.id, ledgerId, query }, 86400);
        return { products, hasMore, institutionOnly, searchLogId };
      } catch {
        return { products, hasMore, institutionOnly };
      }
    } finally {
      key.fill(0);
    }
  }

  async discover(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: string, secret: string, previousLogId?: string) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (await this.isInstitutionOnly(query)) throw new BadRequestException('카드사·증권사·은행 이름만으로는 AI 탐색을 할 수 없어요. 카드 상품명을 함께 입력해 주세요.');
      const normalized = normalize(query);
      if (normalized.length < 2 || !/[가-힣a-z0-9]/.test(normalized)) throw new BadRequestException('카드 상품명을 입력해 주세요.');
      const existingProducts = await this.findProducts(query, ledgerId, 0, 50);
      const searchLogId = previousLogId ?? randomUUID();
      if (previousLogId) {
        let previous: { userId: string; ledgerId: string; query: string } | null;
        try {
          previous = await this.redis.getJson(`card-search:context:${previousLogId}`);
        } catch {
          throw new ServiceUnavailableException('카드 검색 기록을 잠시 확인할 수 없어요.');
        }
        if (!previous || previous.userId !== auth.user.id || previous.ledgerId !== ledgerId || previous.query !== query) {
          throw new BadRequestException('카드 검색 기록을 확인할 수 없어요.');
        }
      } else {
        try {
          await this.redis.setJson(`card-search:context:${searchLogId}`, { userId: auth.user.id, ledgerId, query }, 86400);
        } catch {
          throw new ServiceUnavailableException('카드 검색 기록을 잠시 준비할 수 없어요.');
        }
      }
      const logStep = async (stage: string, status: 'completed' | 'failed', result: unknown) => {
        await writeCardSearchLog(searchLogId, stage, status, result);
      };
      await logStep('database_before_discovery', 'completed', { query, products: existingProducts });
      const userHash = createHash('sha256').update(auth.user.id).digest('hex');
      const queryHash = createHash('sha256').update(normalized).digest('hex');
      const token = randomUUID();
      let reservation: 'ok' | 'busy' | 'limit';
      try {
        reservation = await this.redis.reserveCardSearch(userHash, queryHash, token);
      } catch {
        await logStep('reservation', 'failed', { reason: 'unavailable' });
        throw new ServiceUnavailableException('카드 상품 탐색을 잠시 사용할 수 없어요.');
      }
      if (reservation !== 'ok') {
        await logStep('reservation', 'failed', { reason: reservation });
        if (reservation === 'busy') throw new ConflictException('같은 카드 상품을 찾고 있어요. 잠시 후 다시 검색해 주세요.');
        throw new ServiceUnavailableException('카드 상품 탐색 횟수를 초과했어요. 잠시 후 다시 시도해 주세요.');
      }
      try {
        await logStep('reservation', 'completed', { result: reservation });
        const candidates = await this.discovery.find(
          query,
          existingProducts.map(({ name, issuer, cardType, edition, sourceUrl }) => ({ name, issuer, cardType, edition, sourceUrl })),
          async (trace, status) => {
            await logStep('source_collection', status, { trace, selectedCount: trace.pages.filter((page) => page.selectedForAi).length });
          },
          logStep
        );
        const ids: string[] = [];
        for (const candidate of candidates) {
          const hasPerformanceCondition = Boolean(candidate.performanceDescription?.trim()) || candidate.monthlyRules.length > 0 || candidate.quarterRules.length > 0;
          const hasBenefitDescription = Boolean(candidate.benefitDescription?.trim());
          if (!hasPerformanceCondition || !hasBenefitDescription) {
            await logStep('product_storage', 'completed', {
              name: candidate.name,
              issuer: candidate.issuer,
              sourceUrl: candidate.sourceUrl,
              productId: null,
              outcome: !hasPerformanceCondition ? 'skipped_missing_performance' : 'skipped_missing_benefit'
            });
            continue;
          }
          const id = await this.db.orm.transaction(async (tx) => {
            const identity = [candidate.issuer, candidate.name, candidate.cardType, candidate.edition ?? ''].map(normalize).join('|');
            const canonicalSource = cardSourceIdentity(candidate.sourceUrl);
            const sourceIdentity = `card-source:${canonicalSource}:${candidate.cardType}`;
            await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${sourceIdentity}, 0))`);
            await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`);
            if (canonicalSource.startsWith('hyundai-product:') || canonicalSource.startsWith('kb-product:')) {
              const issuerSources = await tx
                .select({ sourceUrl: cardConditions.sourceUrl })
                .from(cardProducts)
                .innerJoin(cardConditions, eq(cardConditions.productId, cardProducts.id))
                .where(eq(cardProducts.cardType, candidate.cardType));
              if (issuerSources.some(({ sourceUrl }) => sourceUrl && cardSourceIdentity(sourceUrl) === canonicalSource)) return null;
            }
            const [sameSource] = await tx
              .select({ id: cardProducts.id })
              .from(cardProducts)
              .innerJoin(cardConditions, eq(cardConditions.productId, cardProducts.id))
              .where(
                and(
                  eq(cardConditions.sourceUrl, candidate.sourceUrl),
                  eq(cardProducts.cardType, candidate.cardType),
                  eq(cardProducts.issuer, candidate.issuer),
                  sql`regexp_replace(lower(${cardProducts.productName}), '[[:space:]·ㆍ.()\\-]', '', 'g') = ${normalize(candidate.name)}`,
                  candidate.edition ? eq(cardProducts.edition, candidate.edition) : sql`${cardProducts.edition} is null`
                )
              )
              .limit(1);
            if (sameSource) return null;
            const [matchingProduct] = await tx
              .select()
              .from(cardProducts)
              .where(
                and(
                  eq(cardProducts.issuer, candidate.issuer),
                  sql`regexp_replace(lower(${cardProducts.productName}), '[[:space:]·ㆍ.()\\-]', '', 'g') = ${normalize(candidate.name)}`,
                  eq(cardProducts.cardType, candidate.cardType),
                  candidate.edition ? eq(cardProducts.edition, candidate.edition) : sql`${cardProducts.edition} is null`
                )
              )
              .limit(1);
            const existing = matchingProduct;
            const now = new Date();
            const productId = existing?.id ?? randomUUID();
            if (existing) {
              const [existingCondition] = await tx.select({ id: cardConditions.id }).from(cardConditions).where(eq(cardConditions.productId, productId)).limit(1);
              if (existingCondition) return null;
            } else
              await tx.insert(cardProducts).values({
                id: productId,
                issuer: candidate.issuer,
                productName: candidate.name.normalize('NFKC'),
                partner: candidate.partner,
                edition: candidate.edition,
                cardType: candidate.cardType,
                createdAt: now,
                updatedAt: now
              });
            const hasMonthlyRules = (candidate.monthlyRules?.length ?? 0) > 0;
            const hasQuarterRules = (candidate.quarterRules?.length ?? 0) > 0;
            const isNoCondition = !hasMonthlyRules && !hasQuarterRules && Boolean(candidate.performanceDescription && /(?:실적|이용\s*금액)\s*조건\s*없음/.test(candidate.performanceDescription));
            const performancePeriod = isNoCondition ? 'none' : hasMonthlyRules && hasQuarterRules ? 'mixed' : hasMonthlyRules ? 'month' : hasQuarterRules ? 'quarter' : 'unknown';
            const conditionId = randomUUID();
            await tx.insert(cardConditions).values({
              id: conditionId,
              productId,
              version: 1,
              performancePeriod,
              installmentRule: candidate.installmentRule,
              sourceUrl: candidate.sourceUrl,
              reviewStatus: 'pending',
              createdAt: now,
              exclusionText: candidate.exclusionText,
              performanceDescription: candidate.performanceDescription,
              benefitDescription: candidate.benefitDescription
            });
            let sortOrder = 0;
            const mergeTierBenefitText = (items: Array<{ groupName?: string | null; benefitText?: string | null }>) => {
              const lines = Array.from(
                new Set(
                  items
                    .map((item) => {
                      const group = item.groupName?.trim();
                      const benefit = item.benefitText?.trim();
                      if (group && benefit) return `${group}: ${benefit}`;
                      return benefit || group || '';
                    })
                    .filter(Boolean)
                )
              );
              return lines.length ? lines.join('\n') : null;
            };

            const monthlyByOffset = new Map<0 | -1, Map<number, typeof candidate.monthlyRules>>();
            for (const rule of candidate.monthlyRules ?? []) {
              const offset = rule.offset === 0 ? 0 : -1;
              const byThreshold = monthlyByOffset.get(offset) ?? new Map<number, typeof candidate.monthlyRules>();
              byThreshold.set(rule.threshold, [...(byThreshold.get(rule.threshold) ?? []), rule]);
              monthlyByOffset.set(offset, byThreshold);
            }
            for (const [offset, byThreshold] of Array.from(monthlyByOffset.entries())) {
              const ruleId = randomUUID();
              const tiers = Array.from(byThreshold.entries()).sort(([a], [b]) => a - b);
              await tx.insert(cardPerformanceRules).values({
                id: ruleId,
                conditionId,
                sortOrder: sortOrder++,
                name: offset === 0 ? '당월 실적' : '월간 실적',
                periodType: 'fixed',
                periodUnit: 'month',
                periodLength: 1,
                anchorType: 'calendar_month',
                periodOffset: offset,
                aggregationType: 'sum'
              });
              await tx.insert(cardConditionTiers).values(
                tiers.map(([threshold, items], index) => ({
                  id: randomUUID(),
                  conditionId,
                  performanceRuleId: ruleId,
                  rank: index + 1,
                  threshold: BigInt(threshold),
                  benefitText: mergeTierBenefitText(items)
                }))
              );
            }

            const quarterByOffset = new Map<0 | -1, Map<number, typeof candidate.quarterRules>>();
            for (const rule of candidate.quarterRules ?? []) {
              const byThreshold = quarterByOffset.get(rule.offset) ?? new Map<number, typeof candidate.quarterRules>();
              byThreshold.set(rule.threshold, [...(byThreshold.get(rule.threshold) ?? []), rule]);
              quarterByOffset.set(rule.offset, byThreshold);
            }
            for (const [offset, byThreshold] of Array.from(quarterByOffset.entries())) {
              const ruleId = randomUUID();
              const tiers = Array.from(byThreshold.entries()).sort(([a], [b]) => a - b);
              await tx.insert(cardPerformanceRules).values({
                id: ruleId,
                conditionId,
                sortOrder: sortOrder++,
                name: '분기 실적',
                periodType: 'fixed',
                periodUnit: 'quarter',
                periodLength: 1,
                anchorType: 'calendar_quarter',
                periodOffset: offset,
                aggregationType: 'sum'
              });
              await tx.insert(cardConditionTiers).values(
                tiers.map(([threshold, items], tierIndex) => ({
                  id: randomUUID(),
                  conditionId,
                  performanceRuleId: ruleId,
                  rank: tierIndex + 1,
                  threshold: BigInt(threshold),
                  benefitText: mergeTierBenefitText(items)
                }))
              );
            }
            return productId;
          });
          await logStep('product_storage', 'completed', {
            name: candidate.name,
            issuer: candidate.issuer,
            sourceUrl: candidate.sourceUrl,
            productId: id,
            outcome: id ? 'saved' : 'duplicate_or_existing'
          });
          if (id) ids.push(id);
        }
        if (!ids.length) {
          await logStep('discovery_result', 'completed', { products: [] });
          return { products: [], institutionOnly: false, searchLogId };
        }
        const products = await this.db.orm.select().from(cardProducts).where(inArray(cardProducts.id, ids)).orderBy(desc(cardProducts.createdAt));
        const orderedProducts = [...products].sort((a, b) => {
          const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
          return timeDiff !== 0 ? timeDiff : ids.indexOf(b.id) - ids.indexOf(a.id);
        });
        const conditions = await this.db.orm.select().from(cardConditions).where(inArray(cardConditions.productId, ids)).orderBy(desc(cardConditions.version));
        const result = {
          products: orderedProducts.map((p) => ({
            id: p.id,
            name: p.productName,
            issuer: p.issuer,
            partner: p.partner,
            edition: p.edition,
            cardType: p.cardType === 'debit' ? ('debit' as const) : ('credit' as const),
            sourceUrl: conditions.find((c) => c.productId === p.id)?.sourceUrl ?? null
          })),
          institutionOnly: false,
          searchLogId
        };
        await logStep('discovery_result', 'completed', result);
        return result;
      } catch (error) {
        await logStep('discovery', 'failed', { reason: error instanceof Error ? error.name : 'unknown' });
        throw error;
      } finally {
        await this.redis.releaseCardSearch(queryHash, token).catch(() => undefined);
      }
    } finally {
      key.fill(0);
    }
  }

  async create(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewCardInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const requestHash = this.crypto.hash('SESSION_HMAC_KEY', `card-create:v1:${auth.user.id}:${JSON.stringify(input)}`);
      return await this.db.orm.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${ledgerId}:${input.requestId}`}, 0))`);
        const [existing] = await tx
          .select()
          .from(operations)
          .where(and(eq(operations.ledgerId, ledgerId), eq(operations.idempotencyKey, input.requestId)))
          .limit(1);
        if (existing) {
          if (
            existing.operationType !== 'card_create' ||
            existing.actorMemberId !== access.memberId ||
            existing.requestHash.length !== requestHash.length ||
            !timingSafeEqual(existing.requestHash, requestHash)
          )
            throw new ConflictException('이미 처리된 요청과 내용이 다릅니다.');
          if (!existing.resultCipher) throw new ConflictException('카드 등록을 처리 중이에요.');
          return JSON.parse(this.crypto.decrypt(key, existing.resultCipher, `ledger:${ledgerId}:operations:${existing.id}:result:${nameVersion}`)) as { ok: true; id: string };
        }
        const ownerMemberId = input.ownerMemberId ?? access.memberId;
        if (access.role === 'member' && ownerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 카드만 추가할 수 있습니다.');
        const [owner] = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, ownerMemberId), isNull(ledgerMembers.hiddenAt)))
          .limit(1);
        if (!owner) throw new NotFoundException('카드 소유자를 찾을 수 없습니다.');
        const [product] = await tx.select().from(cardProducts).where(eq(cardProducts.id, input.productId)).limit(1);
        if (!product) throw new NotFoundException('카드 상품을 찾을 수 없습니다.');
        if (product.cardType === 'credit' && input.paymentDay === null) throw new BadRequestException('신용카드 결제일을 선택해 주세요.');
        if (product.cardType === 'debit' && (input.paymentDay !== null || input.paymentAssetId !== input.fundingAssetId)) throw new BadRequestException('체크카드 출금 계좌를 확인해 주세요.');
        const accounts = await tx
          .select({ id: assets.id })
          .from(assets)
          .where(
            and(
              eq(assets.ledgerId, ledgerId),
              eq(assets.status, 'active'),
              eq(assets.subtype, 'bank_account'),
              eq(assets.isPrivate, false),
              inArray(assets.id, [input.paymentAssetId, input.fundingAssetId])
            )
          );
        if (!accounts.some((a) => a.id === input.paymentAssetId) || !accounts.some((a) => a.id === input.fundingAssetId)) throw new BadRequestException('연결할 계좌를 확인해 주세요.');
        const [source] = await tx.select().from(cardConditions).where(eq(cardConditions.productId, product.id)).orderBy(desc(cardConditions.version)).limit(1);
        if (!source) throw new NotFoundException('카드 상품의 조건을 찾을 수 없습니다.');
        const now = new Date();
        const conditionId = source.id;
        const cardId = randomUUID();
        const enc = (table: string, id: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`, nameVersion);
        const existingCardOrders = await tx
          .select({ sortOrder: cards.sortOrder })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')));
        const nextSortOrder = existingCardOrders.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;
        await tx.insert(cards).values({
          id: cardId,
          ledgerId,
          ownerMemberId,
          createdBy: access.memberId,
          conditionId,
          displayNameCipher: enc('cards', cardId, 'display_name', input.name),
          issuerCipher: enc('cards', cardId, 'issuer', product.issuer),
          lastFourCipher: enc('cards', cardId, 'last_four', input.lastFour),
          paymentAssetId: input.paymentAssetId,
          fundingAssetId: input.fundingAssetId,
          annualFeeMonth: input.annualFeeMonth,
          plateColor: input.plateColor ?? null,
          plateOrientation: input.plateOrientation ?? 'vertical',
          plateLabelCipher: input.plateLabel?.trim() ? enc('cards', cardId, 'plate_label', input.plateLabel.trim()) : null,
          paymentDay: input.paymentDay,
          cardType: product.cardType,
          status: 'active',
          sortOrder: nextSortOrder,
          version: BigInt(1),
          createdAt: now,
          updatedAt: now
        });
        if (source.effectiveOn) await tx.insert(cardConditionAssignments).values({ id: randomUUID(), ledgerId, cardId, conditionId, effectiveOn: source.effectiveOn, createdAt: now });
        const result = { ok: true as const, id: cardId };
        const operationId = randomUUID();
        await tx.insert(operations).values({
          id: operationId,
          ledgerId,
          actorMemberId: access.memberId,
          operationType: 'card_create',
          idempotencyKey: input.requestId,
          requestHash,
          requestHashKeyVersion: 1,
          resultCipher: enc('operations', operationId, 'result', JSON.stringify(result)),
          createdAt: now,
          completedAt: now,
          resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
        });
        return result;
      });
    } finally {
      key.fill(0);
    }
  }

  private async enforceManualCardRateLimit(userId: string, action: 'analyze' | 'create', perMinuteLimit: number, perDayLimit: number) {
    const userHash = createHash('sha256').update(userId).digest('hex');
    let perMinute: { allowed: boolean };
    let perDay: { allowed: boolean };
    try {
      [perMinute, perDay] = await Promise.all([
        this.redis.consumeRateLimit(`ratelimit:card-manual-${action}:min:${userHash}`, perMinuteLimit, 60),
        this.redis.consumeRateLimit(`ratelimit:card-manual-${action}:day:${userHash}`, perDayLimit, 86400)
      ]);
    } catch {
      throw new ServiceUnavailableException('카드 자료 처리를 잠시 사용할 수 없어요. 잠시 후 다시 시도해 주세요.');
    }
    if (!perMinute.allowed || !perDay.allowed) {
      throw new HttpException('카드 자료 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async analyzeManual(
    auth: AuthenticatedRequest['authenticated'],
    ledgerId: string,
    secret: string,
    input: { query?: string; sourceText?: string; files: Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }> }
  ) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const allowedTypes = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
      let totalBytes = 0;
      for (const file of input.files) {
        if (!allowedTypes.has(file.mimetype)) throw new BadRequestException('PDF, PNG, JPG, WEBP 파일만 첨부할 수 있어요.');
        if (file.size > MAX_MANUAL_CARD_FILE_BYTES) throw new BadRequestException('파일당 4MB 이하만 첨부할 수 있어요.');
        if (!matchesManualCardMagicBytes(file.mimetype, file.buffer)) throw new BadRequestException('파일 형식이 올바르지 않아요. PDF, PNG, JPG, WEBP 파일인지 확인해 주세요.');
        totalBytes += file.size;
      }
      if (totalBytes > MAX_MANUAL_CARD_TOTAL_BYTES) {
        throw new BadRequestException('첨부 파일은 합산 4MB 이하만 분석할 수 있어요.');
      }
      if (!input.files.length && !input.sourceText?.trim()) {
        throw new BadRequestException('분석할 상품설명서 파일이나 카드 설명 문구를 입력해 주세요.');
      }
      await this.enforceManualCardRateLimit(auth.user.id, 'analyze', MANUAL_CARD_ANALYZE_MINUTE_LIMIT, MANUAL_CARD_ANALYZE_DAY_LIMIT);
      return await this.discovery.analyzeManualSources(input);
    } finally {
      key.fill(0);
    }
  }

  async createManualProduct(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewManualCardProductInput, secret: string): Promise<CardProductDto> {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      await this.enforceManualCardRateLimit(auth.user.id, 'create', MANUAL_CARD_CREATE_MINUTE_LIMIT, MANUAL_CARD_CREATE_DAY_LIMIT);
      const now = new Date();
      const productId = randomUUID();
      const conditionId = randomUUID();
      const productName = input.name.normalize('NFKC').trim();
      const issuer = input.issuer.normalize('NFKC').trim();
      await this.db.orm.transaction(async (tx) => {
        await tx.insert(cardProducts).values({
          id: productId,
          issuer,
          productName,
          partner: null,
          edition: null,
          cardType: input.cardType,
          submittedLedgerId: ledgerId,
          createdAt: now,
          updatedAt: now
        });
        await tx.insert(cardConditions).values({
          id: conditionId,
          productId,
          version: 1,
          performancePeriod: input.performanceRules[0]?.period ?? 'none',
          installmentRule: input.cardType === 'credit' ? input.installmentRule : 'first_month_total',
          sourceUrl: 'manual://user-submitted',
          reviewStatus: 'pending',
          createdAt: now,
          exclusionText: input.exclusionText,
          performanceDescription: null,
          benefitDescription: input.benefitDescription
        });
        for (let sortOrder = 0; sortOrder < input.performanceRules.length; sortOrder += 1) {
          const rule = input.performanceRules[sortOrder];
          if (!rule) continue;
          const meta = MANUAL_PERIOD_META[rule.period];
          const ruleId = randomUUID();
          await tx.insert(cardPerformanceRules).values({
            id: ruleId,
            conditionId,
            sortOrder,
            name: rule.period,
            periodType: meta.periodType,
            periodUnit: meta.periodUnit,
            periodLength: meta.periodLength,
            anchorType: meta.anchorType,
            anchorMonth: rule.period === CARD_RULE_PERIODS.ANCHOR_YEAR ? (rule.anchorMonth ?? 1) : null,
            periodOffset: meta.periodOffset,
            aggregationType: meta.aggregationType
          });
          if (rule.tiers.length && rule.period !== CARD_RULE_PERIODS.NONE) {
            const sortedTiers = rule.tiers.slice().sort((a, b) => a.threshold - b.threshold);
            await tx.insert(cardConditionTiers).values(
              sortedTiers.map((tier, index) => ({
                id: randomUUID(),
                conditionId,
                performanceRuleId: ruleId,
                rank: index + 1,
                threshold: BigInt(tier.threshold),
                benefitText: tier.benefit.trim() || null
              }))
            );
          }
        }
      });
      return { id: productId, name: productName, issuer, partner: null, edition: null, cardType: input.cardType, sourceUrl: null };
    } finally {
      key.fill(0);
    }
  }
}
