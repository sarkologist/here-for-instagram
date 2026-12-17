// The posts you've seen, kept one storage key per post ('sinsta-seen:' +
// code -> unix seconds), so that marking or unmarking a post writes that post
// alone: tabs open side by side can't undo each other's marks, as they did
// when each tab saved its own copy of the whole list. A tab hears the others'
// marks as they're made (onChange). Marks older than KEEP_DAYS are dropped on
// load. The whole list kept under one key, as before, is split up once.
Sinsta.seenStore = (() => {
  'use strict';

  const PREFIX = 'sinsta-seen:';
  const OLD_KEY = 'sinsta-seen';
  const KEEP_DAYS = 60;
  const ext = typeof browser === 'object' && browser.storage && browser.storage.local ? browser.storage : null;
  // Outside an extension (the tests), the page's localStorage, whose storage
  // event tells the other tabs.
  const local = {
    get: () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(PREFIX) || k === OLD_KEY)
      .map((k) => [k, JSON.parse(localStorage.getItem(k))])),
    set: (items) => { for (const [k, v] of Object.entries(items)) localStorage.setItem(k, JSON.stringify(v)); },
    remove: (keys) => { for (const k of [].concat(keys)) localStorage.removeItem(k); },
  };
  const store = ext ? ext.local : local;
  // Keep the change in this tab. Retrying later could overwrite a newer
  // decision in another tab. Report the operation without logging post IDs.
  let warnedAt = -Infinity;
  async function tryTo(f, action) {
    try {
      await f();
      return true;
    } catch (error) {
      if (action && performance.now() - warnedAt >= 30000) {
        warnedAt = performance.now();
        console.warn('Hide seen could not ' + action, error?.name);
        Sinsta.toast("Couldn't save seen history. Some changes may be lost on reload.");
      }
      return false;
    }
  }

  // Map code -> unix seconds; empty if storage can't be read.
  async function load() {
    let all = {};
    try {
      all = await store.get(null);
    } catch (_) {}
    const cutoff = Date.now() / 1000 - KEEP_DAYS * 86400;
    const seen = new Map();
    const stale = [];
    for (const [k, t] of Object.entries(all)) {
      if (!k.startsWith(PREFIX)) continue;
      if (t > cutoff) seen.set(k.slice(PREFIX.length), t);
      else stale.push(k);
    }
    const split = {};
    for (const [code, t] of Object.entries((all[OLD_KEY] && typeof all[OLD_KEY] === 'object') ? all[OLD_KEY] : {})) {
      if (t > cutoff && !seen.has(code)) {
        seen.set(code, t);
        split[PREFIX + code] = t;
      }
    }
    // The old list goes once its marks are stored the new way, not before.
    const moved = !Object.keys(split).length || await tryTo(() => store.set(split));
    if (OLD_KEY in all && moved) stale.push(OLD_KEY);
    if (stale.length) tryTo(() => store.remove(stale));
    return seen;
  }

  const add = (code, t) => tryTo(() => store.set({ [PREFIX + code]: t }), 'mark a post as seen');
  const remove = (code) => tryTo(() => store.remove(PREFIX + code), 'remove a seen mark');

  // fn(code, unix seconds, or undefined when unmarked), for every mark made or
  // taken off, in this tab too in an extension.
  function onChange(fn) {
    const hear = (key, value) => {
      if (key && key.startsWith(PREFIX)) fn(key.slice(PREFIX.length), value === null ? undefined : value);
    };
    if (ext) {
      ext.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        for (const [k, c] of Object.entries(changes)) hear(k, c.newValue);
      });
    } else {
      window.addEventListener('storage', (e) => {
        if (e.storageArea === localStorage) hear(e.key, e.newValue === null ? null : JSON.parse(e.newValue));
      });
    }
  }

  // Listen before reading. A change can arrive after the snapshot but
  // before settings or migration finish. Apply the last change per post
  // to the snapshot before the first render, then update that map live.
  function watch(removed) {
    const pending = new Map();
    let seen;
    onChange((id, t) => {
      if (!seen) pending.set(id, t);
      else if (t !== undefined) seen.set(id, t);
      else if (seen.delete(id)) removed();
    });
    return (snapshot) => {
      seen = snapshot;
      for (const [id, t] of pending) {
        if (t === undefined) seen.delete(id);
        else seen.set(id, t);
      }
      pending.clear();
      return seen;
    };
  }

  return { load, add, remove, watch };
})();
