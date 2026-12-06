import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import pg from 'pg';

const envPath = resolve(process.cwd(), '.env.local');
if (existsSync(envPath)) process.loadEnvFile(envPath);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const installed = await pool.query("SELECT installed_version IS NOT NULL AS installed FROM pg_available_extensions WHERE name = 'pg_cron'");
  if (!installed.rows[0]) throw new Error('pg_cron is unavailable');
  const script = readFileSync(resolve(process.cwd(), 'scripts/configure-invitation-cleanup.sql'), 'utf8');
  const command = script.split('$job$')[1]?.trim();
  if (!command) throw new Error('Cleanup script is invalid');
  if (installed.rows[0].installed) {
    const existing = await pool.query('SELECT schedule, command, active FROM cron.job WHERE jobname = $1', ['miriondon-expire-invitation-email']);
    if (existing.rowCount) {
      if (existing.rowCount !== 1 || existing.rows[0].schedule !== '*/15 * * * *' || existing.rows[0].command.trim() !== command || !existing.rows[0].active) {
        throw new Error('An incompatible cleanup job already exists');
      }
      process.stdout.write('초대 만료 정리 작업이 이미 등록되어 있습니다.\n');
      process.exitCode = 0;
    } else {
      await pool.query(script);
      process.stdout.write('초대 만료 정리 작업을 등록했습니다.\n');
    }
  } else {
    await pool.query(script);
    process.stdout.write('초대 만료 정리 작업을 등록했습니다.\n');
  }
} finally {
  await pool.end();
}
