// Each view's first page as it last came, kept in the extension's storage
// for the account, so reopening the tab (or a view's first visit in it)
// draws what is known at once, while the view asks for it again as it would
// anyway (feed.js puts the answer in place: see loadMore). Home's views,
// Explore, Reels and the last few profiles' Posts tabs. Pages whose picture
// addresses have run out (Instagram's are signed for some days), or older
// than MAX_AGE_MS, are left out. With Following's and Favourites' pages goes
// how far their first run of seen posts reached (`reach`), so the next
// visit's first page can ask for enough to get past it in one request
// (feed.js's fetchPage) while the stored one shows.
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

  let pages = {}; // view -> { at, items, authors, reach }
  const cardIds = new Map();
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
    cardIds.clear();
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
  const later = () => {
    if (!timer) timer = setTimeout(write, WRITE_MS);
  };
  const prune = () => {
    const profiles = Object.keys(pages).filter((v) => v.startsWith('profile:')).sort((a, b) => pages[b].at - pages[a].at);
    for (const v of profiles.slice(MAX_PROFILES)) delete pages[v];
  };

  Sinsta.stored = {
    load,
    // The view's stored posts (a copy), or null.
    get(view) {
      const page = pages[view];
      if (!usable(page)) return null;
      // Hints for hover only. Keep them out of the live username index:
      // names can change hands between saving a page and reopening it.
      for (const [name, id] of Object.entries(page.authors || {})) {
        if (typeof id === 'string') cardIds.set(name, id);
      }
      return JSON.parse(JSON.stringify(page.items));
    },
    cardId: name => key === KEY + account() ? cardIds.get(name) : undefined,
    // A stored post, `was`, come again as `it`: all of it new but its
    // pictures, which are showing. Its videos' addresses are the new ones, as
    // the stored ones may have run out.
    renew(was, it) {
      const { slides, thumbs } = was;
      if (slides.length === it.slides.length) {
        slides.forEach((s, i) => {
          const { video, videos } = it.slides[i];
          if (video && s.isVideo) Object.assign(s, { video, videos });
        });
      }
      return Object.assign(was, { ...it, slides, thumbs, video: slides[0].video });
    },
    // The view's first page just came.
    put(view, items) {
      if (!key || !VIEWS.test(view) || !items.length) return;
      const first = items.slice(0, MAX_ITEMS);
      const authors = Object.fromEntries(first.flatMap(it => [it, ...(it.coauthors || [])])
        .map(u => [u.username, Sinsta.userIds.get(u.username)]).filter(([, id]) => id));
      pages[view] = { at: Date.now(), items: first, authors, reach: (pages[view] && pages[view].reach) || 0 };
      prune();
      later();
    },
    // How many posts from the top the view's feed took last time to get
    // past its first run of seen posts (see reached), or 0.
    reach: (view) => (usable(pages[view]) && pages[view].reach) || 0,
    // What's loaded of the view's feed, from its top: how many posts it
    // takes to get past its first run of `min` or more seen ones (any newer
    // ones above it, the run, up to the first post after it not seen), or 0
    // without one. `seen(it)` says whether a post was seen; null passes over
    // one that isn't in the view. Kept with the view's stored page.
    reached(view, items, seen, min) {
      const page = pages[view];
      if (!page) return;
      let reach = 0;
      let run = 0;
      for (let i = 0; i < items.length && !reach; i++) {
        const s = seen(items[i]);
        if (s) run++;
        else if (s === null) continue;
        else if (run >= min) reach = i;
        else run = 0;
      }
      if (!reach && run >= min) reach = items.length; // (it goes on past what's loaded)
      if (page.reach === reach) return;
      page.reach = reach;
      later();
    },
  };
})();
