import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../discovery.js', import.meta.url), 'utf8');
const hour = 3600000;
function fixture() {
  let now = 500 * hour, wake, account = '1', blocked = false;
  const storage = new Map(), calls = [], stars = new Map();
  const responses = [];
  const document = { hidden: false };
  const send = async (payload, opts) => {
    assert.ok(opts.discovery && opts.background && opts.current());
    opts.onSend();
    calls.push(payload);
    return responses.shift();
  };
  const Sinsta = {
    me: () => account, heldBack: () => blocked,
    followingPage: (cursor, opts) => send(cursor || 'first', opts),
    relationships: (ids, opts) => send(Array.from(ids), opts),
    favourites: {
      exclusive: (_, work) => work(), withStorage: work => work(),
      ids: () => new Set(stars.keys()), entries: () => [...stars], save: async () => true, limit: 50,
      hear(id, name, on) { if (on) stars.set(id, name); else stars.delete(id); },
    },
  };
  const load = async () => {
    runInNewContext(source, {
      Sinsta, document, Date: { now: () => now }, structuredClone,
      localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
      window: { addEventListener() {} },
      setTimeout: fn => { wake = fn; }, clearTimeout() {},
    });
    await Sinsta.discovery.start();
  };
  return {
    stars, calls, responses, document, load, start: () => Sinsta.discovery.start(),
    switchAccount: id => { account = id; }, block: b => { blocked = b; },
    tick: async (ms = 15000) => { now += ms; await wake(); },
    status: () => Sinsta.discovery.status(), toggle: () => Sinsta.discovery.toggle(),
  };
}

const page = (ids, next) => ({
  users: ids.map(id => ({ id, username: 'user' + id, is_favorite: false })),
  has_more: !!next, next_max_id: next,
});
const flags = (yes, no = []) => ({
  friendship_statuses: Object.fromEntries([...yes, ...no].map(id => [id, { is_feed_favorite: yes.includes(id) }])),
});

test('discovery resumes the pending page after reload and checks stale stars before completing', async () => {
  const f = fixture();
  f.stars.set('9', 'old');
  f.responses.push(page(['1', '2'], 'next'), flags(['1'], ['2']), page(['3']), flags(['3']), flags([], ['9']));
  await f.load();
  await f.tick();
  await f.load();
  await f.tick();
  assert.equal(f.status().checked, 2);
  await f.tick();
  await f.tick();
  assert.equal(f.status().done, undefined);
  await f.tick();
  assert.deepEqual(f.calls, ['first', ['1', '2'], 'next', ['3'], ['9']]);
  assert.deepEqual([...f.stars], [['1', 'user1'], ['3', 'user3']]);
  assert.ok(f.status().done);
  await f.load();
  await f.tick(6 * 24 * hour);
  assert.equal(f.calls.length, 5);
  await f.tick(24 * hour);
  assert.equal(f.calls.length, 6);
});

test('discovery keeps known stars on missing fields and waits after failure', async () => {
  const f = fixture();
  f.stars.set('1', 'user1');
  f.responses.push(page(['1', '2']), flags([], ['1']), flags(['2'], ['1']));
  await f.load();
  await f.tick();
  await f.tick();
  assert.ok(f.status().failed);
  assert.ok(f.stars.has('1'));
  await f.tick();
  assert.equal(f.calls.length, 2);
  await f.tick(6 * hour);
  assert.deepEqual([...f.stars.keys()], ['2']);
});

test('no work while paused, hidden or held back and no account crossover', async () => {
  const f = fixture();
  await f.load();
  await f.toggle();
  await f.load();
  await f.tick();
  await f.toggle();
  f.document.hidden = true;
  await f.tick();
  f.document.hidden = false;
  f.block(true);
  await f.tick();
  f.block(false);
  assert.equal(f.calls.length, 0);
  let finish;
  f.responses.push(page(['4']), new Promise(r => { finish = r; }));
  await f.tick();
  const pending = f.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.calls.length, 2);
  f.switchAccount('2');
  finish(flags(['4']));
  await pending;
  assert.equal(f.stars.size, 0);
  assert.equal(f.status().checked, undefined);
});

test('50 distinct confirmed stars stop pagination, even when all were already cached', async () => {
  const f = fixture();
  const ids = Array.from({ length: 50 }, (_, i) => String(i + 1));
  for (const id of ids) f.stars.set(id, 'user' + id);
  f.responses.push(page(ids, 'unused'));
  for (let i = 0; i < ids.length; i += 12) f.responses.push(flags(ids.slice(i, i + 12)));
  await f.load();
  for (let i = 0; i < 7; i++) await f.tick();
  assert.equal(f.calls.length, 6);
  assert.ok(f.status().done);
  assert.equal(f.status().checked, 50);
});

test('a permanently missing relationship does not strand later favourites or erase known stars', async () => {
  const f = fixture();
  f.stars.set('2', 'user2');
  f.responses.push(page(['1','2'], 'second'), flags(['1']), flags(['1']), page(['3']), flags(['3']), flags([]), flags([]));
  await f.load();
  for (let i = 0; i < 7; i++) await f.tick(6 * hour);
  assert.deepEqual([...f.stars.keys()], ['2', '1', '3']);
  assert.equal(f.status().checked, 2);
  assert.ok(f.status().done && f.status().incomplete);
});

test('error envelopes, invalid usernames and malformed cursors do not complete discovery', async () => {
  for (const response of [
    { status: 'fail', ...page([]) }, { ...page([]), errors: [{ message: 'failed' }] },
    { users: [{ id: 3, username: ['quiet'] }], has_more: false }, page(['3'], ['A']),
  ]) {
    const f = fixture();
    await f.load();
    f.responses.push(response);
    await f.tick();
    assert.ok(f.status().failed && !f.status().done);
  }
  const f = fixture();
  await f.load();
  f.stars.set('1', 'keep');
  f.responses.push(page(['1']), { status: 'fail', ...flags([], ['1']) });
  await f.tick();
  await f.tick();
  assert.ok(f.status().failed);
  assert.equal(f.stars.get('1'), 'keep');
});

test('a cycle in Following pagination stops further requests', async () => {
  const f = fixture();
  await f.load();
  f.responses.push(page(['1'], 'A'), flags(['1']), page(['2'], 'B'), flags(['2']), page(['1'], 'A'));
  for (let i = 0; i < 8; i++) await f.tick();
  assert.ok(f.status().failed);
  assert.equal(f.calls.length, 5);
});

test('logout during a timer does not strand a returning account', async () => {
  const f = fixture();
  await f.load();
  f.switchAccount('');
  await f.tick();
  f.switchAccount('1');
  await f.start();
  await f.tick();
  assert.deepEqual(f.calls, ['first']);
});
