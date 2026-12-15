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
  // A profile's grid, search results' and saved posts' sit in Instagram's
  // page, which scrolls, rather than over it.
  const isInline = (view) => isProfile(view) || isSearch(view) || isSaved(view);
  // A post's own page: that post alone, as a list, opened in the player
  // (and left when it closes).
  const isPost = (view) => !!view && view.startsWith('post:');
  // Whether seen posts count there (marked, dimmed, left out by Hide seen):
  // not in Reels, nor among saved posts, which you go back to on purpose.
  const tracksSeen = (view) => view !== 'reels' && !isSaved(view);
  // Profiles share one column count, but for their Reels tabs, which share
  // another; searches share one too, as do saved posts and collections.
  const colsKey = (view) => (isProfile(view) ? (profileOf(view).tab === 'reels' ? 'profile-reels' : 'profile')
    : isSearch(view) ? 'search' : isSaved(view) ? 'saved' : view);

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

  return { isProfile, profileOf, isSearch, isSaved, collectionOf, savedIn, isInline, isPost, tracksSeen, colsKey, postCode, comingProfile, at, title };
})();
