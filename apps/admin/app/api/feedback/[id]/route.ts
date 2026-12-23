import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { getPool, parseAdminEnv } from '@/lib/db';
import { feedbackStatusUpdateSchema } from '@/lib/feedback-types';

export const dynamic = 'force-dynamic';

const idSchema = z.string().uuid();

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return NextResponse.json({ message: '올바른 제보 ID가 아니에요.' }, { status: 400 });
    }

    const body = await request.json();
    const parsed = feedbackStatusUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message ?? '상태 값을 확인해 주세요.' }, { status: 400 });
    }

    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const pool = getPool(env);

    const updated = await pool.query<{ id: string; status: string }>(
      `UPDATE app.user_feedback
       SET status = $2
       WHERE id = $1
       RETURNING id, status`,
      [id, parsed.data.status]
    );

    if (updated.rowCount === 0) {
      return NextResponse.json({ message: '제보 내역을 찾을 수 없어요.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id, status: parsed.data.status });
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : '제보 상태를 변경하지 못했어요.' },
      { status: 500 }
    );
  }
}
