import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';

import { cardProductUpsertSchema, resolvePerformancePeriod, type AdminCardPerformanceRule, type AdminCardProduct } from '@/lib/card-types';
import { getPool, parseAdminEnv } from '@/lib/db';

export const dynamic = 'force-dynamic';

type RawProductRow = {
  id: string;
  issuer: string;
  product_name: string;
  partner: string | null;
  edition: string | null;
  card_type: 'credit' | 'debit';
  submitted_ledger_id: string | null;
  created_at: Date;
  updated_at: Date;
  condition_id: string | null;
  version: number | null;
  performance_period: string | null;
  installment_rule: 'first_month_total' | 'monthly_payment' | null;
  source_url: string | null;
  review_status: string | null;
  effective_on: string | null;
  exclusion_text: string | null;
  performance_description: string | null;
  benefit_description: string | null;
  linked_card_count: number;
};

type RawRuleRow = {
  id: string;
  condition_id: string;
  sort_order: number;
  name: string;
  period_type: AdminCardPerformanceRule['periodType'];
  period_unit: AdminCardPerformanceRule['periodUnit'];
  period_length: number;
  anchor_type: AdminCardPerformanceRule['anchorType'];
  anchor_month: number | null;
  period_offset: number;
  aggregation_type: AdminCardPerformanceRule['aggregationType'];
};

type RawTierRow = {
  id: string;
  condition_id: string;
  performance_rule_id: string | null;
  rank: number;
  threshold: string | null;
  benefit_text: string | null;
};

export async function GET(request: NextRequest) {
  try {
    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const pool = getPool(env);

    const productsRes = await pool.query<RawProductRow>(`
      SELECT
        p.id,
        p.issuer,
        p.product_name,
        p.partner,
        p.edition,
        p.card_type,
        p.submitted_ledger_id,
        p.created_at,
        p.updated_at,
        c.id AS condition_id,
        c.version,
        c.performance_period,
        c.installment_rule,
        c.source_url,
        c.review_status,
        c.effective_on::text AS effective_on,
        c.exclusion_text,
        c.performance_description,
        c.benefit_description,
        COALESCE((
          SELECT count(*)::int
          FROM app.cards uc
          WHERE uc.condition_id = c.id AND uc.status <> 'deleted'
        ), 0) AS linked_card_count
      FROM app.card_products p
      LEFT JOIN LATERAL (
        SELECT *
        FROM app.card_conditions cc
        WHERE cc.product_id = p.id
        ORDER BY cc.version DESC, cc.created_at DESC
        LIMIT 1
      ) c ON true
      ORDER BY p.issuer ASC, p.product_name ASC
    `);

    const conditionIds = productsRes.rows.map((row) => row.condition_id).filter((id): id is string => Boolean(id));
    const [rulesRes, tiersRes] = conditionIds.length
      ? await Promise.all([
          pool.query<RawRuleRow>(
            `SELECT id, condition_id, sort_order, name, period_type, period_unit, period_length,
                    anchor_type, anchor_month, period_offset, aggregation_type
             FROM app.card_performance_rules
             WHERE condition_id = ANY($1::uuid[])
             ORDER BY sort_order ASC, id ASC`,
            [conditionIds]
          ),
          pool.query<RawTierRow>(
            `SELECT id, condition_id, performance_rule_id, rank, threshold::text AS threshold, benefit_text
             FROM app.card_condition_tiers
             WHERE condition_id = ANY($1::uuid[])
             ORDER BY rank ASC, id ASC`,
            [conditionIds]
          )
        ])
      : [{ rows: [] as RawRuleRow[] }, { rows: [] as RawTierRow[] }];

    const tiersByRuleId = new Map<string, AdminCardPerformanceRule['tiers']>();
    for (const tier of tiersRes.rows) {
      if (!tier.performance_rule_id) continue;
      const list = tiersByRuleId.get(tier.performance_rule_id) ?? [];
      list.push({
        id: tier.id,
        rank: tier.rank,
        threshold: tier.threshold === null ? null : Number(tier.threshold),
        benefitText: tier.benefit_text ?? ''
      });
      tiersByRuleId.set(tier.performance_rule_id, list);
    }

    const rulesByConditionId = new Map<string, AdminCardPerformanceRule[]>();
    for (const rule of rulesRes.rows) {
      const list = rulesByConditionId.get(rule.condition_id) ?? [];
      list.push({
        id: rule.id,
        sortOrder: rule.sort_order,
        name: rule.name,
        periodType: rule.period_type,
        periodUnit: rule.period_unit,
        periodLength: rule.period_length,
        anchorType: rule.anchor_type,
        anchorMonth: rule.anchor_month,
        periodOffset: rule.period_offset,
        aggregationType: rule.aggregation_type,
        tiers: tiersByRuleId.get(rule.id) ?? []
      });
      rulesByConditionId.set(rule.condition_id, list);
    }

    const items: AdminCardProduct[] = productsRes.rows.map((row) => ({
      id: row.id,
      issuer: row.issuer,
      productName: row.product_name,
      partner: row.partner,
      edition: row.edition,
      cardType: row.card_type,
      submittedLedgerId: row.submitted_ledger_id,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      conditionId: row.condition_id,
      version: row.version ?? 1,
      performancePeriod: row.performance_period ?? 'unknown',
      installmentRule: row.installment_rule ?? 'first_month_total',
      sourceUrl: row.source_url ?? '',
      reviewStatus: row.review_status ?? 'pending',
      effectiveOn: row.effective_on,
      exclusionText: row.exclusion_text,
      performanceDescription: row.performance_description,
      benefitDescription: row.benefit_description,
      linkedCardCount: row.linked_card_count,
      rules: row.condition_id ? (rulesByConditionId.get(row.condition_id) ?? []) : []
    }));

    return NextResponse.json({ env, items });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '카드 목록을 불러오지 못했어요.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const body = await request.json();
    const parsed = cardProductUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message ?? '입력 내용을 확인해 주세요.' }, { status: 400 });
    }

    const input = parsed.data;
    const pool = getPool(env);
    const client = await pool.connect();
    const now = new Date();
    const productId = randomUUID();
    const conditionId = randomUUID();
    const performancePeriod = resolvePerformancePeriod(input.rules, input.performanceDescription);

    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO app.card_products
          (id, issuer, product_name, partner, edition, card_type, submitted_ledger_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8)`,
        [productId, input.issuer, input.productName, input.partner || null, input.edition || null, input.cardType, now, now]
      );

      await client.query(
        `INSERT INTO app.card_conditions
          (id, product_id, version, performance_period, installment_rule, source_url, verified_at,
           review_status, created_at, effective_on, exclusion_rules, exclusion_text,
           performance_description, benefit_description)
         VALUES ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9, NULL, $10, $11, $12)`,
        [
          conditionId,
          productId,
          performancePeriod,
          input.installmentRule,
          input.sourceUrl,
          input.reviewStatus === 'approved' ? now : null,
          input.reviewStatus,
          now,
          input.effectiveOn || null,
          input.exclusionText || null,
          input.performanceDescription || null,
          input.benefitDescription || null
        ]
      );

      for (let ruleIndex = 0; ruleIndex < input.rules.length; ruleIndex += 1) {
        const rule = input.rules[ruleIndex]!;
        const ruleId = randomUUID();
        await client.query(
          `INSERT INTO app.card_performance_rules
            (id, condition_id, sort_order, name, period_type, period_unit, period_length,
             anchor_type, anchor_month, period_offset, aggregation_type, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            ruleId,
            conditionId,
            ruleIndex,
            rule.name,
            rule.periodType,
            rule.periodUnit,
            rule.periodLength,
            rule.anchorType,
            rule.anchorMonth,
            rule.periodOffset,
            rule.aggregationType,
            now
          ]
        );

        const sortedTiers = [...rule.tiers].sort((a, b) => (a.threshold ?? 0) - (b.threshold ?? 0));
        for (let tierIndex = 0; tierIndex < sortedTiers.length; tierIndex += 1) {
          const tier = sortedTiers[tierIndex]!;
          await client.query(
            `INSERT INTO app.card_condition_tiers
              (id, condition_id, performance_rule_id, rank, threshold, benefit_text)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [randomUUID(), conditionId, ruleId, tierIndex + 1, tier.threshold === null ? null : String(tier.threshold), tier.benefitText || null]
          );
        }
      }

      await client.query('COMMIT');
      return NextResponse.json({ ok: true, id: productId }, { status: 201 });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '카드 상품을 등록하지 못했어요.' }, { status: 500 });
  }
}
