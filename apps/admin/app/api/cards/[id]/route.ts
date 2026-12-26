import { randomUUID } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { cardProductUpsertSchema, resolvePerformancePeriod } from '@/lib/card-types';
import { getPool, parseAdminEnv } from '@/lib/db';

export const dynamic = 'force-dynamic';

const idSchema = z.string().uuid();
const reviewStatusOnlySchema = z
  .object({
    reviewStatus: z.enum(['pending', 'approved', 'rejected'])
  })
  .strict();

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return NextResponse.json({ message: '올바른 카드 ID가 아니에요.' }, { status: 400 });
    }
    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const body = await request.json();

    const statusOnlyParsed = reviewStatusOnlySchema.safeParse(body);
    if (statusOnlyParsed.success) {
      const nextStatus = statusOnlyParsed.data.reviewStatus;
      const pool = getPool(env);
      const client = await pool.connect();
      const now = new Date();
      try {
        await client.query('BEGIN');
        const condRes = await client.query<{ id: string }>(
          `SELECT id FROM app.card_conditions WHERE product_id = $1 ORDER BY version DESC, created_at DESC LIMIT 1`,
          [id]
        );
        if (condRes.rowCount === 0) {
          await client.query('ROLLBACK');
          return NextResponse.json({ message: '카드 조건 정보를 찾을 수 없어요.' }, { status: 404 });
        }
        await client.query(
          `UPDATE app.card_conditions
           SET review_status = $2,
               verified_at = CASE WHEN $2 = 'approved' THEN COALESCE(verified_at, $3) ELSE NULL END
           WHERE id = $1`,
          [condRes.rows[0]!.id, nextStatus, now]
        );
        await client.query(`UPDATE app.card_products SET updated_at = $2 WHERE id = $1`, [id, now]);
        await client.query('COMMIT');
        return NextResponse.json({ ok: true, id, reviewStatus: nextStatus });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }

    const parsed = cardProductUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message ?? '입력 내용을 확인해 주세요.' }, { status: 400 });
    }

    const input = parsed.data;
    const pool = getPool(env);
    const client = await pool.connect();
    const now = new Date();
    const performancePeriod = resolvePerformancePeriod(input.rules, input.performanceDescription);

    try {
      await client.query('BEGIN');
      const existingProd = await client.query<{ id: string }>('SELECT id FROM app.card_products WHERE id = $1', [id]);
      if (existingProd.rowCount === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ message: '카드 상품을 찾을 수 없어요.' }, { status: 404 });
      }

      await client.query(
        `UPDATE app.card_products
         SET issuer = $2, product_name = $3, partner = $4, edition = $5, card_type = $6, updated_at = $7
         WHERE id = $1`,
        [id, input.issuer, input.productName, input.partner || null, input.edition || null, input.cardType, now]
      );

      const condRes = await client.query<{ id: string }>(
        `SELECT id FROM app.card_conditions WHERE product_id = $1 ORDER BY version DESC, created_at DESC LIMIT 1`,
        [id]
      );
      const conditionId = condRes.rows[0]?.id ?? randomUUID();

      if (condRes.rowCount === 0) {
        await client.query(
          `INSERT INTO app.card_conditions
            (id, product_id, version, performance_period, installment_rule, source_url, verified_at,
             review_status, created_at, effective_on, exclusion_rules, exclusion_text,
             performance_description, benefit_description)
           VALUES ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9, NULL, $10, $11, $12)`,
          [
            conditionId,
            id,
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
      } else {
        await client.query(
          `UPDATE app.card_conditions
           SET performance_period = $2,
               installment_rule = $3,
               source_url = $4,
               verified_at = CASE WHEN $5 = 'approved' THEN COALESCE(verified_at, $6) ELSE NULL END,
               review_status = $5,
               effective_on = $7,
               exclusion_text = $8,
               performance_description = $9,
               benefit_description = $10
           WHERE id = $1`,
          [
            conditionId,
            performancePeriod,
            input.installmentRule,
            input.sourceUrl,
            input.reviewStatus,
            now,
            input.effectiveOn || null,
            input.exclusionText || null,
            input.performanceDescription || null,
            input.benefitDescription || null
          ]
        );
      }

      await client.query('DELETE FROM app.card_condition_tiers WHERE condition_id = $1', [conditionId]);
      await client.query('DELETE FROM app.card_performance_rules WHERE condition_id = $1', [conditionId]);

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
      return NextResponse.json({ ok: true, id });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '카드 상품을 수정하지 못했어요.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return NextResponse.json({ message: '올바른 카드 ID가 아니에요.' }, { status: 400 });
    }
    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const pool = getPool(env);
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      const conds = await client.query<{ id: string }>('SELECT id FROM app.card_conditions WHERE product_id = $1', [id]);
      const conditionIds = conds.rows.map((row) => row.id);

      if (conditionIds.length > 0) {
        const usedRes = await client.query<{ cnt: number }>('SELECT count(*)::int AS cnt FROM app.cards WHERE condition_id = ANY($1::uuid[])', [conditionIds]);
        if ((usedRes.rows[0]?.cnt ?? 0) > 0) {
          await client.query('ROLLBACK');
          return NextResponse.json({ message: `사용자 카드 ${usedRes.rows[0]!.cnt}건이 연결되어 있어 삭제할 수 없어요.` }, { status: 409 });
        }
        await client.query('DELETE FROM app.card_condition_tiers WHERE condition_id = ANY($1::uuid[])', [conditionIds]);
        await client.query('DELETE FROM app.card_performance_rules WHERE condition_id = ANY($1::uuid[])', [conditionIds]);
        await client.query('DELETE FROM app.card_conditions WHERE id = ANY($1::uuid[])', [conditionIds]);
      }

      const deleted = await client.query('DELETE FROM app.card_products WHERE id = $1', [id]);
      if (deleted.rowCount === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ message: '카드 상품을 찾을 수 없어요.' }, { status: 404 });
      }

      await client.query('COMMIT');
      return NextResponse.json({ ok: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : '카드 상품을 삭제하지 못했어요.' }, { status: 500 });
  }
}
