import http from 'node:http';

if (process.env.WAIT_FOR_SERVER !== '1') {
  process.exit(0);
}

const port = Number(process.env.SERVER_PORT ?? process.env.PORT ?? 8000);
const timeoutMs = Number(process.env.WAIT_FOR_SERVER_TIMEOUT_MS ?? 60_000);
const intervalMs = 300;
const startedAt = Date.now();

let timer = null;
const cleanup = () => {
  if (timer) clearTimeout(timer);
};
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

const probe = () =>
  new Promise((resolve) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/', timeout: 1000 }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });

console.log(`[client] 서버 기동 대기 중 (http://localhost:${port})...`);

const loop = async () => {
  if (await probe()) {
    console.log(`[client] 서버 준비 완료 (http://localhost:${port}) — 클라이언트 시작`);
    process.exit(0);
  }
  if (Date.now() - startedAt >= timeoutMs) {
    console.warn(`[client] 서버 대기 시간(${timeoutMs / 1000}초) 초과 — 클라이언트를 먼저 시작합니다.`);
    process.exit(0);
  }
  timer = setTimeout(() => void loop(), intervalMs);
};

void loop();
