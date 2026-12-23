// Run the manifest's background scripts against a clock and storage shared
// by all simulated tabs. A restart discards everything except storage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = filename => readFileSync(new URL('../' + filename, import.meta.url), 'utf8');
const source = JSON.parse(read('manifest.json')).background.scripts.map(read).join('\n');
const minute = 60000;
const hour = 60 * minute;

function setup(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100 * hour });
  const data = {};
  const local = {
    async get(key) { return { [key]: structuredClone(data[key]) }; },
    async set(update) { Object.assign(data, structuredClone(update)); },
  };
  let receive;
  function restart() {
    const onMessage = { addListener(fn) { receive = fn; } };
    runInNewContext(source, { Date, setTimeout, clearTimeout, browser: { runtime: { onMessage, onConnect: { addListener() {} } }, storage: { local } } });
  }
  restart();
  const send = (kind = 'foreground', account = '1', retryAt, purpose) => receive({ type: 'sinsta-pace', account, kind, retryAt, purpose });
  return { send, restart, local, tick: ms => t.mock.timers.tick(ms) };
}

test('tabs share burst tokens across reloads, independent of other accounts, with foreground first', async t => {
  const { send, restart, tick } = setup(t);
  const burst = await Promise.all(Array.from({ length: 4 }, () => send()));
  assert.ok(burst.every(r => r.allowed));
  restart();
  const order = [];
  const queue = kind => send(kind).then(r => { assert.ok(r.allowed); order.push(kind); });
  const discovery = queue('discovery');
  const background = queue('background');
  const first = queue('foreground');
  assert.ok((await send('foreground', '2')).allowed);
  tick(299);
  await Promise.resolve();
  assert.deepEqual(order, []);
  tick(1);
  await first;
  tick(300);
  await background;
  tick(300);
  await discovery;
  assert.deepEqual(order, ['foreground', 'background', 'discovery']);
  restart();
  let sent = false;
  const fallback = send('discovery').then(r => { sent = r.allowed; });
  await Promise.resolve();
  tick(14999);
  assert.ok((await send()).allowed);
  assert.equal(sent, false);
  tick(1);
  await fallback;
  assert.ok(sent);
});

test('a pause cancels queued background work, doubles on recurrence, caps and resets', async t => {
  const { send, restart, tick } = setup(t);
  for (let i = 0; i < 4; i++) await send();
  const waiting = send('background');
  for (const minutes of [30, 60, 120, 240, 480, 480]) {
    const until = Date.now() + minutes * minute;
    assert.equal((await send('pause')).pause, until);
    restart();
    assert.equal((await send('pause')).pause, until);
    assert.equal((await send('background')).allowed, false);
    assert.ok((await send('background', '2')).allowed);
    tick(minutes * minute);
    assert.ok((await send('background')).allowed);
  }
  assert.equal((await waiting).allowed, false);
  tick(24 * hour);
  assert.equal((await send('pause')).pause, Date.now() + 30 * minute);
});

test('rolling minute caps include traffic before restart', async t => {
  const { send, restart, tick } = setup(t);
  for (let i = 0; i < 60; i++) {
    if (i === 20) {
      restart();
      assert.equal((await send('background')).allowed, false);
    }
    assert.ok((await send(i < 20 ? 'background' : 'foreground')).allowed);
    tick(500);
  }
  let passed = false;
  const next = send().then(() => { passed = true; });
  tick(29999);
  await Promise.resolve();
  assert.equal(passed, false);
  tick(1);
  await next;
  assert.ok(passed);
});

test('hourly and daily budgets never queue stale actions and survive restarts', async t => {
  const { send, restart, tick } = setup(t);
  for (let h = 0; h < 5; h++) {
    for (let i = 0; i < 600; i++) {
      assert.ok((await send()).allowed);
      tick(1100);
    }
    restart();
    const denied = await send();
    assert.equal(denied.allowed, false);
    assert.equal(denied.reason, h < 4 ? 'hourly' : 'daily');
    assert.equal(denied.until, 100 * hour + minute + (h < 4 ? h * 61 * minute + hour : 24 * hour));
    tick(61 * minute - 600 * 1100);
  }
  assert.equal((await send()).allowed, false);
  assert.ok((await send('foreground', '2')).allowed);
  tick(24 * hour);
  assert.ok((await send()).allowed);
});

test('no request is admitted without durable storage', async t => {
  const { send, local } = setup(t);
  const fail = async () => { throw new Error('unavailable'); };
  const get = local.get;
  local.get = fail;
  assert.equal((await send()).reason, 'storage');
  local.get = get;
  local.set = fail;
  const denied = await send();
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, 'storage');
});

test('a 429 respects longer Retry-After even for foreground traffic after restart', async t => {
  const { send, restart, tick } = setup(t);
  await send('limit', '1', Date.now() + 2 * hour);
  restart();
  tick(hour);
  assert.equal((await send()).allowed, false);
  tick(hour);
  assert.ok((await send()).allowed);
});

test('a new 429 near the end of a background pause gets a full wait', async t => {
  const { send, tick } = setup(t);
  await send('pause');
  tick(30 * minute - 1000);
  assert.ok((await send()).allowed);
  await send('limit');
  tick(29 * minute);
  assert.equal((await send()).allowed, false);
  tick(minute);
  assert.ok((await send()).allowed);
});

test('429 headers stop both fetch paths even when the body would fail', async () => {
  const calls = [];
  const fetch = async () => {
    calls.push('fetch');
    return { ok: false, status: 429, headers: new Headers(), text() { throw Error('aborted'); } };
  };
  const client = runInNewContext(read('pacing.js') + '\n' + read('api.js') + '\nSinsta', {
    document: { cookie: 'ds_user_id=1' }, location: { origin: 'https://example.invalid' },
    content: { fetch }, window: { fetch, dispatchEvent() {} }, CustomEvent, setTimeout, clearTimeout,
  });
  await client.api('/a');
  await client.api('/b');
  assert.ok(client.heldBack());
  assert.deepEqual(calls, ['fetch']);
});

test('an account switch while waiting cancels the request and token retry', async () => {
  const document = { cookie: 'ds_user_id=1', scripts: [] };
  const client = runInNewContext(read('pacing.js') + '\n' + read('api.js') + '\nSinsta', {
    document, location: { origin: 'https://example.invalid' }, window: { fetch: async () => {} },
    setTimeout, clearTimeout,
  });
  let attempts = 0;
  const job = client.withFreshTokens(() => { attempts++; return client.api('/a'); }, r => r);
  document.cookie = 'ds_user_id=2';
  assert.equal(await job, null);
  assert.equal(attempts, 1);
});

test('Firefox coordinates one discovery owner per account and releases locks when a tab closes', () => {
  let connect;
  const runtime = {
    onMessage: { addListener() {} },
    onConnect: { addListener(fn) { connect = fn; } },
  };
  runInNewContext(source, { browser: { runtime, storage: { local: {} } } });
  const tab = name => {
    let close;
    const replies = [];
    connect({ name, onDisconnect: { addListener(fn) { close = fn; } }, postMessage(answer) { replies.push(answer); } });
    return { replies, close };
  };
  const first = tab('sinsta-discovery-111');
  assert.deepEqual(first.replies, [true]);
  assert.deepEqual(tab('sinsta-discovery-111').replies, [false]);
  assert.deepEqual(tab('sinsta-discovery-222').replies, [true]);
  first.close();
  assert.deepEqual(tab('sinsta-discovery-111').replies, [true]);
  const writer = tab('sinsta-favourites-by-account');
  const waiting = tab('sinsta-favourites-by-account');
  assert.deepEqual(waiting.replies, []);
  writer.close();
  assert.deepEqual(waiting.replies, [true]);
});

test('a denied Home page explains why without trying another query, then recovers', async () => {
  const warnings = [];
  let scheduled = 0, fetched = 0;
  let answer = { allowed: false, reason: 'daily', until: Date.now() + hour };
  const document = { cookie: 'ds_user_id=1', scripts: [
    { textContent: '"DTSGInitialData",[],{"token":"test"},"LSD",[],{"token":"test"},"device_id":"test"' },
  ] };
  const client = runInNewContext(read('pacing.js') + '\n' + read('api.js') + '\nSinsta', {
    document, location: { origin: 'https://example.invalid' }, URLSearchParams,
    browser: { runtime: { async sendMessage() { scheduled++; return answer; } }, storage: { onChanged: { addListener() {} } } },
    console: { warn(...args) { warnings.push(args.at(-1)); } },
    window: { async fetch() {
      fetched++;
      return { ok: true, text: async () => '{"data":{"xdt_api__v1__feed__timeline__connection":{"edges":[]}}}' };
    } },
  });
  assert.equal(await client.feedPage('home'), null);
  assert.equal(scheduled, 1);
  assert.match(warnings.pop(), /daily request limit.*Reload this tab after/);
  document.cookie = 'ds_user_id=2';
  assert.equal(client.requestIssue(), '');
  answer = undefined;
  assert.equal(await client.feedPage('home'), null);
  assert.match(warnings.pop(), /background script/);
  answer = { allowed: false, reason: 'storage' };
  assert.equal(await client.feedPage('home'), null);
  assert.match(warnings.pop(), /request count in Firefox/);
  const nextLoad = client.watchRequests();
  assert.equal(nextLoad(), '');
  assert.equal(fetched, 0);
  answer = { allowed: true };
  assert.ok(await client.feedPage('home'));
  assert.equal(client.requestIssue(), '');
  assert.equal(fetched, 1);
});

test('usage counts reservations across upgrades and restarts, never refusals or raw labels', async t => {
  const { send, local, restart, tick } = setup(t);
  const { key, usage } = runInNewContext(read('pacing.js') + '\nSinstaPacing', { Date });
  const id = key('1');
  await local.set({ [id]: { minutes: [[Date.now() + minute, 4]] } });
  await send('background', '1', null, 'badge');
  await send('discovery', '1', null, 'discovery');
  await send('foreground', '2', null, 'reels');
  restart();
  await send('foreground', '1', null, 'feed');
  await send('foreground', '1', null, '/private/path');
  await send('pause');
  assert.equal((await send('background', '1', null, 'badge')).allowed, false);
  const state = (await local.get(id))[id];
  assert.ok(!JSON.stringify(state).includes('/private/path'));
  assert.deepEqual(structuredClone(usage(state)), { total: 8, counts: { previous: 4, badge: 1, discovery: 1, feed: 1, other: 1 } });
  tick(24 * hour + minute);
  assert.equal(usage(state).total, 0);
});
