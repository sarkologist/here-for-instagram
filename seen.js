// One key per post in Instagram's localStorage, so marks survive uninstalling
// the extension and tabs can't overwrite each other's whole history.
Sinsta.seenStore = (() => {
  'use strict';

  const PREFIX = 'sinsta-seen:';
  const OLD_KEY = 'sinsta-seen';
  const KEEP_DAYS = 60;
  // Never move the persistent history into a temporary private window.
  const ext = location.protocol === 'https:' && typeof browser === 'object'
    && !browser.extension?.inIncognitoContext && browser.storage?.local;

  let warnedAt = -Infinity;
  function warn(action, error) {
    if (performance.now() - warnedAt < 30000) return;
    warnedAt = performance.now();
    console.warn('Hide seen could not ' + action, error?.name);
    const show = () => Sinsta.toast("Couldn't save seen history. Some changes may be lost on reload.");
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show, { once: true });
  }

  // Keep a failed change in this tab. Retrying later could overwrite a
  // newer decision in another tab.
  function write(key, t) {
    try {
      if (t === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(t));
      return true;
    } catch (error) {
      warn('update seen history', error);
      return false;
    }
  }

  function readList() {
    try { return JSON.parse(localStorage.getItem(OLD_KEY)); }
    catch (error) {
      warn('read the old seen list', error);
      return null;
    }
  }

  const add = async (code, t) => write(PREFIX + code, t);
  // When a copy failed, unmark the original too so it won't come back
  // the next time migration runs.
  const retained = new Set();
  async function remove(code) {
    const key = PREFIX + code;
    if (!write(key)) return false;
    try {
      const list = readList();
      if (list && Object.hasOwn(list, code)) {
        delete list[code];
        if (!write(OLD_KEY, Object.keys(list).length ? JSON.stringify(list) : undefined)) return false;
      }
      if (retained.has(OLD_KEY)) {
        // The old list could not be retired. Record the unmark separately
        // so two tabs never rewrite the whole list over one another.
        await ext.set({ [key]: 0 });
      } else if (retained.has(key)) {
        await ext.remove(key);
        retained.delete(key);
      }
      return true;
    } catch (error) {
      warn('remove an old mark', error);
      return false;
    }
  }
  const recent = (t) => Number.isSafeInteger(t) && t > Date.now() / 1000 - KEEP_DAYS * 86400;

  const pending = new Map();
  async function load() {
    let old = {};
    if (ext) {
      try { old = await ext.get(null); }
      catch (error) { warn('read old marks', error); }
    }

    const seen = new Map();
    const list = readList();
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(PREFIX)) continue;
        const t = Number(localStorage.getItem(key));
        if (recent(t)) seen.set(key.slice(PREFIX.length), t);
        else write(key);
      }
    } catch (error) { warn('read seen history', error); }

    // A mark we couldn't copy still counts this visit. Only retire its
    // source once the timestamp is safe in the page's storage.
    const marks = new Map();
    function collect(code, t) {
      if (pending.has(code) && pending.get(code) === undefined) return;
      if (recent(t) && t > (marks.get(code) || 0)) marks.set(code, t);
    }
    for (const [key, t] of Object.entries(old)) {
      if (key.startsWith(PREFIX)) collect(key.slice(PREFIX.length), t);
    }
    for (const [code, t] of Object.entries(list || {})) collect(code, t);
    for (const [code, t] of Object.entries(old[OLD_KEY] || {})) {
      if (old[PREFIX + code] !== 0) collect(code, t);
    }
    const failed = new Set();
    for (const [code, t] of marks) {
      if (seen.get(code) >= t) continue;
      seen.set(code, t);
      if (!write(PREFIX + code, t)) failed.add(code);
    }

    // The synchronous local read and copies above already include changes
    // heard during ext.get. Queue only changes after that snapshot.
    pending.clear();
    const drop = [];
    for (const key of Object.keys(old)) {
      if (!key.startsWith(PREFIX)) continue;
      if (failed.has(key.slice(PREFIX.length))) retained.add(key);
      else if (old[key] !== 0 || !old[OLD_KEY]) drop.push(key);
    }
    // Keep only failed entries of an old single-key list. Otherwise one
    // failure could resurrect successfully moved marks after an unmark.
    const remaining = (items) => Object.keys(items).filter((code) => failed.has(code));
    if (list) {
      const left = remaining(list).map((code) => [code, marks.get(code)]);
      write(OLD_KEY, left.length ? JSON.stringify(Object.fromEntries(left)) : undefined);
    }
    if (old[OLD_KEY]) {
      const left = remaining(old[OLD_KEY]).filter((code) => old[PREFIX + code] !== 0);
      try {
        if (left.length) {
          const items = Object.fromEntries(left.map((code) => [PREFIX + code, marks.get(code)]));
          await ext.set(items);
          for (const key of Object.keys(items)) retained.add(key);
        }
        drop.push(OLD_KEY);
        for (const key of Object.keys(old)) {
          if (key.startsWith(PREFIX) && old[key] === 0) drop.push(key);
        }
      } catch (error) {
        retained.add(OLD_KEY);
        warn('split old marks', error);
      }
    }
    if (drop.length) {
      try { await ext.remove(drop); }
      catch (error) {
        for (const key of drop) retained.add(key);
        warn('remove old marks', error);
      }
    }
    return seen;
  }

  // Read the current value: this tab may have changed it again before
  // another tab's storage event arrived.
  function onChange(fn) {
    window.addEventListener('storage', (e) => {
      if (!e.key?.startsWith(PREFIX) || e.storageArea !== localStorage) return;
      const t = Number(localStorage.getItem(e.key));
      fn(e.key.slice(PREFIX.length), recent(t) ? t : undefined);
    });
  }

  // Listen before reading. A change can arrive after the snapshot but
  // before settings or migration finish. Apply the last change per post
  // to the snapshot before the first render, then update that map live.
  function watch(removed) {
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

// A second in view qualifies a tile. Scrolling it off the top then counts
// it as seen. Hovering or opening it counts independently in feed.js.
Sinsta.gridSeen = (visible, mark, delay) => {
  'use strict';
  const ready = new WeakSet();
  const timers = new WeakMap();
  const cancel = (tile) => clearTimeout(timers.get(tile));
  const threshold = 0.95;
  function changed(entries) {
    for (const e of entries) {
      const tile = e.target;
      cancel(tile);
      if (e.intersectionRatio >= threshold && visible()) {
        timers.set(tile, setTimeout(() => {
          if (visible()) ready.add(tile);
        }, delay));
      } else if (!e.isIntersecting && ready.has(tile) && e.rootBounds && e.boundingClientRect.bottom <= e.rootBounds.top + 1) {
        ready.delete(tile);
        if (visible()) mark(tile);
      }
    }
  }
  const observe = (root) => new IntersectionObserver(changed, { root, threshold: [0, threshold] });
  return { observe, cancel };
};
