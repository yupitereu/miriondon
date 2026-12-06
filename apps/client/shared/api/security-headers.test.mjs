import assert from 'node:assert/strict';
import { test } from 'node:test';

import config from '../../next.config.mjs';

const headersFor = async (env) => {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = env;
  try {
    const routes = await config.headers();
    const common = routes.find((route) => route.source === '/(.*)');
    return Object.fromEntries(common.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  } finally {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  }
};

test('sets security headers on all client routes without forcing HTTPS in development', async () => {
  const headers = await headersFor('development');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(headers['cross-origin-opener-policy'], 'same-origin');
  assert.match(headers['permissions-policy'], /camera=\(\)/);
  assert.match(headers['permissions-policy'], /microphone=\(\)/);
  assert.equal(headers['strict-transport-security'], undefined);
  assert.equal(config.productionBrowserSourceMaps, false);
});

test('enforces HTTPS only for the current production host', async () => {
  const headers = await headersFor('production');
  assert.equal(headers['strict-transport-security'], 'max-age=31536000');
});
