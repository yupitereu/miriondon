import fs from 'node:fs';
import path from 'node:path';

import { Pool } from 'pg';

export type AdminEnv = 'loc' | 'dev' | 'prd';

export const ADMIN_ENVS: readonly AdminEnv[] = ['loc', 'dev', 'prd'] as const;

export const parseAdminEnv = (raw: string | null | undefined): AdminEnv => {
  if (raw === 'dev' || raw === 'prd') return raw;
  return 'loc';
};

const ENV_FILE_BY_TARGET: Record<AdminEnv, string> = {
  loc: '.env.local',
  dev: '.env.source',
  prd: '.env.production.local'
};

const readDatabaseUrl = (env: AdminEnv): string => {
  const serverDir = path.resolve(process.cwd(), '..', 'server');
  const envPath = path.join(serverDir, ENV_FILE_BY_TARGET[env]);
  if (!fs.existsSync(envPath)) {
    throw new Error(`${ENV_FILE_BY_TARGET[env]} 파일을 찾을 수 없어요.`);
  }
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('DATABASE_URL=')) continue;
    let value = line.slice('DATABASE_URL='.length).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value) return value;
  }
  throw new Error(`${ENV_FILE_BY_TARGET[env]}에 DATABASE_URL이 설정되지 않았어요.`);
};

const globalForPools = globalThis as unknown as { __miriondonAdminPools?: Map<string, Pool> };
const poolCache = (globalForPools.__miriondonAdminPools ??= new Map<string, Pool>());

export const getPool = (env: AdminEnv): Pool => {
  const url = readDatabaseUrl(env);
  const key = `${env}:${url}`;
  const existing = poolCache.get(key);
  if (existing) return existing;
  const pool = new Pool({ connectionString: url, max: 4 });
  poolCache.set(key, pool);
  return pool;
};
