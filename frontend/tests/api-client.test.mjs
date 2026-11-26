import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { build } from 'vite';

// Compile the real frontend module using its Vite configuration; no server needed.
const result = await build({
  logLevel: 'silent',
  build: { ssr: 'src/shared/api/client.ts', write: false, minify: false },
});
const code = (Array.isArray(result) ? result[0] : result).output.find(x => x.type === 'chunk').code;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
let client, storage, events;
let run = 0;
const response = (body, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});
beforeEach(async () => {
  storage = new Map();
  events = [];
  globalThis.sessionStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  client = await import(`${moduleUrl}#${++run}`);
  client.store({ access_token: 'old-access', refresh_token: 'old-refresh' });
});

test('parallel 401 responses use one refresh, including a late 401', async () => {
  let refreshes = 0;
  let releaseLate;
  const late = new Promise(resolve => { releaseLate = resolve; });
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/auth/refresh')) {
      refreshes++;
      assert.deepEqual(JSON.parse(options.body), { refresh_token: 'old-refresh' });
      return response({ access_token: 'new-access', refresh_token: 'new-refresh' });
    }
    if (options.headers.Authorization === 'Bearer old-access') {
      if (url.endsWith('/late')) await late;
      return response({}, 401);
    }
    assert.equal(options.headers.Authorization, 'Bearer new-access');
    return response({ ok: true });
  };
  const lateRequest = client.request('/late', 'GET', undefined, true);
  assert.deepEqual(await Promise.all([
    client.request('/a', 'GET', undefined, true),
    client.request('/b', 'GET', undefined, true),
  ]), [{ ok: true }, { ok: true }]);
  releaseLate();
  assert.deepEqual(await lateRequest, { ok: true });
  assert.equal(refreshes, 1);
  assert.equal(storage.get('laundry_refresh_v1'), 'new-refresh');
});

test('403 and 422 do not trigger refresh; errors are readable', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return response({ detail: 'Нет доступа' }, 403); };
  await assert.rejects(client.request('/machines/1', 'DELETE', undefined, true), { status: 403, message: 'Нет доступа' });
  assert.equal(calls, 1);
  globalThis.fetch = async () => response({ detail: [{ loc: ['body', 'capacity'], msg: 'invalid' }] }, 422);
  await assert.rejects(client.request('/machines', 'POST', {}, true), { status: 422, message: 'capacity: invalid' });
});

test('invalid refresh clears session and notifies React', async () => {
  globalThis.fetch = async () => response({ detail: 'Недействительная сессия' }, 401);
  await assert.rejects(client.request('/auth/me', 'GET', undefined, true), { status: 401 });
  assert.equal(client.hasSession(), false);
  assert.deepEqual(events, ['laundry-session-expired']);
});

test('network error preserves refresh for retry; logout handles 204', async () => {
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(client.request('/auth/me', 'GET', undefined, true), { status: 0 });
  assert.equal(client.hasSession(), true);
  globalThis.fetch = async (url, options) => {
    assert.ok(url.endsWith('/auth/logout'));
    assert.deepEqual(JSON.parse(options.body), { refresh_token: 'old-refresh' });
    return response(undefined, 204);
  };
  await client.endSession();
  assert.equal(client.hasSession(), false);
});

test('an old request cannot be replayed with a new account token', async () => {
  let resolve;
  globalThis.fetch = () => new Promise(r => { resolve = r; });
  const pending = client.request('/bookings', 'GET', undefined, true);
  client.store({ access_token: 'different-user', refresh_token: 'different-refresh' });
  resolve(response({}, 401));
  await assert.rejects(pending, { status: 401, message: 'Сессия изменилась' });
  assert.equal(storage.get('laundry_refresh_v1'), 'different-refresh');
});
