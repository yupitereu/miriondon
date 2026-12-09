import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { cardSearchLogDirectory } from '../features/ledger-settings/cards/card-search-log';

const run = async () => {
  const query = process.argv.slice(2).join(' ').trim();
  if (!query) throw new Error('조회할 카드 검색어를 입력해 주세요.');
  const directory = cardSearchLogDirectory();
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [] as string[];
    throw error;
  });
  const logs = await Promise.all(
    files
      .filter((file) => /^[0-9a-f-]{36}\.jsonl$/i.test(file))
      .map(async (file) => {
        const lines = (await readFile(join(directory, file), 'utf8')).trim().split('\n');
        return lines.filter(Boolean).map((line) => JSON.parse(line));
      })
  );
  const matches = logs.filter((records) => records.some((record) => record.result?.query === query));
  matches.sort((a, b) => String(b[0]?.timestamp ?? '').localeCompare(String(a[0]?.timestamp ?? '')));
  process.stdout.write(`${JSON.stringify(matches.slice(0, 10), null, 2)}\n`);
};

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : '검색 기록 조회에 실패했어요.'}\n`);
  process.exitCode = 1;
});
