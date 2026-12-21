import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

const syncSchema = z.object({
  from: z.enum(['loc', 'dev']).default('loc'),
  to: z.enum(['dev', 'prd'])
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: '동기화 대상 환경을 확인해 주세요.' }, { status: 400 });
    }
    const { from, to } = parsed.data;
    if (from === to) {
      return NextResponse.json({ message: '같은 환경으로는 동기화할 수 없어요.' }, { status: 400 });
    }

    const srcPool = getPool(from);
    const dstPool = getPool(to);

    const products = (
      await srcPool.query(
        `SELECT id, issuer, product_name, partner, edition, card_type, created_at, updated_at
         FROM app.card_products
         WHERE submitted_ledger_id IS NULL
         ORDER BY created_at, id`
      )
    ).rows;

    const productIds = products.map((p) => p.id);
    const conditions = productIds.length
      ? (
          await srcPool.query(
            `SELECT id, product_id, version, performance_period, installment_rule, source_url, verified_at,
                    review_status, created_at, effective_on, exclusion_rules, exclusion_text,
                    performance_description, benefit_description
             FROM app.card_conditions
             WHERE product_id = ANY($1::uuid[])
             ORDER BY created_at, id`,
            [productIds]
          )
        ).rows
      : [];

    const conditionIds = conditions.map((c) => c.id);
    const [rules, tiers] = conditionIds.length
      ? await Promise.all([
          srcPool
            .query(
              `SELECT id, condition_id, sort_order, name, period_type, period_unit, period_length,
                      anchor_type, anchor_month, period_offset, aggregation_type, created_at
               FROM app.card_performance_rules
               WHERE condition_id = ANY($1::uuid[])
               ORDER BY sort_order, id`,
              [conditionIds]
            )
            .then((r) => r.rows),
          srcPool
            .query(
              `SELECT id, condition_id, performance_rule_id, rank, threshold, benefit_text
               FROM app.card_condition_tiers
               WHERE condition_id = ANY($1::uuid[])
               ORDER BY rank, id`,
              [conditionIds]
            )
            .then((r) => r.rows)
        ])
      : [[], []];

    const dst = await dstPool.connect();
    try {
      await dst.query('BEGIN');

      for (const p of products) {
        await dst.query(
          `INSERT INTO app.card_products
            (id, issuer, product_name, partner, edition, card_type, submitted_ledger_id, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             issuer = EXCLUDED.issuer,
             product_name = EXCLUDED.product_name,
             partner = EXCLUDED.partner,
             edition = EXCLUDED.edition,
             card_type = EXCLUDED.card_type,
             updated_at = EXCLUDED.updated_at`,
          [p.id, p.issuer, p.product_name, p.partner, p.edition, p.card_type, p.created_at, p.updated_at]
        );
      }

      for (const c of conditions) {
        await dst.query(
          `INSERT INTO app.card_conditions
            (id, product_id, version, performance_period, installment_rule, source_url, verified_at,
             review_status, created_at, effective_on, exclusion_rules, exclusion_text,
             performance_description, benefit_description)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (id) DO UPDATE SET
             performance_period = EXCLUDED.performance_period,
             installment_rule = EXCLUDED.installment_rule,
             source_url = EXCLUDED.source_url,
             verified_at = EXCLUDED.verified_at,
             review_status = EXCLUDED.review_status,
             effective_on = EXCLUDED.effective_on,
             exclusion_rules = EXCLUDED.exclusion_rules,
             exclusion_text = EXCLUDED.exclusion_text,
             performance_description = EXCLUDED.performance_description,
             benefit_description = EXCLUDED.benefit_description`,
          [
            c.id,
            c.product_id,
            c.version,
            c.performance_period,
            c.installment_rule,
            c.source_url,
            c.verified_at,
            c.review_status,
            c.created_at,
            c.effective_on,
            c.exclusion_rules === null ? null : JSON.stringify(c.exclusion_rules),
            c.exclusion_text,
            c.performance_description,
            c.benefit_description
          ]
        );
      }

      if (conditionIds.length > 0) {
        await dst.query('DELETE FROM app.card_condition_tiers WHERE condition_id = ANY($1::uuid[])', [conditionIds]);
        await dst.query('DELETE FROM app.card_performance_rules WHERE condition_id = ANY($1::uuid[])', [conditionIds]);
      }

      for (const r of rules) {
        await dst.query(
          `INSERT INTO app.card_performance_rules
            (id, condition_id, sort_order, name, period_type, period_unit, period_length,
             anchor_type, anchor_month, period_offset, aggregation_type, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            r.id,
            r.condition_id,
            r.sort_order,
            r.name,
            r.period_type,
            r.period_unit,
            r.period_length,
            r.anchor_type,
            r.anchor_month,
            r.period_offset,
            r.aggregation_type,
            r.created_at
          ]
        );
      }

      for (const t of tiers) {
        await dst.query(
          `INSERT INTO app.card_condition_tiers
            (id, condition_id, performance_rule_id, rank, threshold, benefit_text)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [t.id, t.condition_id, t.performance_rule_id, t.rank, t.threshold, t.benefit_text]
        );
      }

      await dst.query('COMMIT');
      return NextResponse.json({
        ok: true,
        from,
        to,
        synced: {
          products: products.length,
          conditions: conditions.length,
          rules: rules.length,
          tiers: tiers.length
        }
      });
    } catch (error) {
      await dst.query('ROLLBACK');
      throw error;
    } finally {
      dst.release();
    }
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '동기화에 실패했어요.' }, { status: 500 });
  }
}
