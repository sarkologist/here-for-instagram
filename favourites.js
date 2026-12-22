// Your favourites, as a list kept here. Instagram's web app no longer lists
// them (/api/v1/friendships/feed_favorites/ is gone), but every post in its
// home feeds, and a profile card, says whether its author is one
// (watchFavourites in api.js). So the list is kept from what those say and
// the stars set here, per logged-in account, as account id -> { user id:
// username }. Someone who hasn't posted lately is missing from it until a
// post or card of theirs comes by. Each account's list is started from one
// long page of Favourites (STARTED_KEY: account id -> { posts } asked for,
// once it came, or { triedAt } until then; `true` in 2.2.0, whose page was
// too short to find most favourites: started again).
//
// Their stories, for the stories row on Favourites, are kept here too.
//
// Each tab keeps its own copy, as of when it loaded, and saves only what it
// heard or set itself, into what is stored by then.
Object.assign(Sinsta, (() => {
  'use strict';

  const KEY = 'sinsta-favourites-by-account';
  const STARTED_KEY = 'sinsta-favourites-started';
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
      stored = await read(KEY);
    } catch (_) {
      unreadable = true;
    }
    byAccount = stored;
    useAccount();
    for (const [me, id, username, on] of heard.splice(0)) if (me === account()) set(id, username, on);
    changed();
  }

  // Resolves to whether everything set so far is stored. What isn't is tried
  // again with the next save.
  function save() {
    saving = saving.then(async () => {
      if (unreadable) return false;
      if (!unsaved.length) return true;
      try {
        const stored = await read(KEY);
        const n = unsaved.length;
        for (const [me, id, username] of unsaved.slice(0, n)) {
          const list = stored[me] || (stored[me] = {});
          if (username === null) delete list[id];
          else list[id] = username;
        }
        await write(KEY, stored);
        unsaved.splice(0, n);
        return true;
      } catch (_) {
        return false;
      }
    });
    return saving;
  }

  // What a home feed's post or a profile card said about an account.
  function hear(id, username, on) {
    if (!byAccount) {
      heard.push([account(), id, username, on]);
      return;
    }
    if (useAccount()) changed();
    if ((pinnedUntil.get(id) || 0) > Date.now()) return;
    set(id, username, on);
  }
  Sinsta.watchFavourites(hear);

  // `pin`: set here, by a star or an unfollow.
  function set(id, username, on, pin = false) {
    const me = account();
    if (!me || !byAccount) return;
    const switched = useAccount();
    const mine = byAccount[me] || {};
    // An unfollow takes them out by name, under whatever id the list has.
    if (!on && pin && !(id in mine)) id = Object.keys(mine).find((k) => mine[k] === username) || id;
    if (pin) pinnedUntil.set(id, Date.now() + PIN_MS);
    const was = mine[id];
    if (on ? was === username : was === undefined) {
      if (switched) changed();
      return;
    }
    byAccount[me] = mine;
    unsaved.push([me, id, on ? username : null]);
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
    const got = await Sinsta.fetchReels(want);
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
