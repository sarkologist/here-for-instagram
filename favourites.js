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
// Unlike the seen posts (seen.js), each tab keeps its own copy and saves it
// whole: a star set in another tab meanwhile can be lost, until a post says
// so again.
Object.assign(Sinsta, (() => {
  'use strict';

  const KEY = 'sinsta-favourites-by-account';
  const STARTED_KEY = 'sinsta-favourites-started';
  const PIN_MS = 2 * 60000;
  const START_DELAY = 3000;
  const START_POSTS = 150; // Instagram gives a first page this long in one request, in about 10 s
  const START_RETRY = 6 * 3600000;
  const REELS_TTL = 5 * 60000;
  const BACKGROUND = { background: true };
  const storage = typeof browser === 'object' && browser.storage && browser.storage.local;
  const account = () => (document.cookie.match(/(?:^|; )ds_user_id=(\d+)/) || [])[1] || '';

  const ids = new Set(); // the logged-in account's favourites, by user id
  const names = new Set(); // and by username
  const removed = new Set(); // usernames taken out since the page loaded
  let byAccount = null; // null until loaded
  let unreadable = false; // storage failed to load: saving would wipe it
  const heard = []; // [id, username, on] heard before it loaded
  // A star set here outranks what responses already on their way say.
  const pinnedUntil = new Map(); // user id -> ms
  const listeners = [];
  let queued = false;
  let starting = false;

  const read = async (key) => (storage ? (await storage.get(key))[key] : JSON.parse(localStorage.getItem(key) || 'null')) || {};
  const write = async (key, value) => (storage ? storage.set({ [key]: value }) : localStorage.setItem(key, JSON.stringify(value)));

  async function load() {
    let stored = {};
    try {
      stored = await read(KEY);
    } catch (_) {
      unreadable = true;
    }
    byAccount = stored;
    for (const [id, username] of Object.entries(stored[account()] || {})) {
      ids.add(id);
      names.add(username);
    }
    for (const h of heard.splice(0)) hear(...h);
    changed();
  }

  function save() {
    if (!unreadable) write(KEY, byAccount).catch(() => {});
  }

  // What a home feed's post or a profile card said about an account.
  function hear(id, username, on) {
    if (!byAccount) {
      heard.push([id, username, on]);
      return;
    }
    if ((pinnedUntil.get(id) || 0) > Date.now()) return;
    set(id, username, on);
  }
  Sinsta.watchFavourites(hear);

  // `pin`: set here, by a star or an unfollow.
  function set(id, username, on, pin = false) {
    const me = account();
    if (!me || !byAccount) return;
    const mine = byAccount[me] || {};
    // An unfollow takes them out by name, under whatever id the list has.
    if (!on && pin && !(id in mine)) id = Object.keys(mine).find((k) => mine[k] === username) || id;
    if (pin) pinnedUntil.set(id, Date.now() + PIN_MS);
    const was = mine[id];
    if (on ? was === username : was === undefined) return;
    byAccount[me] = mine;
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
    if (starting || !byAccount || !account()) return;
    starting = true;
    setTimeout(async () => {
      const me = account();
      if (!me || !Sinsta.allowBackground(1)) return;
      // Read again each time: another tab may have started it.
      const note = async (value) => write(STARTED_KEY, { ...await read(STARTED_KEY), [me]: value });
      try {
        const was = (await read(STARTED_KEY))[me] || {};
        if (was.posts >= START_POSTS || Date.now() - (was.triedAt || 0) < START_RETRY) return;
        await note({ triedAt: Date.now() });
        // Its posts say who is a favourite (hear); none, and it's started all
        // the same.
        if (await Sinsta.feedPage('favorites', null, START_POSTS, BACKGROUND)) await note({ posts: START_POSTS });
      } catch (_) {} // storage failed: not asked for, as it couldn't be noted
    }, START_DELAY);
  }

  // Instagram's stories tray is ranked and cut off at 120 accounts, so it can
  // miss favourites entirely. Ask for every favourite's stories directly: all
  // of them every REELS_TTL, and in between only those of favourites heard of
  // since. Resolves to whether it asked.
  let reels = null; // null until they first came
  let reelsAt = 0;
  let reelsBusy = false;
  let asked = new Set(); // user ids
  async function loadReels() {
    if (!byAccount || reelsBusy) return false;
    const all = Date.now() - reelsAt >= REELS_TTL;
    const want = [...ids].filter((id) => all || !asked.has(id));
    if (!want.length || (!all && Sinsta.heldBack())) return false;
    reelsBusy = true;
    const got = await Sinsta.fetchReels(want);
    reelsBusy = false;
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
      // Called after each run of changes; and soon, if the list is loaded
      // already.
      onChange(fn) {
        listeners.push(fn);
        if (byAccount) setTimeout(fn);
      },
    },
  };
})());
