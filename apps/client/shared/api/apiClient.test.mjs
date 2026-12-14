import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import axios from 'axios';

const notices = [];
const redirects = [];
let resolveNotice;
const dialog = {
  alert: (options) => {
    notices.push(options);
    return new Promise((resolve) => {
      resolveNotice = resolve;
    });
  }
};

mock.module('@repo/ui-composition', { exports: { dialog } });
const { apiClient } = await import('./apiClient.ts');
globalThis.window = { location: { pathname: '/expenses', assign: (url) => redirects.push(url), reload: () => redirects.push('reload') } };

const fail = (status, config = {}, data = {}) =>
  apiClient.get('/protected', {
    ...config,
    adapter: (request) =>
      Promise.reject(
        new axios.AxiosError(
          'request failed',
          status === undefined ? 'ERR_NETWORK' : 'ERR_BAD_RESPONSE',
          request,
          undefined,
          status === undefined ? undefined : { status, data, headers: {}, config: request }
        )
      )
  });

test('optional session checks do not show an expiry notice for anonymous users', async () => {
  await assert.rejects(fail(401, { session: 'optional' }));
  assert.equal(notices.length, 0);
});

test('permission errors and canceled requests do not show a session notice', async () => {
  await assert.rejects(fail(403));
  await assert.rejects(apiClient.get('/protected', { adapter: () => Promise.reject(new axios.CanceledError()) }));
  assert.equal(notices.length, 0);
});

test('only a network error shows a connection notice without redirecting', async () => {
  await assert.rejects(fail(503));
  assert.equal(notices.length, 0);
  await Promise.all([assert.rejects(fail(503)), assert.rejects(fail(undefined))]);
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /서버/);
  assert.deepEqual(redirects, []);
  resolveNotice();
  await new Promise((resolve) => setImmediate(resolve));
});

test('concurrent KMS failures show one notice and preserve the session', async () => {
  notices.length = 0;
  const unavailable = () => fail(503, {}, { code: 'KMS_UNAVAILABLE' });
  await Promise.all([assert.rejects(unavailable()), assert.rejects(unavailable())]);
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /일시적으로/);
  resolveNotice();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(redirects, []);
});

test('cleanup failure keeps the user on the current page and shows a server error', async () => {
  notices.length = 0;
  apiClient.defaults.adapter = (config) => Promise.reject(new axios.AxiosError('unavailable', 'ERR_BAD_RESPONSE', config, undefined, { status: 503, data: {}, headers: {}, config }));
  await assert.rejects(fail(401));
  resolveNotice();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(notices.length, 2);
  assert.match(notices[1].title, /로그인 상태/);
  assert.deepEqual(redirects, []);
  resolveNotice();
  await new Promise((resolve) => setImmediate(resolve));
});

test('retries a failed network read before showing a notice', async () => {
  notices.length = 0;
  let attempts = 0;
  const result = await apiClient.get('/retry', {
    adapter: (config) => {
      attempts += 1;
      if (attempts < 3) return Promise.reject(new axios.AxiosError('unavailable', 'ERR_NETWORK', config));
      return Promise.resolve({ status: 200, data: 'ok', headers: {}, config });
    }
  });
  assert.equal(result.data, 'ok');
  assert.equal(attempts, 3);
  assert.equal(notices.length, 0);
});

test('does not show a global server notice when the caller handles a write failure', async () => {
  notices.length = 0;
  await assert.rejects(
    apiClient.patch(
      '/settings',
      {},
      {
        errorNotice: 'handled',
        adapter: (config) => Promise.reject(new axios.AxiosError('unavailable', 'ERR_NETWORK', config))
      }
    )
  );
  assert.equal(notices.length, 0);
});

test('a missing session shows one notice and redirects after confirmation', async () => {
  notices.length = 0;
  const cleaned = [];
  apiClient.defaults.adapter = (config) => {
    cleaned.push(config.url);
    return Promise.resolve({ status: 204, data: null, headers: {}, config });
  };
  await Promise.all([assert.rejects(fail(401)), assert.rejects(fail(401))]);
  assert.equal(notices.length, 1);
  assert.match(notices[0].title, /로그인/);
  assert.deepEqual(redirects, []);
  resolveNotice();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(cleaned, ['/auth/clear-invalid-session']);
  assert.deepEqual(redirects, ['/auth']);
});
