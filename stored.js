// Each view's first page as it last came, kept in the extension's storage
// for the account, so reopening the tab (or a view's first visit in it)
// draws what is known at once, while the view asks for it again as it would
// anyway (feed.js puts the answer in place: see loadMore). Home's views,
// Explore, Reels and the last few profiles' Posts tabs. Pages whose picture
// addresses have run out (Instagram's are signed for some days), or older
// than MAX_AGE_MS, are left out.
(() => {
  'use strict';

  const KEY = 'sinsta-stored:';
  const MAX_ITEMS = 24;
  const MAX_PROFILES = 6;
  const MAX_AGE_MS = 2 * 86400 * 1000;
  const WRITE_MS = 1000; // writes coalesce
  const VIEWS = /^(following|favorites|algo|explore|reels|profile:[\w.]+)$/;
  const storage = typeof browser === 'object' && browser.storage && browser.storage.local;
  const account = () => (document.cookie.match(/(?:^|; )ds_user_id=(\d+)/) || [])[1] || '';

  let pages = {}; // view -> { at, items }
  let key = '';
  let timer = 0;

  // When the first picture's address stops working (its `oe`, hex seconds).
  const expires = (page) => {
    const t = page.items[0] && page.items[0].thumbs && page.items[0].thumbs[0];
    const oe = t && t.url && (t.url.match(/[?&]oe=([0-9A-Fa-f]+)/) || [])[1];
    return oe ? parseInt(oe, 16) * 1000 : Infinity;
  };
  const usable = (page) => page && Array.isArray(page.items) && page.items.length
    && Date.now() - page.at < MAX_AGE_MS && expires(page) > Date.now() + 3600 * 1000;

  async function load() {
    key = KEY + account();
    let got = null;
    try {
      got = storage ? (await storage.get(key))[key] : JSON.parse(localStorage.getItem(key) || 'null');
    } catch (_) {}
    pages = {};
    for (const [view, page] of Object.entries(got || {})) if (usable(page)) pages[view] = page;
  }

  // Another tab's views, written since this one read them, are kept.
  async function write() {
    timer = 0;
    try {
      const there = storage ? (await storage.get(key))[key] : JSON.parse(localStorage.getItem(key) || 'null');
      for (const [view, page] of Object.entries(there || {})) {
        if (usable(page) && (!pages[view] || pages[view].at < page.at)) pages[view] = page;
      }
      prune();
      if (storage) storage.set({ [key]: pages });
      else localStorage.setItem(key, JSON.stringify(pages));
    } catch (_) {}
  }
  const prune = () => {
    const profiles = Object.keys(pages).filter((v) => v.startsWith('profile:')).sort((a, b) => pages[b].at - pages[a].at);
    for (const v of profiles.slice(MAX_PROFILES)) delete pages[v];
  };

  Sinsta.stored = {
    load,
    // The view's stored posts (a copy), or null.
    get(view) {
      const page = pages[view];
      return usable(page) ? JSON.parse(JSON.stringify(page.items)) : null;
    },
    // The view's first page just came.
    put(view, items) {
      if (!key || !VIEWS.test(view) || !items.length) return;
      pages[view] = { at: Date.now(), items: items.slice(0, MAX_ITEMS) };
      prune();
      if (!timer) timer = setTimeout(write, WRITE_MS);
    },
  };
})();
