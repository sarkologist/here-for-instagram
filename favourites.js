// Your favourites, as a list kept here. Instagram's web app no longer lists
// them (/api/v1/friendships/feed_favorites/ is gone), but every post in its
// home feeds, and a profile card, says whether its author is one
// (watchFavourites in api.js). So the list is kept from what those say and
// the stars set here, per logged-in account, as account id -> { user id:
// username }. Someone who hasn't posted lately is missing from it until a
// post or card of theirs comes by. Each account's list is started from a page
// of Favourites, once (STARTED_KEY: account id -> true).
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
  const BACKGROUND = { background: true };
  const storage = typeof browser === 'object' && browser.storage && browser.storage.local;
  const account = () => (document.cookie.match(/(?:^|; )ds_user_id=(\d+)/) || [])[1] || '';

  const ids = new Set(); // the logged-in account's favourites, by user id
  const names = new Set(); // and by username
  const removed = new Set(); // usernames taken out since the page loaded
  let byAccount = null; // null until loaded
  let started = {}; // accounts whose list a page of Favourites has started
  let unreadable = false; // storage failed to load: saving would wipe it
  const heard = []; // [id, username, on] heard before that
  // A star set here outranks what responses already on their way say.
  const pinnedUntil = new Map(); // user id -> ms
  const listeners = [];
  let queued = false;
  let starting = false;

  async function load() {
    let stored = {};
    try {
      const got = storage ? await storage.get([KEY, STARTED_KEY]) : {
        [KEY]: JSON.parse(localStorage.getItem(KEY) || 'null'),
        [STARTED_KEY]: JSON.parse(localStorage.getItem(STARTED_KEY) || 'null'),
      };
      stored = got[KEY] || {};
      started = got[STARTED_KEY] || {};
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
    if (unreadable) return;
    try {
      if (storage) storage.set({ [KEY]: byAccount, [STARTED_KEY]: started });
      else {
        localStorage.setItem(KEY, JSON.stringify(byAccount));
        localStorage.setItem(STARTED_KEY, JSON.stringify(started));
      }
    } catch (_) {}
  }

  // What a home feed's post (`from` its variant) or a profile card said
  // about an account.
  function hear(id, username, on, from) {
    if (!byAccount) {
      heard.push([id, username, on, from]);
      return;
    }
    if (from === 'favorites' && account() && !started[account()]) {
      started[account()] = true;
      changed();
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

  // An account whose list was never started: one page of Favourites, asked
  // for in the background a little after Following or Favourites opens
  // (Favourites may load that page itself meanwhile), once a page load
  // whatever the answer, and not once Instagram has pushed back. Its posts
  // mark the list started (hear), favourites or not.
  function start() {
    if (starting || !byAccount || !account() || started[account()]) return;
    starting = true;
    setTimeout(async () => {
      const me = account();
      if (!me || started[me] || !Sinsta.allowBackground(1)) return;
      const got = await Sinsta.feedPage('favorites', null, 12, BACKGROUND);
      if (!got || started[me]) return;
      started[me] = true; // no posts: started all the same
      changed();
    }, START_DELAY);
  }

  load();

  return {
    favourites: {
      ids: () => (byAccount ? ids : null),
      names,
      removed,
      set,
      start,
      // Called after each run of changes; and soon, if the list is loaded
      // already.
      onChange(fn) {
        listeners.push(fn);
        if (byAccount) setTimeout(fn);
      },
    },
  };
})());
