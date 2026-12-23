import { NextResponse, type NextRequest } from 'next/server';

import { getPool, parseAdminEnv } from '@/lib/db';
import type { AdminFeedbackItem, FeedbackCategory, FeedbackStatus } from '@/lib/feedback-types';

export const dynamic = 'force-dynamic';

type RawFeedbackRow = {
  id: string;
  user_id: string | null;
  account_status: string | null;
  category: FeedbackCategory;
  content: string;
  image_keys: string[] | null;
  page_path: string | null;
  user_agent: string | null;
  status: FeedbackStatus;
  created_at: Date;
};

export async function GET(request: NextRequest) {
  try {
    const env = parseAdminEnv(request.nextUrl.searchParams.get('env'));
    const pool = getPool(env);

    const res = await pool.query<RawFeedbackRow>(`
      SELECT
        f.id,
        f.user_id,
        u.account_status,
        f.category,
        f.content,
        f.image_keys,
        f.page_path,
        f.user_agent,
        f.status,
        f.created_at
      FROM app.user_feedback f
      LEFT JOIN app.users u ON u.id = f.user_id
      ORDER BY f.created_at DESC
    `);

    const items: AdminFeedbackItem[] = res.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      accountStatus: row.account_status,
      category: row.category,
      content: row.content,
      imageKeys: Array.isArray(row.image_keys) ? row.image_keys : [],
      pagePath: row.page_path,
      userAgent: row.user_agent,
      status: row.status,
      createdAt: row.created_at.toISOString()
    }));

    return NextResponse.json({ env, items });
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : '제보 목록을 불러오지 못했어요.' },
      { status: 500 }
    );
  }
}
