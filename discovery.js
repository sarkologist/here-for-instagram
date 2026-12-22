// Instagram's web Following dialog gets one page, then asks for the
// relationships by id. Save the cursor and at most one page between turns.
// Never infer removal from absence, a partial result or users[].is_favorite.
Sinsta.discovery = (() => {
  'use strict';
  const { me, favourites: favs } = Sinsta;
  const storage = typeof browser === 'object' && browser.storage?.local;
  const key = account => 'sinsta-discovery-' + account;
  const read = async id => (storage ? (await storage.get(id))[id] : JSON.parse(localStorage.getItem(id))) || {};
  const hour = 3600000;
  const listeners = new Set();
  const week = 7 * 24 * hour;
  let active, timer, running = false;
  let snapshot = {};

  function publish(account, state) {
    if (account !== me()) return;
    const resumed = snapshot.account === account && snapshot.paused && !state.paused;
    snapshot = { ...state, account };
    if (resumed && active === account) schedule(0);
    for (const fn of listeners) fn();
  }
  async function write(account, state) {
    const id = key(account);
    if (storage) await storage.set({ [id]: state });
    else localStorage.setItem(id, JSON.stringify(state));
    publish(account, state);
  }
  if (storage) browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key(me())]) publish(me(), changes[key(me())].newValue);
  });
  else window.addEventListener('storage', e => {
    if (e.key === key(me())) publish(me(), JSON.parse(e.newValue));
  });

  function pageOf(data, cursor) {
    if (!Array.isArray(data?.users) || typeof data.has_more !== 'boolean') return null;
    const next = data.has_more ? String(data.next_max_id ?? '') : '';
    if (data.has_more && (!next || next === cursor || !data.users.length)) return null;
    const users = {};
    for (const user of data.users) {
      const raw = user?.id || user?.pk_id || user?.pk;
      if (typeof raw === 'number' && !Number.isSafeInteger(raw)) return null;
      const id = String(raw);
      if (!/^\d+$/.test(id) || !user.username || !/^[\w.]+$/.test(user.username)) return null;
      users[id] = user.username;
    }
    return { users, next };
  }

  // Each step uses a single discovery permit. If a list page contains more
  // than twelve accounts, drain it in batches before advancing the cursor.
  async function step(state, opts) {
    if (!state.users) {
      const data = await Sinsta.followingPage(state.cursor, opts);
      const page = pageOf(data, state.cursor);
      if (!page || !opts.current()) return false;
      Object.assign(state, page);
      if (Object.keys(page.users).length) return true;
    }
    const ids = Object.keys(state.users).slice(0, 12);
    if (ids.length) {
      const data = await Sinsta.relationships(ids, opts);
      const rows = data?.friendship_statuses;
      if (!opts.current() || !rows || ids.some(id => typeof rows[id]?.is_feed_favorite !== 'boolean')) return false;
      for (const id of ids) {
        const on = rows[id].is_feed_favorite;
        favs.hear(id, state.users[id], on);
        if (on && !state.found.includes(id)) state.found.push(id);
        delete state.users[id];
      }
      if (!await favs.save()) return false;
      if (!state.verifying) state.checked += ids.length;
    }
    if (Object.keys(state.users).length) return true;
    delete state.users;
    state.cursor = state.next;
    delete state.next;
    // Verify cached stars no longer in Following (e.g. unfollowed elsewhere).
    // This also lets us finish early only on 50 *confirmed* distinct stars.
    const known = favs.entries();
    const full = known.length === favs.limit && known.every(([id]) => state.found.includes(id));
    if (!state.cursor || full) {
      const stale = known.filter(([id]) => /^\d+$/.test(id) && !state.found.includes(id));
      if (!state.verifying && stale.length) {
        state.verifying = true;
        state.users = Object.fromEntries(stale);
      } else {
        state.done = Date.now();
        delete state.found;
        delete state.verifying;
      }
    }
    return true;
  }

  // Hold the account lock for just one request. Closing the tab releases it,
  // and another tab can resume from the last durable checkpoint.
  async function run(account) {
    if (!favs.ids() || document.hidden || Sinsta.heldBack()) return;
    await favs.exclusive(key(account), async () => {
      if (me() !== account) return;
      let state = await read(key(account));
      const now = Date.now();
      if (me() !== account) return;
      if (state.paused || state.after > now || state.done + week > now) return;
      if (!state.started || state.done) state = { started: now, checked: 0, found: [] };
      const opts = {
        background: true, discovery: true,
        current: () => account === me() && !document.hidden && !Sinsta.heldBack() && !snapshot.paused,
        onSend() { opts.sent = true; },
      };
      if (!opts.current()) return;
      const before = structuredClone(state);
      const ok = await step(state, opts);
      if (me() !== account || document.hidden || snapshot.paused) return;
      if (!ok) {
        state = before;
        // Don't retry a bad cursor forever. On a second failed attempt
        // begin a new pass after the cooldown, retaining the known stars.
        if (state.failed && opts.sent) state = {};
        state.failed = !!opts.sent || Sinsta.heldBack();
        state.after = Date.now() + (state.failed ? 6 * hour : 60000);
      } else {
        delete state.failed;
        state.after = Date.now() + 15000;
      }
      // A user can pause in another tab while this request is in flight.
      await favs.withStorage(async () => {
        if (!(await read(key(account))).paused && me() === account) await write(account, state);
      });
    });
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (running) return;
      const account = me();
      if (!account || !active) return;
      running = true;
      try {
        if (active === account) await run(account);
      } catch (_) {
        publish(account, { ...snapshot, failed: true, unavailable: true });
      } finally {
        running = false;
        if (active === me() && !snapshot.paused && !snapshot.unavailable) {
          const next = snapshot.done ? snapshot.done + week : snapshot.after || 0;
          schedule(Math.max(15000, next - Date.now()));
        }
      }
    }, delay);
  }

  async function start(immediate = false) {
    const account = me();
    if (!account || (!immediate && active === account)) return;
    active = account;
    try {
      const state = await read(key(account));
      if (account !== me()) return;
      publish(account, state);
      schedule(immediate ? 0 : 18000); // give the initial feed and stories priority
    } catch (_) { publish(account, { unavailable: true }); }
  }

  async function toggle() {
    const account = me();
    if (!account || snapshot.account !== account) return;
    await favs.withStorage(async () => {
      const state = await read(key(account));
      if (account === me()) await write(account, { ...state, paused: !state.paused });
    });
  }

  return { start, toggle, status: () => snapshot.account === me() ? snapshot : {}, onChange: fn => listeners.add(fn) };
})();
