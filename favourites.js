// Your favourites, as a list kept here. Instagram's web app no longer lists
// them (/api/v1/friendships/feed_favorites/ is gone), but every post in its
// home feeds, and a profile card, says whether its author is one
// (watchFavourites in api.js). These, discovery.js and local stars update
// the same list, kept as account id -> { user id: username }.
// Each account's list is started from one
// long page of Favourites (STARTED_KEY: account id -> { posts } asked for,
// once it came, or { triedAt } until then; `true` in 2.2.0, whose page was
// too short to find most favourites: started again).
//
// Their stories, for the stories row on Favourites, are kept here too.
//
// Tabs share updates and serialize their writes, saving only local changes.
Object.assign(Sinsta, (() => {
  'use strict';

  const KEY = 'sinsta-favourites-by-account';
  const STARTED_KEY = 'sinsta-favourites-started';
  const PENDING = 'sinsta-pending-favourites';
  let pending = {};
  const edits = [];
  const POSTS = 'sinsta-favourite-posts';
  const limit = 50;
  const PIN_MS = 2 * 60000;
  const START_DELAY = 3000;
  const START_POSTS = 150; // Instagram gives a first page this long in one request, in about 10 s
  const START_RETRY = 6 * 3600000;
  const REELS_TTL = 5 * 60000;
  const storage = typeof browser === 'object' && browser.storage && browser.storage.local;
  const account = () => (document.cookie.match(/(?:^|; )ds_user_id=(\d+)/) || [])[1] || '';

  const ids = new Set(); // the logged-in account's favourites, by user id
  const names = new Set(); // and by username
  const removed = new Set(); // usernames taken out since the page loaded
  let posts = {}; // account -> favourite id -> latest home feed post time (seconds)
  const pendingPosts = [];
  let byAccount = null; // null until loaded
  let current = null; // the account ids, names, removed and reels belong to
  const unsaved = []; // [account id, user id, username or null] set since the last save
  let saving = Promise.resolve();
  let unreadable = false; // storage failed to load: saving would wipe it
  const heard = []; // [account id, id, username, on] heard before it loaded
  // A star set here outranks what responses already on their way say.
  const pinnedUntil = new Map(); // user id -> ms
  const listeners = [];
  let queued = false;
  let starting = ''; // account whose start was asked for

  const read = async (key) => (storage ? (await storage.get(key))[key] : JSON.parse(localStorage.getItem(key) || 'null')) || {};
  const write = async (key, value) => (storage ? storage.set({ [key]: value }) : localStorage.setItem(key, JSON.stringify(value)));

  // The logged-in account changed: drop what belonged to the last one.
  function useAccount() {
    const me = account();
    if (!byAccount || me === current) return false;
    current = me;
    ids.clear();
    names.clear();
    removed.clear();
    pinnedUntil.clear();
    reels = null;
    reelsAt = 0;
    asked = new Set();
    for (const [id, username] of Object.entries(byAccount[me] || {})) {
      ids.add(id);
      names.add(username);
    }
    return true;
  }

  function sync() {
    if (useAccount()) changed();
  }

  async function load() {
    let stored = {};
    try {
      posts = await read(POSTS);
      stored = await read(KEY);
      pending = await read(PENDING);
    } catch (_) {
      unreadable = true;
    }
    byAccount = stored;
    useAccount();
    for (const [me, ...args] of heard.splice(0)) if (me === account()) hear(...args);
    changed();
  }

  // Keep the lock in the extension, independent of the page and its origin.
  // The ordinary-page test harness uses Web Locks instead of Firefox ports.
  async function exclusive(name, work) {
    if (!storage || !browser.runtime) {
      return navigator.locks.request(name, { ifAvailable: name.startsWith('sinsta-discovery-') }, lock => lock && work());
    }
    const port = browser.runtime.connect({ name });
    try {
      const granted = await new Promise((resolve, reject) => {
        port.onMessage.addListener(resolve);
        port.onDisconnect.addListener(() => reject(new Error('Lost background connection')));
      });
      if (granted) return await work();
    } finally { port.disconnect(); }
  }

  const withStorage = work => exclusive(KEY, work);

  // Keep the latest attempt first. A failed profile lookup leaves only a
  // username until the user chooses Add again.
  function applyEdit(data, [me, id, user, add]) {
    const rows = data[me] || [];
    data[me] = rows.filter(([key, name]) => !(id && key === id) && name !== user);
    if (add) data[me].unshift([id, user]);
  }

  function editPending(id, user, add) {
    const me = account();
    if (!me || !byAccount || (add && (ids.has(id) || names.has(user)))) return;
    const edit = [me, id, user, add];
    applyEdit(pending, edit);
    edits.push(edit);
    changed();
    return save();
  }

  // Resolves to whether everything set so far is stored. What isn't is tried
  // again with the next save.
  function save() {
    saving = saving.then(async () => {
      if (unreadable) return false;
      if (!unsaved.length && !pendingPosts.length && !edits.length) return true;
      try {
        return await withStorage(persist);
      } catch (_) { return false; }
    });
    return saving;
  }

  // A single writer across tabs. Merge only changes from this tab and
  // retain the newest observed post, even if an older page arrived later.
  async function persist() {
    if (unsaved.length) {
      const stored = await read(KEY);
      const n = unsaved.length;
      for (const [me, id, username] of unsaved.slice(0, n)) {
        const list = stored[me] || (stored[me] = {});
        if (username === null) delete list[id];
        else list[id] = username;
      }
      await write(KEY, stored);
      unsaved.splice(0, n);
    }
    if (edits.length) {
      const data = await read(PENDING);
      const n = edits.length;
      for (const edit of edits) applyEdit(data, edit);
      await write(PENDING, data);
      edits.splice(0, n);
    }
    if (pendingPosts.length) {
      const latest = await read(POSTS);
      const n = pendingPosts.length;
      for (const [me, id, time] of pendingPosts) {
        const mine = latest[me] ||= {};
        mine[id] = Math.max(mine[id] || 0, time);
      }
      await write(POSTS, latest);
      pendingPosts.splice(0, n);
    }
    return true;
  }

  function receive(key, data) {
    if (!byAccount || !data) return;
    const me = account();
    if (key === PENDING) {
      pending = data;
      for (const edit of edits) applyEdit(pending, edit);
      changed();
    } else if (key === POSTS) {
      const mine = posts[me] ||= {};
      for (const [id, time] of Object.entries(data[me] || {})) mine[id] = Math.max(mine[id] || 0, time);
      changed();
    } else if (key === KEY) {
      if (useAccount()) changed();
      const incoming = data[me] || {};
      const pending = new Set(unsaved.filter(([a]) => a === me).map(([, id]) => id));
      for (const id of new Set([...ids, ...Object.keys(incoming)])) {
        if (pending.has(id) || incoming[id] === byAccount[me]?.[id]) continue;
        set(id, incoming[id], !!incoming[id], true, true);
      }
      for (const a of Object.keys(data)) if (a !== me) byAccount[a] = data[a];
    }
  }
  if (storage) browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of [KEY, POSTS, PENDING]) if (changes[key]) receive(key, changes[key].newValue);
  });
  else window.addEventListener('storage', e => {
    if (e.key === KEY || e.key === POSTS || e.key === PENDING) receive(e.key, JSON.parse(e.newValue));
  });

  // What a home feed's post or a profile card said about an account.
  function hear(id, username, on, time) {
    if (!byAccount) {
      heard.push([account(), id, username, on, time]);
      return;
    }
    if (useAccount()) changed();
    if (on && current && Number.isFinite(time) && time > (posts[current]?.[id] || 0)) {
      (posts[current] ||= {})[id] = time;
      pendingPosts.push([current, id, time]);
      changed();
    }
    if ((pinnedUntil.get(id) || 0) > Date.now()) return;
    set(id, username, on);
  }
  Sinsta.watchFavourites(hear);

  // `pin`: set here, by a star or an unfollow.
  function set(id, username, on, pin = false, remote = false) {
    const me = account();
    if (!me || !byAccount) return;
    const switched = useAccount();
    const mine = byAccount[me] || {};
    // An unfollow takes them out by name, under whatever id the list has.
    if (!on && pin && !remote && !(id in mine)) id = Object.keys(mine).find((k) => mine[k] === username) || id;
    if (pin) pinnedUntil.set(id, Date.now() + PIN_MS);
    if (on && pending[me]?.some(([key, name]) => key === id || name === username)) {
      editPending(id, username, false);
    }
    const was = mine[id];
    if (on ? was === username : was === undefined) {
      if (switched) changed();
      return;
    }
    byAccount[me] = mine;
    if (!remote) unsaved.push([me, id, on ? username : null]);
    if (on) {
      if (was !== undefined) names.delete(was); // renamed
      mine[id] = username;
      ids.add(id);
      names.add(username);
      removed.delete(username);
    } else {
      delete mine[id];
      ids.delete(id);
      names.delete(was);
      removed.add(was);
    }
    changed();
  }

  // Both the card star and the profile's Following menu carry an unsuccessful
  // add into Manage, even when we don't yet know all 50 favourites.
  async function change(user, want, knownId) {
    const me = account();
    const id = knownId || await Sinsta.lookUpId(user);
    if (!me || account() !== me) return null;
    // A lookup can reveal a renamed favourite. Reserve true for a confirmed add.
    if (id && ids.has(id) === want) return want ? undefined : false;
    const now = id && (!want || ids.size < limit) ? await Sinsta.setFavourite(id, want) : null;
    if (account() !== me) return null;
    if (now === want) set(id, user, now, true);
    else if (want) {
      editPending(id, user, true);
      Sinsta.manageFavourites();
    }
    return now;
  }

  // Instagram's SVG titles are part of textContent. Match the rendered
  // labels instead, including when the click lands on the star itself.
  const adding = new Set(), confirmed = new WeakMap();
  window.addEventListener('click', async e => {
    if (!e.isTrusted || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const menu = e.target.closest('[role="dialog"], [aria-modal="true"], dialog');
    if (!menu || !byAccount || !current || current !== account()) return;
    const user = location.pathname.match(/^\/([\w.]+)(?:\/(?:reels|tagged|reposts))?\/?$/)?.[1];
    if (!user) return;
    let row = e.target;
    while (row && row !== menu && !/^Add to favou?rites$/i.test(row.innerText?.trim())) row = row.parentElement;
    if (!row || row === menu || !menu.innerText.includes('Unfollow')) return;
    const title = menu.innerText.trim().replace(/^Close\s+/i, '').split('\n')[0].trim();
    if (title.toLowerCase() !== user.toLowerCase()) return;
    const key = current + ':' + title;
    const already = confirmed.get(menu) === key && names.has(title);
    // A native removal can leave our list stale. If Instagram offers Add
    // for a favourite we still have, let it handle the discrepancy.
    if (!already && (names.has(title) || ids.has(Sinsta.userIds.get(title)))) {
      Sinsta.toast(`@${title} is already in your local Favourites. Instagram is handling this add.`);
      return;
    }
    const close = menu.querySelector('[aria-label="Close" i], [title="Close" i]')?.closest('button, [role="button"], [tabindex]');
    e.preventDefault();
    e.stopImmediatePropagation();
    if (already) return Sinsta.toast(`@${title} is already in Favourites.`);
    if (adding.has(key)) return;
    adding.add(key);
    try {
      const result = change(title, true);
      if (close && menu.contains(close) && !close.contains(row)) close.click();
      const now = await result;
      if (now === true) {
        confirmed.set(menu, key);
        Sinsta.toast(`Added @${title} to Favourites.`);
      } else if (now === undefined) Sinsta.toast(`@${title} is already in your local Favourites.`);
    } finally {
      adding.delete(key);
    }
  }, true);

  // Once for a run of changes (a page of posts brings many).
  function changed() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      save();
      for (const fn of listeners) fn();
    });
  }

  // An account whose list was never started: one long page of Favourites,
  // asked for in the background a little after Following or Favourites opens,
  // at most once a page load, and not once Instagram has pushed back. The try
  // is noted before asking, so that a page that fails, or is left before it
  // came, isn't asked for again at every load.
  function start() {
    const me = account();
    if (!byAccount || unreadable || !me || starting === me) return;
    starting = me;
    setTimeout(async () => {
      if (account() !== me || !Sinsta.allowBackground(1)) return;
      // Read again each time: another tab may have started it.
      const note = async (value) => write(STARTED_KEY, { ...await read(STARTED_KEY), [me]: value });
      try {
        const was = (await read(STARTED_KEY))[me] || {};
        if (was.posts >= START_POSTS || Date.now() - (was.triedAt || 0) < START_RETRY) return;
        await note({ triedAt: Date.now() });
        // Its posts say who is a favourite (hear); none, and it's started all
        // the same.
        let sent = false;
        const got = await Sinsta.feedPage('favorites', null, START_POSTS, { background: true, discovery: true, onSend: () => { sent = true; } });
        if (!sent) await note(was); // no try after all (too busy, say)
        else if (got && account() === me && await save()) await note({ posts: START_POSTS });
      } catch (_) {} // storage failed: not asked for, as it couldn't be noted
    }, START_DELAY);
  }

  // Instagram's stories tray is ranked and cut off at 120 accounts, so it can
  // miss favourites entirely. Ask for every favourite's stories directly: all
  // of them every REELS_TTL, and in between only those of favourites heard of
  // since; none once Instagram has pushed back (the row falls back to the
  // tray). Resolves to whether it asked.
  let reels = null; // null until they first came
  let reelsAt = 0;
  let reelsBusy = false;
  let asked = new Set(); // user ids
  async function loadReels() {
    if (!byAccount || reelsBusy) return false;
    if (useAccount()) changed();
    const me = account();
    const all = Date.now() - reelsAt >= REELS_TTL;
    const want = [...ids].filter((id) => all || !asked.has(id));
    if (!want.length || Sinsta.heldBack()) return false;
    reelsBusy = true;
    const got = await Sinsta.fetchReels(want, { purpose: 'favourites' });
    reelsBusy = false;
    if (account() !== me) return false;
    if (all) reelsAt = Date.now();
    asked = new Set(all ? want : [...asked, ...want]); // failed or not: not again before REELS_TTL
    if (got) reels = all ? got : [...(reels || []), ...got];
    return true;
  }

  load();

  return {
    favourites: {
      limit, hear, save, exclusive, withStorage,
      editPending, change,
      pending: () => (pending[account()] || []).filter(([id, user]) => !ids.has(id) && !names.has(user)),
      entries: () => Object.entries(byAccount?.[account()] || {}),
      lastPost: id => posts[account()]?.[id] || 0,
      ids: () => (byAccount ? ids : null),
      names,
      removed,
      set,
      start,
      reels: () => reels || [],
      loadReels,
      sync,
      // Called after each run of changes; and soon, if the list is loaded
      // already.
      onChange(fn) {
        listeners.push(fn);
        if (byAccount) setTimeout(fn);
      },
    },
  };
})());
