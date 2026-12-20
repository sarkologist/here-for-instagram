// The views feed.js draws, by name: what each is of, the address it's at, and
// the tab's title for it. Home's are 'following', 'favorites' and 'algo',
// beside 'reels' and 'explore'. A profile's Posts tab is
// 'profile:<username>', its others 'profile:<username>/<tab>' (reels,
// reposts, tagged); search results 'search:<query>'; your saved posts
// 'saved:', a collection of them 'saved:<id>'; a post's own page
// 'post:<code>'.
Sinsta.views = (() => {
  'use strict';

  const { nav } = Sinsta;

  const isProfile = (view) => !!view && view.startsWith('profile:');
  // A profile view's account and tab ('' for Posts).
  const profileOf = (view) => {
    const [user, tab = ''] = view.slice('profile:'.length).split('/');
    return { user, tab };
  };
  const isSearch = (view) => !!view && view.startsWith('search:');
  const isSaved = (view) => !!view && view.startsWith('saved:');
  // A saved view's collection, by id ('' for all your saved posts).
  const collectionOf = (view) => view.slice('saved:'.length);
  // Whether a saved view still has the post: not once it's unsaved, or taken
  // out of that collection.
  const savedIn = (view, it) => it.saved && (!collectionOf(view) || it.inCollections.includes(collectionOf(view)));
  // Whether a change (see savesChanged in feed.js) puts the post in the view
  // or takes it out. (What's no longer saved is in no collection either.)
  const concerns = (view, { on, id }) => id === collectionOf(view) || !(id || on);
  // The view's post with the change made, put on top if it's one that comes
  // into the view; undefined if it has none.
  function applyTo(view, items, change) {
    const { pk, on, id } = change;
    let it = items.find((i) => i.pk === pk);
    if (!it && on && concerns(view, change)) items.unshift(it = { ...change.it, saved: true });
    if (!it) return undefined;
    const rest = (it.inCollections || []).filter((c) => c !== id);
    if (id) it.inCollections = on ? [...rest, id] : rest;
    else Object.assign(it, { saved: on, inCollections: on ? rest : [] });
    return it;
  }
  // A saved view's first page come again. What was loaded past it stays after
  // it, and goes on from where it was, so the reader's place in a long list
  // does too: if the page ends at a post that hasn't moved, with all that was
  // before that one in it. Else the page stands alone. Those taken out here
  // stay too, after the post they were after: they don't show, but are in
  // their place if they're put back. So do those put in here that it doesn't
  // have: since it was asked for, or further down.
  function savedAgain(view, f, page) {
    const { after } = f.resume;
    f.resume = null;
    const changed = new Map(f.log.splice(0, f.sent).filter((c) => concerns(view, c)).map((c) => [c.pk, c.on]));
    const since = new Set(f.log.filter((c) => c.on && concerns(view, c)).map((c) => c.pk));
    const came = new Set(page.items.map((it) => it.pk));
    const ours = (it) => !came.has(it.pk) && (changed.has(it.pk) || since.has(it.pk) || !savedIn(view, it));
    const missing = (it) => !came.has(it.pk) && !ours(it);
    const last = page.after && page.items.at(-1);
    const at = last && !changed.has(last.pk) ? f.items.findIndex((it) => it.pk === last.pk) : -1;
    const rest = f.items.slice(at + 1).filter(missing);
    const alone = at < 0 || !rest.length || f.items.slice(0, at).some(missing);
    const items = alone ? [...page.items] : [...page.items, ...rest];
    f.items.forEach((it, i) => {
      if (!ours(it)) return;
      const before = f.items.slice(0, i).findLast((b) => items.some((x) => x.pk === b.pk));
      items.splice(before ? items.findIndex((x) => x.pk === before.pk) + 1 : 0, 0, it);
    });
    for (const c of f.log) applyTo(view, items, c); // (made since it was asked for)
    return { items, after: alone ? page.after : after };
  }
  // Whether a view draws in Instagram's page at all (see isInline).
  const isInlineKind = (view) => isProfile(view) || isSearch(view) || isSaved(view);
  // A profile's grid, search results' and saved posts' sit in Instagram's
  // page, which scrolls, rather than over it. A profile's list takes the
  // surface instead, as Home's does.
  const isInline = (view, layout) => isInlineKind(view) && !(isProfile(view) && layout === 'list');
  // A post's own page: that post alone, as a list, opened in the player
  // (and left when it closes).
  const isPost = (view) => !!view && view.startsWith('post:');
  // Filtering checks every post. Read the account cookie once per batch.
  let account;
  function signedInId() {
    if (account === undefined) {
      account = Sinsta.me();
      queueMicrotask(() => { account = undefined; });
    }
    return account;
  }

  // Whether seen posts count there (marked, dimmed, left out by Hide seen):
  // not in Reels, among saved posts or on your own profile.
  function tracksSeen(view) {
    if (!isProfile(view)) return view !== 'reels' && !isSaved(view);
    const { user } = profileOf(view);
    // The menu can identify you before a cached grid's posts arrive.
    const id = Sinsta.userIds.get(user);
    const me = id && signedInId();
    return me ? id !== me : user.toLowerCase() !== Sinsta.menuUsername;
  }
  // Profiles share one column count, but for their Reels tabs, which share
  // another; searches share one too, as do saved posts and collections.
  const colsKey = (view) => (isProfile(view) ? (profileOf(view).tab === 'reels' ? 'profile-reels' : 'profile')
    : isSearch(view) ? 'search' : isSaved(view) ? 'saved' : view);

  const isReels = (view) => view === 'reels' || colsKey(view) === 'profile-reels';
  function shape(it, view, grid, mosaic) {
    const { w, h } = it.slides[0];
    if (grid && mosaic) return Math.max(9 / 16, w / h);
    if (isReels(view)) return 9 / 16;
    return Math.min(1.91, Math.max(it.kind === 'reel' && !grid ? 9 / 16 : 0.8, w / h));
  }

  // A post's or reel's own page (/p/<code>/, /reel/<code>/, /tv/<code>/,
  // also under its author's name): its code.
  const postCode = (pathname) => (pathname.match(/^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]+)\/?$/) || [])[1] || null;

  const PROFILE_PATH = /^\/([\w.]+)(?:\/(reels|reposts|tagged))?\/?$/;
  // Instagram's pages at a single name that aren't profiles.
  const NOT_PROFILES = new Set(['about', 'accounts', 'challenge', 'developer', 'direct', 'emails', 'explore', 'legal', 'notifications', 'reels', 'stories', 'web']);

  // Your saved posts (/<you>/saved/all-posts/), or a collection of them
  // (/<you>/saved/<name>/<id>/). Not /<you>/saved/, which lists the
  // collections, nor your saved audio.
  const SAVED_PATH = /^\/[\w.]+\/saved\/(?:all-posts|[^/]+\/(\d+))\/?$/;

  // The profile an address is, before Instagram's page shows it is one (by
  // its tab; see at).
  function comingProfile() {
    const [, user, tab] = nav.here().pathname.match(PROFILE_PATH) || [];
    return user && !NOT_PROFILES.has(user) ? `profile:${user}${tab ? `/${tab}` : ''}` : null;
  }

  // The view the page is on, from the address (and, for a profile, its
  // tabs: other pages have such addresses too). `searching`: /explore/ is
  // Search, not the grid (feed.js's exploreMode).
  function at(searching) {
    const { pathname, search } = nav.here(); // under the player's or viewer's own address
    if (/^\/reels(\/|$)/.test(pathname)) return 'reels';
    if (/^\/explore\/?$/.test(pathname)) return searching ? null : 'explore';
    const code = postCode(pathname);
    if (code) return `post:${code}`;
    if (/^\/explore\/search\/keyword\/?$/.test(pathname)) {
      const q = (new URLSearchParams(search).get('q') || '').trim();
      return q ? `search:${q}` : null;
    }
    const saved = pathname.match(SAVED_PATH);
    if (saved) return `saved:${saved[1] || ''}`;
    const [, user, tab] = pathname.match(PROFILE_PATH) || [];
    if (user && document.querySelector(`main a[href="/${user}/${tab ? `${tab}/` : ''}"][aria-selected="true"]`)) return `profile:${user}${tab ? `/${tab}` : ''}`;
    if (pathname !== '/') return null;
    const variant = new URLSearchParams(search).get('variant');
    return variant === 'following' || variant === 'favorites' ? variant : 'algo';
  }

  // The tab's title for a view: null leaves it to Instagram (a post's own
  // page, which its title names). `searchOnly`: on Search.
  const TITLES = { algo: 'Algo', following: 'Following', favorites: 'Favourites', explore: 'Explore', reels: 'Reels' };
  function title(view, searchOnly) {
    if (!view) return searchOnly ? 'Search' : null;
    if (TITLES[view]) return TITLES[view];
    if (isProfile(view)) return { user: profileOf(view).user };
    if (isSaved(view)) return 'Saved';
    const q = isSearch(view) && view.slice('search:'.length);
    return q ? (q.startsWith('#') ? q : `Search: ${q}`) : null;
  }

  return { shape, isProfile, profileOf, isSearch, isSaved, collectionOf, savedIn, savedAgain, applyTo, concerns, isInlineKind, isInline, isPost, tracksSeen, colsKey, postCode, comingProfile, at, title };
})();
