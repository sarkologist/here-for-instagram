// Home's views, Reels, Explore, search results and profiles, drawn by the extension.
//
// Following, Favourites and Algo show Instagram's home feeds, Reels its
// Reels feed and Explore the grid Instagram's Search page has under its box
// (Search keeps the box alone; see exploreMode), read with the
// queries Instagram's own pages use, as a list or as a grid (one choice for
// all five). The list shows just the photos: a post's name, buttons and
// caption appear over it while the pointer is on it. Clicking a tile, or a post's comments button, opens the player, which
// goes through the view in order with the caption and comments beside it.
// Instagram's own page stays underneath, hidden and paused.
//
// If a home feed or Explore can't be loaded, that view falls back to
// Instagram's page, which content.js filters (Home's). Reels in the list
// layout is Instagram's player.
(() => {
  'use strict';

  const {
    go, nav, title: setTitle, el, shadowVideo, hostOf, unload, playOnceReady, videosAhead, loadingVideo, icon, photo, slideOfImg, sharpFor, laterBehind, keepBehind, putBehind, PHOTO, reelsPage, explorePage, profilePage, profileTabPage, searchPage, reelByCode, postPage, feedPage, ago,
    likeMedia, sendButton, tagButton, toggleTags,
  } = Sinsta;
  // content.js: seen posts, favourites, the tab bar.
  const home = () => Sinsta.home || null;

  const KEY = 'sinsta-surface';
  const OLD_KEY = 'sinsta-reels'; // before Home was drawn here: { grid, columns }
  const MIN_COLS = 1;
  const MAX_COLS = 8;
  const SETTLE_MS = 150; // ms without scrolling after which a carousel has come to rest
  const SEEN_MS = 1000; // as in content.js: on screen this long counts as seen
  const RUN_LIMIT = 120; // seen posts in a row before pausing, as in content.js
  // Feed pages come no faster than someone scrolling would ask for them:
  // Instagram restricts accounts whose web feed is paged like a scraper's.
  const PAGE_GAP_MS = 2500; // between pages
  const AUTO_PAGES = 3, FILL_PAGES = 10; // pages fetched before waiting for a scroll; while the screen isn't full, FILL_PAGES
  // Past a run of seen posts, Following and Favourites (in time order) jump
  // instead of paging: Instagram's later pages hold 4 to 12 posts, but a
  // first page as many as asked, so one request from the top again reaches
  // past the run. It is slow (10 s for 150), so only for long runs.
  const JUMP_VIEWS = new Set(['following', 'favorites']);
  const JUMP_AFTER = 12; // seen posts in a row before jumping
  const JUMP_STEP = 100; // posts a jump reaches past those loaded
  const JUMP_MAX = 200, FIRST_PAGE = 24; // posts one request asks for; the first page of Following and Favourites (skimming shouldn't reach its end while the next keeps its distance); with Hide seen, that many more than got past the run of seen posts at the top last time (Sinsta.stored.reach), in one request rather than many paced ones
  const storage = typeof browser === 'object' && browser.storage && browser.storage.local;

  const GRID = ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'];
  const LIST = ['M6 3.5h12v7H6z', 'M6 13.5h12v7H6z'];
  const MINUS = ['M6 12h12'];
  const PLUS = ['M6 12h12', 'M12 6v12'];
  const HEART = ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'];
  const CLOSE = ['M6 6l12 12M18 6L6 18'];
  const COMMENT = ['M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z'];
  const LINK = ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'];
  const PLAY = ['M8 5v14l11-7z'];
  const CHECK = ['M6.5 12.5l3.5 3.5 7.5-8'];
  const BOOKMARK = ['M6 3.5h12v17l-6-4.6-6 4.6z'];

  const VIEWS = ['following', 'favorites', 'algo', 'reels', 'explore'];
  const SEEN_VIEWS = new Set(['following', 'favorites', 'algo', 'explore']); // where "Hide seen" applies, with profiles

  let prefs = {
    layout: 'grid',
    cols: { following: 4, favorites: 3, algo: 3, reels: 4, explore: 4, profile: 4, 'profile-reels': 4, search: 4 },
    muted: false,
    volume: 1,
    speed: 1,
    comments: true,
  };

  // A post's or reel's own page (/p/<code>/, /reel/<code>/, /tv/<code>/,
  // also under its author's name): its code.
  const postCode = (pathname) => (pathname.match(/^\/(?:[\w.]+\/)?(?:p|reel|tv)\/([\w-]+)\/?$/) || [])[1] || null;

  // The view Home, Reels, Explore, search results, a profile's tab or a post
  // is on, from the address (and, for a profile, its tabs: other pages have
  // such addresses too). A profile's Posts tab is 'profile:<username>', its
  // others 'profile:<username>/<tab>' (reels, reposts, tagged); search
  // results' 'search:<query>'; a post's own page 'post:<code>'.
  const PROFILE_PATH = /^\/([\w.]+)(?:\/(reels|reposts|tagged))?\/?$/;
  // Instagram's pages at a single name that aren't profiles.
  const NOT_PROFILES = new Set(['about', 'accounts', 'challenge', 'developer', 'direct', 'emails', 'explore', 'legal', 'notifications', 'reels', 'stories', 'web']);

  // The profile an address is, before Instagram's page shows it is one (by
  // its tab; see viewOf).
  function comingProfile() {
    const [, user, tab] = nav.here().pathname.match(PROFILE_PATH) || [];
    return user && !NOT_PROFILES.has(user) ? `profile:${user}${tab ? `/${tab}` : ''}` : null;
  }

  // Instagram's menu has Search lead to /explore/: its search box over its
  // Explore grid. Here they're two views, one thing each: the Explore tab
  // ('grid') is the grid alone, drawn by the surface; the menu's Search
  // ('search') is Instagram's box alone, its grid hidden (see syncSearch).
  // Which one /explore/ is lasts the tab's session; it starts as the grid.
  // 'search!' is Search just chosen, the cursor still to go in its box
  // (kept across a page load, should the menu's link cause one).
  const MODE_KEY = 'sinsta-explore-mode';
  const store = (v) => {
    try {
      sessionStorage.setItem(MODE_KEY, v);
    } catch (_) {}
  };
  let stored = null;
  try {
    stored = sessionStorage.getItem(MODE_KEY);
  } catch (_) {}
  let exploreMode = stored === 'search' || stored === 'search!' ? 'search' : 'grid';
  let focusSearch = stored === 'search!';
  function setExploreMode(mode) {
    exploreMode = mode;
    focusSearch = mode === 'search';
    store(focusSearch ? 'search!' : mode);
    schedule(); // (on /explore/ already, it changes there)
  }
  const onExplorePage = () => /^\/explore\/?$/.test(nav.here().pathname);
  const searchOnly = () => exploreMode === 'search' && onExplorePage();
  document.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href="/explore/"]');
    if (!a || a.closest('main')) return;
    // The tab bar's Explore: the grid (the bar itself goes there).
    if (a.closest('#sinsta-bar')) {
      setExploreMode('grid');
      return;
    }
    if (a.closest('#sinsta-surface')) return;
    // Instagram's menu: Search. Already on the page, it only changes.
    setExploreMode('search');
    if (onExplorePage()) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  function viewOf() {
    const { pathname, search } = nav.here(); // under the player's or viewer's own address
    if (/^\/reels(\/|$)/.test(pathname)) return 'reels';
    if (/^\/explore\/?$/.test(pathname)) return exploreMode === 'search' ? null : 'explore';
    const code = postCode(pathname);
    if (code) return `post:${code}`;
    if (/^\/explore\/search\/keyword\/?$/.test(pathname)) {
      const q = (new URLSearchParams(search).get('q') || '').trim();
      return q ? `search:${q}` : null;
    }
    const [, user, tab] = pathname.match(PROFILE_PATH) || [];
    if (user && document.querySelector(`main a[href="/${user}/${tab ? `${tab}/` : ''}"][aria-selected="true"]`)) return `profile:${user}${tab ? `/${tab}` : ''}`;
    if (pathname !== '/') return null;
    const variant = new URLSearchParams(search).get('variant');
    return variant === 'following' || variant === 'favorites' ? variant : 'algo';
  }

  // The tab's title for a view: null leaves it to Instagram (a post's own
  // page, which its title names).
  const VIEW_TITLES = { algo: 'Algo', following: 'Following', favorites: 'Favourites', explore: 'Explore', reels: 'Reels' };
  function viewTitle(view) {
    if (!view) return searchOnly() ? 'Search' : null;
    if (VIEW_TITLES[view]) return VIEW_TITLES[view];
    if (view.startsWith('profile:')) return { user: view.slice(8).split('/')[0] };
    const q = view.startsWith('search:') && view.slice(7);
    return q ? (q.startsWith('#') ? q : `Search: ${q}`) : null;
  }

  // Each view's feed survives leaving it (the script lives across Instagram's
  // in-page navigation), so coming back finds it as it was until the page
  // reloads. Its first visit starts with what was stored of it (`stored`,
  // see Sinsta.stored) until its first page comes again.
  const feeds = {};
  let loaded = false; // the preferences and stored pages read
  function feed(view) {
    if (feeds[view]) return feeds[view];
    const f = feeds[view] = {
      items: [], known: new Set(), after: null, ended: false, loading: false, failed: false,
      unavailable: false, scroll: 0, runLimit: RUN_LIMIT, jumpless: false, stored: false,
      newer: new Set(), // pks of posts newer than any stored one (see loadMore)
    };
    const items = loaded && view && Sinsta.stored.get(view);
    if (items) Object.assign(f, { items, known: new Set(items.map((it) => it.pk)), stored: performance.now() });
    return f;
  }
  // Instagram's ranking, where what comes again goes after what was stored.
  const RANKED = new Set(['algo', 'explore', 'reels']);
  let movedAt = 0; // the reader last scrolled, pressed, touched or pointed

  let cur = null; // the view on screen
  let active = false; // whether the surface is up
  let shown = []; // the current view's items on screen, in feed order
  let shownKey = '';
  let queued = false;
  let measuredAt = 0;
  let lastPath = null;
  let popped = false; // Back or Forward since the last sync (not a link followed)
  let visitAt = null; // content.js's visit start, as last seen

  // ---- DOM ----------------------------------------------------------------

  function button(cls, title, paths) {
    return el('button', { className: cls, type: 'button', title }, icon(paths));
  }

  // List / Grid and the column count, which go in the tab bar.
  const listBtn = button('sf-lay', 'List (G)', LIST);
  const gridBtn = button('sf-lay', 'Grid (G)', GRID);
  const layoutSwitch = el('div', { className: 'sf-switch' }, listBtn, gridBtn);
  const fewer = button('sf-step', 'Fewer columns (−)', MINUS);
  const more = button('sf-step', 'More columns (+)', PLUS);
  const count = el('span', { className: 'sf-count' });
  const stepper = el('div', { className: 'sf-stepper' }, fewer, count, more);
  const controls = el('div', { className: 'sf-controls' }, layoutSwitch, stepper);

  const header = el('div', { className: 'sf-header' });
  const content = el('div', { className: 'sf-content' });
  // The tiles on screen, their videos made ahead (see videosAhead).
  const ahead = videosAhead(() => active && !covered() && !document.hidden && !(previewTile && loadingVideo(previews.get(previewTile.querySelector('.sr-preview')))), () => { // (nothing beside the hovered video while it loads)
    const box = viewBox();
    const on = [...content.querySelectorAll('.sf-tile')].filter((a) => a !== previewTile && a.getBoundingClientRect().bottom > box.top && a.getBoundingClientRect().top < box.bottom);
    const spots = on.map((a) => ({ key: a, cell: a.querySelector('.sf-track').children[slideOf(a)], src: tileVideo(itemOf(a)?.slides[slideOf(a)]) }));
    return spots.some((s) => s.cell?.querySelector(PHOTO)?.complete === false) ? null : spots;
  });
  for (const type of ['load', 'error']) content.addEventListener(type, () => ahead.soon(), true); // (a picture in, or failed)
  const status = el('div', { className: 'sr-status' });
  const root = el('div', { id: 'sinsta-surface', tabIndex: -1 }, header, content, status);
  const oneList = Sinsta.list({ root, header, content, status, inline: () => inline(), isGrid: () => isGrid(), shape, compact });
  const newer = Sinsta.newer({ root, content, inline: () => inline(), viewBox, nodeOf });
  // Holds the tab bar over Instagram's own Reels player.
  const float = el('div', { id: 'sinsta-float' });

  listBtn.addEventListener('click', () => setLayout('list'));
  gridBtn.addEventListener('click', () => setLayout('grid'));
  fewer.addEventListener('click', () => setColumns(cols() - 1));
  more.addEventListener('click', () => setColumns(cols() + 1));

  const isProfile = (view) => !!view && view.startsWith('profile:');
  // A profile view's account and tab ('' for Posts).
  const profileOf = (view) => {
    const [user, tab = ''] = view.slice('profile:'.length).split('/');
    return { user, tab };
  };
  const isSearch = (view) => !!view && view.startsWith('search:');
  // A profile's grid, and search results', sit in Instagram's page, which
  // scrolls, rather than over it.
  const isInline = (view) => isProfile(view) || isSearch(view);
  // A post's own page: that post alone, as a list, opened in the player
  // (and left when it closes).
  const isPost = (view) => !!view && view.startsWith('post:');
  const inline = () => isInline(cur);
  // Profiles share one column count, but for their Reels tabs, which share
  // another; searches share one too.
  const colsKey = (view) => (isProfile(view) ? (profileOf(view).tab === 'reels' ? 'profile-reels' : 'profile')
    : isSearch(view) ? 'search' : view);
  const cols = () => prefs.cols[colsKey(cur)] || 3;
  const isGrid = () => prefs.layout === 'grid' && !isPost(cur);

  function setLayout(layout) {
    if (prefs.layout === layout || isPost(cur)) return;
    if (cur && cur !== 'reels' && feed(cur).unavailable) return;
    const anchor = active ? topItem() : null;
    prefs.layout = layout;
    save();
    shownKey = '';
    schedule();
    if (anchor) requestAnimationFrame(() => requestAnimationFrame(() => scrollToItem(anchor, 'start')));
  }

  function setColumns(n) {
    n = Math.max(MIN_COLS, Math.min(MAX_COLS, n));
    if (!cur || n === cols()) return;
    // Keep the post at the top of the view in place across the reflow.
    const anchor = topItem();
    prefs.cols[colsKey(cur)] = n;
    save();
    syncControls();
    render(true);
    if (anchor) scrollToItem(anchor, 'start');
    fill();
  }

  function syncControls() {
    const grid = isGrid();
    const unavailable = !!cur && cur !== 'reels' && feed(cur).unavailable;
    listBtn.setAttribute('aria-pressed', String(!grid || unavailable));
    gridBtn.setAttribute('aria-pressed', String(grid && !unavailable));
    gridBtn.disabled = unavailable;
    gridBtn.title = !unavailable ? 'Grid (G)'
      : feed(cur).unavailable === 'unclassified' ? "This feed doesn't say whom you follow, so this is Instagram's own page"
        : Sinsta.heldBack() ? "Instagram turned down this session's requests, so this is Instagram's own page. Here has stopped its background requests for 30 minutes; logging out of Instagram and back in usually clears it."
          : "Couldn't load this feed, so this is Instagram's own page";
    listBtn.title = cur === 'reels' ? "List: Instagram's own player (G)" : 'List (G)';
    stepper.hidden = !(grid && active);
    // Setting text always replaces the node, which would wake the
    // MutationObservers and run all this again every frame.
    const n = String(cols());
    if (count.textContent !== n) count.textContent = n;
    count.title = `${n} column${n === '1' ? '' : 's'}`;
    fewer.disabled = cols() <= MIN_COLS;
    more.disabled = cols() >= MAX_COLS;
    const h = home();
    if (h && h.slot && controls.parentElement !== h.slot) h.slot.append(controls);
  }

  // ---- Which posts show -----------------------------------------------------

  // Whether a post belongs in the view. Following leaves out favourites, who
  // have their own view; Algo keeps only posts from accounts you don't follow
  // (Instagram's suggestions). Ads go nowhere. An account followed or
  // unfollowed from its profile card since the page loaded goes by that.
  // A collab post is there for any of its authors: Following and Favourites
  // keep it while one of them still qualifies, Algo drops it once you follow
  // one. Whether it's a favourite's (for Following to leave it out) goes by
  // its owner, as Favourites may not have it for a collaborator.
  function belongs(view, it) {
    if (it.ad) return false;
    const h = home();
    const now = (u) => h && h.followed ? h.followed.get(u) : undefined;
    // The owner is followed in those feeds unless unfollowed since; a
    // collaborator, if the feed or a profile card says so.
    const follows = (u, owner) => now(u.username) === undefined ? owner || u.following === true : now(u.username);
    const authors = [{ username: it.username }, ...(it.coauthors || [])];
    // A favourite, unless taken out since. The owner of a post on its own is
    // taken to be one (Favourites has it); of a collab post, as the list
    // of favourites says, once known.
    const favs = h ? h.favNames : new Set();
    const fav = (u, owner) => !(h && h.unfavved.has(u.username))
      && (favs.has(u.username) || (owner && (authors.length === 1 || !favs.size)));
    if (view === 'following') return authors.some((u, i) => follows(u, !i)) && !favs.has(it.username);
    if (view === 'favorites') return authors.some((u, i) => follows(u, !i) && fav(u, !i));
    if (view === 'algo') return it.following === false && !authors.some((u) => now(u.username) === true);
    return true;
  }

  // Seen before this visit (see content.js), in the views that track it.
  function seenBefore(view, it) {
    const h = home();
    return view !== 'reels' && !!h && h.seenBefore(it.code);
  }

  function hidingSeen(view) {
    const h = home();
    return (SEEN_VIEWS.has(view) || isInline(view)) && !!h && h.hideSeen();
  }

  // A post's seen mark: on once it counts as seen, and a button to mark it
  // either way. Not in Reels, which doesn't track it.
  function seenMark() {
    if (cur === 'reels') return [];
    const b = button('sf-mark', '', CHECK);
    b.dataset.act = 'seen';
    return [b];
  }

  function syncSeen(node, it) {
    if (!node || !it) return;
    node.classList.toggle('sf-seen', seenBefore(cur, it));
    const mark = node.querySelector('.sf-mark');
    if (!mark) return;
    const h = home();
    const at = h ? h.seenAt(it.code) : undefined;
    mark.toggleAttribute('data-on', at !== undefined);
    const title = at === undefined ? 'Not seen yet. Click to mark as seen.'
      : `Seen ${ago(at)} ago. Click to mark as not seen.`;
    if (mark.title !== title) mark.title = title;
  }

  function visible(view, it) {
    return belongs(view, it) && !(hidingSeen(view) && seenBefore(view, it));
  }

  // Posts in a row at the end of what's loaded that were skipped while
  // looking for ones to show: seen ones (with Hide seen on) or, in Algo,
  // ones from accounts you follow too (Instagram's home feed puts its
  // suggestions after the recent posts of people you follow).
  function seenRun(view) {
    const algo = view === 'algo';
    if (!algo && !hidingSeen(view)) return 0;
    const items = feed(view).items;
    let n = 0;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.ad) continue;
      if (!algo && !belongs(view, it)) continue;
      if (visible(view, it)) break;
      n++;
    }
    return n;
  }

  // ---- Rendering --------------------------------------------------------------

  const link = (it) => `/${it.kind === 'reel' ? 'reel' : 'p'}/${it.code}/`;

  function compact(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return Math.round(n / 1e3) + 'K';
    return n.toLocaleString('en');
  }

  // A post's shape on screen: Instagram's own limits (4:5 to 1.91:1), reels
  // 9:16 in the Reels grid.
  function shape(it, view = cur) {
    const s = it.slides[0];
    if (view === 'reels' || (isProfile(view) && profileOf(view).tab === 'reels')) return 9 / 16;
    return Math.min(1.91, Math.max(it.kind === 'reel' && !isGrid() ? 9 / 16 : 0.8, s.w / s.h));
  }

  // A redrawn post (another layout, more or fewer columns) keeps the picture
  // it showed (`redraw`, while render() runs): as its picture if sharp enough
  // for the new size, else behind the new one until that is in.
  let redraw = null; // slide -> the <img> it showed, loaded
  const ready = new WeakMap(); // slide -> its <img>, loaded before it showed (see loadMore)
  function picture(slide, sizes) {
    const was = (redraw && redraw.get(slide)) || ready.get(slide);
    if (was && sharpFor(slide, was, parseFloat(sizes))) return was;
    const img = photo(slide, sizes);
    if (was) laterBehind.set(img, was);
    return img;
  }

  // Names and pictures that aren't links of their own (inside a tile's)
  // say whose they are, for the profile card (content.js).
  function whose(node, it) {
    node.dataset.cardUser = it.username;
    return node;
  }

  // After the owner's name, a collab post's other authors as Instagram puts
  // them: "and bob", or "and 2 others", named in its tooltip; `all` names
  // each ("alice, bob and carol"). Links, or names that get the profile card
  // where they sit inside a link already (a tile).
  function others(it, { links = true, all = false } = {}) {
    const co = it.coauthors || [];
    const name = (u) => links
      ? el('a', { className: 'sf-co', href: `/${u.username}/` }, u.username)
      : whose(el('span', { className: 'sf-co' }, u.username), u);
    if (co.length === 1 || (all && co.length)) {
      return co.flatMap((u, i) => [i === co.length - 1 ? ' and ' : ', ', name(u)]);
    }
    if (!co.length) return [];
    return [' and ', el('span', { className: 'sf-co', title: co.map((u) => u.username).join(', ') }, `${co.length} others`)];
  }

  function avatar(it, cls) {
    return whose(el('img', { className: cls, src: it.pic || '', alt: '', loading: 'lazy' }), it);
  }

  // Grid: columns of tiles, each tile going to the shortest column.
  let columns = []; // [{ node, h }]

  function tileWidth() {
    const width = content.clientWidth || root.clientWidth || window.innerWidth;
    return Math.ceil(width / cols()) + 'px';
  }

  // On a tile or list post while it shows a video (in Reels all do).
  const videoMark = (it) => (cur !== 'reels' && it.slides.some((s) => s.isVideo) ? [el('span', { className: 'sf-badge', hidden: !it.slides[0].isVideo }, icon(PLAY))] : []);

  function tile(it) {
    const a = el('a', { className: 'sf-tile', href: link(it) });
    a.dataset.pk = it.pk;
    a.style.aspectRatio = String(shape(it));
    a.append(trackOf(it, picture(it.slides[0], tileWidth())));
    a.append(...videoMark(it), ...seenMark(), ...newer.mark(feed(cur).newer.has(it.pk)));
    syncSeen(a, it);
    if (it.slides.length > 1) a.append(dotsOf(it));
    const likes = el('span', { className: 'sf-tlikes' });
    if (it.likes != null) likes.append(icon(HEART), compact(it.likes));
    const kept = el('span', { className: 'sf-tsaved', title: 'Saved', hidden: !it.saved }, icon(BOOKMARK));
    const info = el('div', { className: 'sf-tinfo' },
      el('div', { className: 'sf-tcap' }, it.caption),
      el('div', { className: 'sf-trow' }, avatar(it, 'sf-tpic'), el('span', { className: 'sf-tuser' }, whose(el('span', {}, it.username), it), ...others(it, { links: false })), likes, kept));
    a.querySelector('.sf-track').append(el('div', { className: 'sf-over' }, info));
    return a;
  }

  function place(it) {
    const c = columns.reduce((a, b) => (b.h < a.h - 1e-6 ? b : a));
    const a = tile(it);
    c.node.append(a);
    c.h += 1 / shape(it);
    if (it.slides.length > 1) nearWatch.observe(a);
    if (cur !== 'reels') gridWatch.observe(a);
  }

  // A carousel tile gets all its photos as it comes near the screen, so that
  // scrubbing through them (see scrub) has them ready.
  const nearSeen = (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      nearWatch.unobserve(e.target);
      nearCells(e.target, true);
    }
  };
  const NEAR = { rootMargin: '50% 0px' };
  let nearWatch = new IntersectionObserver(nearSeen, { root, ...NEAR });

  // List: the photos, with their name and caption over them, and their buttons
  // beside them (inline, over them too).
  function post(it) {
    const art = el('article', { className: 'sf-post' });
    art.dataset.pk = it.pk;
    art.style.setProperty('--ar', String(shape(it)));
    art.append(el('div', { className: 'sf-media' }, trackOf(it, picture(it.slides[0], oneList.width(it)))));

    const user = el('a', { className: 'sf-user', href: `/${it.username}/` }, it.username);
    const head = el('div', { className: 'sf-head' }, avatar(it, 'sf-pic'), el('span', { className: 'sf-names' }, user, ...others(it)),
      el('span', { className: 'sf-time' }, ago(it.takenAt)));
    if (cur === 'algo') head.append(el('span', { className: 'sf-sug' }, 'Suggested for you'));

    const like = button('sf-act', 'Like (L)', HEART);
    like.dataset.act = 'like';
    const cmt = button('sf-act', 'Comments (C)', COMMENT);
    cmt.dataset.act = 'comments';
    const open = el('a', { className: 'sf-act', href: link(it), title: 'Open post' }, icon(LINK));
    const keep = button('sf-act sf-save', 'Save (S)', BOOKMARK);
    keep.dataset.act = 'save';
    hoverSave(keep, () => itemOf(art) || it);
    const acts = el('div', { className: 'sf-acts' }, like, cmt, sendButton('sf-act', () => ({ post: (itemOf(art) || it).pk })), open, tagButton(it, 'sf-act', 'tags'), keep);
    const foot = el('div', { className: 'sf-foot' }, acts, el('div', { className: 'sf-likes' }));
    if (it.caption) foot.append(el('div', { className: 'sf-cap' }, ...richText(it.caption)));
    if (it.comments) {
      const all = el('button', { type: 'button', className: 'sf-all' }, `View all ${compact(it.comments)} comments`);
      all.dataset.act = 'comments';
      foot.append(all);
    }
    art.querySelector('.sf-track').append(el('div', { className: 'sf-over' }, head, foot));
    if (it.slides.length > 1) art.append(dotsOf(it));
    art.append(...videoMark(it), ...seenMark(), ...newer.mark(feed(cur).newer.has(it.pk)));
    oneList.side(art, it);
    syncSeen(art, it);
    syncPost(art, it);
    return art;
  }

  function syncPost(art, it) {
    const like = art.querySelector('[data-act="like"]');
    like.toggleAttribute('data-on', it.liked);
    like.title = it.liked ? 'Unlike (L)' : 'Like (L)';
    const keep = art.querySelector('[data-act="save"]');
    keep.toggleAttribute('data-on', it.saved);
    keep.title = it.saved ? 'Remove from saved (S)' : 'Save (S)';
    oneList.count(art, it);
  }

  // A carousel's dots, along the bottom of a list post or a grid tile.
  function dotsOf(it) {
    return el('div', { className: 'sf-dots' }, ...it.slides.map((_, i) => el('i', { className: i ? '' : 'sf-on' })));
  }

  const slideOf = (node) => Number(node.dataset.slide || 0);

  // A post's photos side by side, in a track that scrolls sideways natively
  // (a trackpad's two-finger swipe, a finger, Shift + mouse wheel), with
  // momentum, coming to rest on a photo. A cell gets its photo once the track
  // comes near it. After the cells comes what lies over them (.sf-over).
  function trackOf(it, first) {
    const t = el('div', { className: 'sf-track' }, ...it.slides.map(() => el('div', { className: 'sf-cell' })));
    t.firstChild.append(first);
    keepBehind(t.firstChild, first, laterBehind.get(first));
    return t;
  }

  // The cell a track is (nearest to) showing.
  const cellAt = (t) => Math.max(0, Math.min(t.children.length - 1, Math.round(t.scrollLeft / (t.clientWidth || 1))));

  // Cell i and `span` cells either side get their photo, `make(slide)`,
  // loaded and decoded now (lazily they would wait until scrolled into view,
  // and show blank while they load).
  function fillCells(t, it, i, make, span = 1) {
    for (let j = Math.max(0, i - span); j <= Math.min(it.slides.length - 1, i + span); j++) {
      const c = t.children[j];
      if (c.querySelector(PHOTO)) continue; // (a cell may hold tags before its photo)
      const img = make(it.slides[j]);
      img.loading = 'eager';
      c.append(img);
      keepBehind(c, img, laterBehind.get(img));
      if (img.decode) img.decode().catch(() => {});
    }
  }

  function syncDots(dots, i, cls) {
    if (dots) [...dots.children].forEach((d, k) => d.classList.toggle(cls, k === i));
  }

  // The carousels under `root`: `move(track, i)` as one scrolls, `land(track,
  // i)` once it comes to rest on cell i.
  function watchTracks(root, move, land) {
    const timers = new WeakMap();
    const isTrack = (t) => t.classList && t.classList.contains('sf-track');
    const settle = (t) => {
      clearTimeout(timers.get(t));
      land(t, cellAt(t));
    };
    root.addEventListener('scroll', (e) => {
      const t = e.target;
      if (!isTrack(t)) return;
      move(t, cellAt(t));
      clearTimeout(timers.get(t));
      timers.set(t, setTimeout(() => settle(t), SETTLE_MS));
    }, true);
    root.addEventListener('scrollend', (e) => {
      if (isTrack(e.target)) settle(e.target);
    }, true);
  }

  // A list post's or grid tile's neighbouring photos, ready to swipe to;
  // once it is being swiped (`all`), every one, as a swipe can cross several.
  function nearCells(node, all) {
    const it = itemOf(node);
    const t = node && node.querySelector('.sf-track');
    if (!it || !t || it.slides.length < 2) return;
    const sizes = node.classList.contains('sf-tile') ? tileWidth() : oneList.width(it);
    fillCells(t, it, cellAt(t), (sl) => picture(sl, sizes), all ? it.slides.length : 1);
  }

  // A list post or grid tile at rest on photo i: its video plays there.
  function landOn(node, i) {
    const it = itemOf(node);
    if (scrub && scrub.node === node && scrub.swiped) {
      scrub.rest = i;
      scrub.swiped = false;
    }
    if (!it || i === slideOf(node)) return;
    node.dataset.slide = i;
    const badge = node.querySelector('.sf-badge');
    if (badge) badge.hidden = !it.slides[i].isVideo;
    if (node.classList.contains('sf-tile')) {
      if (previewTile === node) {
        stopPreview();
        startPreview(node);
      }
      return;
    }
    stopListVideo(node);
    if (node.dataset.onScreen && !covered()) startListVideo(node);
  }

  // As with the story viewer's side cards, moving the pointer across a
  // carousel in the grid flips through its photos, clicking opens the one it
  // shows, and leaving puts back the one it rested on (where a swipe while
  // there leaves it). Not in the list, where the pointer crosses the photos
  // on its way to the buttons over them.
  let scrub = null; // { node, rest, swiped }

  content.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const node = e.target.closest('.sf-tile');
    const it = itemOf(node);
    const t = node && node.querySelector('.sf-track');
    if (!it || !t || it.slides.length < 2) return;
    if (!scrub || scrub.node !== node) {
      endScrub();
      scrub = { node, rest: cellAt(t), swiped: false };
    }
    const r = node.getBoundingClientRect();
    const j = Math.min(it.slides.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * it.slides.length)));
    if (j === cellAt(t)) return;
    nearCells(node, true);
    // A photo not in yet goes in over the one showing, which stays behind
    // it until it is (or fails): Instagram's photos are progressive JPEGs,
    // so it comes in blurry, then sharp, over the last one rather than over
    // the empty tile.
    const img = t.children[j].querySelector(PHOTO);
    if (img && !img.complete) putBehind(t.children[j], img, t.children[cellAt(t)]);
    t.scrollLeft = j * t.clientWidth;
  });

  // A swipe (sideways wheel events) while scrubbing moves where it rests.
  content.addEventListener('wheel', (e) => {
    if (scrub && !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && scrub.node.contains(e.target)) scrub.swiped = true;
  }, { passive: true });

  function endScrub() {
    const s = scrub;
    scrub = null;
    const t = s && s.node.isConnected && s.node.querySelector('.sf-track');
    if (t && cellAt(t) !== s.rest) t.scrollLeft = s.rest * t.clientWidth;
  }

  watchTracks(content, (t, i) => {
    const node = t.closest('[data-pk]');
    syncDots(node.querySelector('.sf-dots'), i, 'sf-on');
    nearCells(node, true);
  }, (t, i) => landOn(t.closest('[data-pk]'), i));

  const listVideos = new WeakMap(); // article -> its playing video

  function startListVideo(art) {
    const slide = itemOf(art)?.slides[slideOf(art)];
    if (!slide || !slide.video) return;
    if (listVideos.get(art)?.error && listVideos.get(art).getAttribute('src') !== slide.video) stopListVideo(art); // (its address is new since)
    if (listVideos.has(art)) return;
    const v = shadowVideo({ muted: true, loop: true, autoplay: true, playsInline: true, src: slide.video }, 'cover');
    const host = Object.assign(hostOf(v), { className: 'sr-preview' });
    v.addEventListener('error', () => listVideos.get(art) === v && startListVideo(art));
    v.addEventListener('playing', () => host.classList.add('sr-on'), { once: true });
    listVideos.set(art, v);
    art.querySelector('.sf-track').children[slideOf(art)].append(host);
    art.classList.add('sf-video');
  }

  function stopListVideo(art) {
    const v = listVideos.get(art);
    if (!v) return;
    listVideos.delete(art);
    unload(v);
    art.classList.remove('sf-video');
  }

  // Comment and caption text with @mentions and #hashtags as links.
  function richText(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(/([@#])([\p{L}\p{N}_.]+)/gu)) {
      if (m.index > 0 && /[\p{L}\p{N}_]/u.test(text[m.index - 1])) continue;
      // Usernames may contain dots, but not end with one; hashtags have none.
      const name = m[1] === '@' ? m[2].replace(/\.+$/, '') : m[2].split('.')[0];
      if (!name) continue;
      out.push(text.slice(last, m.index));
      const href = m[1] === '@' ? `/${name}/` : `/explore/tags/${encodeURIComponent(name)}/`;
      out.push(el('a', { href, className: 'sr-ctag' }, m[1] + name));
      last = m.index + 1 + name.length;
    }
    out.push(text.slice(last));
    return out;
  }

  function itemOf(node) {
    const pk = node && node.dataset.pk;
    return pk ? shown.find((it) => it.pk === pk) || null : null;
  }

  // Draw the current view's posts. `force`: even if the same posts show.
  function render(force) {
    if (!cur) return;
    const f = feed(cur);
    const list = f.items.filter((it) => visible(cur, it));
    const key = `${cur}|${prefs.layout}|${cols()}|${list.map((it) => it.pk).join(',')}`;
    if (!force && key === shownKey) return;
    const same = !force && shownKey && shownKey.startsWith(`${cur}|${prefs.layout}|${cols()}|`);
    // Posts only added at the end: append them rather than redrawing.
    const grows = same && list.length > shown.length && shown.every((it, i) => list[i] === it);
    const fresh = grows ? list.slice(shown.length) : list;
    shownKey = key;
    // Posts gone from the view (an account unfollowed, a favourite removed,
    // seen ones hidden) redraw it where it was, not at its top.
    const held = same && !grows ? oneList.keep() || holdPlace() : null;
    if (!grows) {
      stopPreview(), ahead.clear();
      for (const art of content.querySelectorAll('.sf-post')) {
        stopListVideo(art);
        listWatch.unobserve(art);
      }
      nearWatch.disconnect();
      gridWatch.disconnect();
      redraw = new Map([...content.querySelectorAll('.sf-cell')].map((c) => [...c.querySelectorAll(':scope > img')].reverse() // its photo, else the one behind it
        .find((i) => i.complete && i.naturalWidth && slideOfImg.has(i))).filter(Boolean).map((i) => [slideOfImg.get(i), i]));
      content.replaceChildren();
      content.className = 'sf-content ' + (isGrid() ? 'sf-grid' : 'sf-list');
      columns = [];
      if (isGrid()) {
        for (let i = 0; i < cols(); i++) columns.push({ node: el('div', { className: 'sf-col' }), h: 0 });
        content.append(...columns.map((c) => c.node));
        // No tile taller than the window, however few the columns.
        const tallest = cur === 'reels' ? 9 / 16 : 0.8;
        content.style.maxWidth = `calc(${cols()} * (100vh - 120px) * ${tallest} + ${(cols() - 1) * 3}px)`;
      } else {
        content.style.maxWidth = '';
      }
    }
    shown = list;
    const grown = grows && oneList.growing();
    if (isGrid()) for (const it of fresh) place(it);
    else for (const it of fresh) {
      const art = post(it);
      content.append(art);
      listWatch.observe(art), oneList.watch(art);
    }
    redraw = null;
    if (grown) grown();
    if (held) held();
    newer.reached();
  }

  // Where the posts on screen are; the function it returns scrolls the first
  // of them still drawn back to where it was.
  function holdPlace() {
    const box = viewBox();
    const marks = [...content.querySelectorAll('[data-pk]')]
      .map((n) => ({ pk: n.dataset.pk, top: n.getBoundingClientRect().top, bottom: n.getBoundingClientRect().bottom }))
      .filter((m) => m.bottom > box.top && m.top < box.bottom)
      .sort((a, b) => a.top - b.top);
    const at = inline() ? window.scrollY : root.scrollTop;
    return () => {
      const m = marks.find((x) => nodeOf(x.pk));
      const by = m ? nodeOf(m.pk).getBoundingClientRect().top - m.top : 0;
      const to = (inline() ? window.scrollY : root.scrollTop) + by;
      // (Nothing left of what showed: stay as far down as before.)
      if (inline()) window.scrollTo(0, m ? to : at);
      else root.scrollTop = m ? to : at;
    };
  }

  // What of the page shows the view: the surface, or (inline) the window.
  function viewBox() {
    if (inline()) return { top: 0, bottom: window.innerHeight, height: window.innerHeight };
    return root.getBoundingClientRect();
  }

  function topItem() {
    const top = viewBox().top + 80;
    let best = null;
    for (const n of content.querySelectorAll('[data-pk]')) {
      const r = n.getBoundingClientRect();
      if (r.bottom > top && (!best || r.top < best.top)) best = { pk: n.dataset.pk, top: r.top };
    }
    return best && best.pk;
  }

  function nodeOf(pk) {
    return content.querySelector(`[data-pk="${CSS.escape(pk)}"]`);
  }

  function scrollToItem(pk, block) {
    const n = nodeOf(pk);
    if (n) n.scrollIntoView({ block });
  }

  // ---- List: seen posts and videos ----------------------------------------

  // The player or the story viewer is over the surface.
  const covered = () => postPlayer.open || document.documentElement.classList.contains('sinsta-viewing');

  // A post counts as seen once half of it, or half the screen, has shown it
  // for a second, as on Instagram's page (content.js). In the grid, see
  // gridWatch. Opening a post counts too.
  const seenTimers = new WeakMap();
  const listSeen = (entries) => {
    for (const e of entries) {
      const art = e.target;
      clearTimeout(seenTimers.get(art));
      const enough = e.intersectionRatio >= 0.5 || e.intersectionRect.height >= window.innerHeight / 2;
      const it = itemOf(art);
      if (enough && it && cur !== 'reels' && !covered()) {
        seenTimers.set(art, setTimeout(() => {
          const h = home();
          if (!art.isConnected || !h || covered()) return;
          h.markSeen(it.code);
          syncSeen(art, it);
        }, SEEN_MS));
      }
      // Videos play, silently, while mostly on screen.
      if (e.intersectionRatio >= 0.6 && !covered()) {
        art.dataset.onScreen = '1';
        startListVideo(art);
        nearCells(art, true);
      } else if (e.intersectionRatio < 0.6) {
        delete art.dataset.onScreen;
        stopListVideo(art);
      }
    }
  };
  const LIST_AT = { threshold: [0, 0.25, 0.5, 0.6, 0.75, 1] };
  let listWatch = new IntersectionObserver(listSeen, { root, ...LIST_AT });

  // In the grid, where a screen holds many posts, being on screen isn't
  // enough: a tile counts as seen once it has been wholly on screen for a
  // second and is then scrolled past (off the top), or once the pointer has
  // rested on it for a second.
  const readyTiles = new WeakSet(); // wholly on screen for long enough
  const gridSeen = (entries) => {
    for (const e of entries) {
      const a = e.target;
      clearTimeout(seenTimers.get(a));
      if (e.intersectionRatio >= 0.95 && !covered()) {
        seenTimers.set(a, setTimeout(() => {
          if (!covered()) readyTiles.add(a);
        }, SEEN_MS));
      } else if (!e.isIntersecting && readyTiles.has(a) && e.rootBounds && e.boundingClientRect.bottom <= e.rootBounds.top + 1) {
        readyTiles.delete(a);
        markTile(a);
      }
    }
  };
  const GRID_AT = { threshold: [0, 0.95] };
  let gridWatch = new IntersectionObserver(gridSeen, { root, ...GRID_AT });

  // The surface scrolls itself; inline, on a profile, the page scrolls. The
  // watchers follow whichever scrolls.
  let watchRoot = root;
  function setWatchRoot(r) {
    if (r === watchRoot) return;
    watchRoot = r;
    for (const w of [nearWatch, listWatch, gridWatch]) w.disconnect();
    nearWatch = new IntersectionObserver(nearSeen, { root: r, ...NEAR });
    listWatch = new IntersectionObserver(listSeen, { root: r, ...LIST_AT });
    gridWatch = new IntersectionObserver(gridSeen, { root: r, ...GRID_AT });
  }

  function markTile(a) {
    const it = itemOf(a);
    const h = home();
    if (!it || !h || !a.isConnected || cur === 'reels') return;
    h.markSeen(it.code);
    syncSeen(a, it);
  }

  let dwellNode = null;
  let dwellTimer = 0;
  function dwell(node) {
    if (node === dwellNode) return;
    clearTimeout(dwellTimer);
    dwellNode = node;
    if (!node || !node.classList.contains('sf-tile')) return;
    dwellTimer = setTimeout(() => {
      if (dwellNode === node && !covered()) markTile(node);
    }, SEEN_MS);
  }

  // ---- Clicks and hovers --------------------------------------------------

  const liking = new WeakSet(); // posts whose like is on its way

  async function toggleLike(it, sync) {
    if (!it || liking.has(it)) return;
    const on = !it.liked;
    const flip = (v) => {
      it.liked = v;
      if (it.likes != null) it.likes += v ? 1 : -1;
      sync();
    };
    liking.add(it);
    flip(on);
    const ok = await likeMedia(it.pk, on, it.token, it.kind === 'reel' && cur === 'reels' ? undefined : 'feed_timeline');
    liking.delete(it);
    if (!ok) flip(!on);
  }

  function syncEverywhere(it) {
    const art = nodeOf(it.pk);
    if (art && art.matches('.sf-post')) syncPost(art, it);
    const kept = art && art.querySelector('.sf-tsaved');
    if (kept) kept.hidden = !it.saved;
    if (postPlayer.open && list()[postPlayer.pi] === it) syncActions();
  }

  const plainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

  // ---- Saving (saving.js) --------------------------------------------------

  const { toggleSave, hoverSave, closeSaveTo, leave, closeNewCollection, onSaveKey } = SinstaSaving({
    button, plainClick, syncEverywhere, PLUS, CLOSE, CHECK,
    playerOpen: () => postPlayer.open,
    closePlayer: () => closePlayer(),
  });

  content.addEventListener('click', (e) => {
    const node = e.target.closest('[data-pk]');
    const it = itemOf(node);
    if (!it) return;
    const act = e.target.closest('[data-act]');
    if (act) {
      e.preventDefault();
      e.stopPropagation();
      const a = act.dataset.act;
      if (a === 'like') toggleLike(it, () => syncEverywhere(it));
      else if (a === 'save') toggleSave(it, act);
      else if (a === 'tags') act.toggleAttribute('data-on', toggleTags(node.querySelector('.sf-track'), it, 'cover'));
      else if (a === 'seen') {
        const h = home();
        if (h) h.setSeen(it.code, h.seenAt(it.code) === undefined);
        syncSeen(node, it);
        syncStatus();
      } else if (a === 'comments') openPlayer(shown.indexOf(it), { comments: true });
      return;
    }
    // Links (names, tags) open in place, through Instagram's router.
    const a = e.target.closest('a[href]');
    if (a && !a.classList.contains('sf-tile')) {
      if (!plainClick(e)) return;
      e.preventDefault();
      if (a.classList.contains('sf-act')) toInstagram(a.getAttribute('href'));
      go(a.getAttribute('href'));
      return;
    }
    if (node.classList.contains('sf-tile')) {
      if (!plainClick(e)) return; // Ctrl/⌘-click: a new tab
      e.preventDefault();
      e.stopPropagation();
      openPlayer(shown.indexOf(it));
      return;
    }
    // A list post opens in the player too (unless that click selected text).
    if (!String(getSelection())) openPlayer(shown.indexOf(it));
  });

  // Hovering a grid tile plays it silently, as the app's grids do.
  let previewTile = null;
  let hovered = null; // the post under the pointer
  const previews = new WeakMap(); // .sr-preview host -> its video

  function stopPreview() {
    if (!previewTile) return;
    const host = previewTile.querySelector('.sr-preview');
    if (host) unload(previews.get(host));
    previewTile = null;
    ahead.soon(); // (made again, for the next hover)
  }

  // A slide's smallest video still sharp on its tile, as it loads soonest.
  function tileVideo(s) {
    const px = (content.clientWidth || window.innerWidth) / cols() * (window.devicePixelRatio || 1);
    return s && s.video ? ((s.videos || []).find((v) => v.width >= px) || { url: s.video }).url : null;
  }

  // The tile under the pointer, playing its photo's video if it has one,
  // shown once its first frame is in.
  function startPreview(a) {
    previewTile = a;
    const src = tileVideo(itemOf(a)?.slides[slideOf(a)]);
    const cell = a.querySelector('.sf-track').children[slideOf(a)];
    if (!src || !cell) return;
    const v = ahead.take(a, cell, src) || shadowVideo({ muted: true, loop: true, playsInline: true, preload: 'auto', src }, 'cover');
    const host = Object.assign(hostOf(v), { className: 'sr-preview' });
    previews.set(host, v);
    for (const type of ['playing', 'suspend', 'error']) v.addEventListener(type, () => (type === 'playing' && host.classList.add('sr-on'), ahead.soon())); // (those near it, held back meanwhile)
    if (host.parentNode !== cell) cell.append(host);
    playOnceReady(v, () => previewTile === a && cell.contains(host));
  }

  content.addEventListener('pointerover', (e) => {
    const node = e.target.closest('[data-pk]');
    hovered = node;
    if (e.pointerType !== 'touch') dwell(node);
    if (node && e.target.closest('.sf-mark')) syncSeen(node, itemOf(node)); // "seen 5m ago" moves on
    if (scrub && scrub.node !== node) endScrub();
    const a = node && node.classList.contains('sf-tile') ? node : null;
    if (a === previewTile) return;
    stopPreview();
    if (!a) return;
    nearCells(a);
    if (e.pointerType !== 'touch') startPreview(a);
  });

  content.addEventListener('pointerleave', () => {
    hovered = null;
    dwell(null);
    endScrub();
    stopPreview();
  });

  // ---- Loading ------------------------------------------------------------

  function fetchPage(view, after) {
    if (view === 'reels') return reelsPage(after);
    if (view === 'explore') return explorePage(after);
    if (isProfile(view)) {
      const { user, tab } = profileOf(view);
      return tab ? profileTabPage(user, tab, after) : profilePage(user, after);
    }
    if (isSearch(view)) return searchPage(view.slice('search:'.length), after);
    if (isPost(view)) return postPage(view.slice('post:'.length));
    return feedPage(view === 'algo' ? 'home' : view, after, !after && JUMP_VIEWS.has(view) ? Math.min(FIRST_PAGE + (hidingSeen(view) ? Sinsta.stored.reach(view) : 0), JUMP_MAX) : undefined); // (see FIRST_PAGE)
  }

  // How many posts to ask for from the top of the view's feed to jump past
  // its run of seen posts (see JUMP_VIEWS), or 0 to fetch its next page.
  // Not past the run's limit, where the feed pauses anyway.
  function jumpSize(view, f) {
    if (!JUMP_VIEWS.has(view) || f.jumpless || !f.after || !hidingSeen(view)) return 0;
    const run = seenRun(view);
    if (run < JUMP_AFTER) return 0;
    const size = Math.min(f.items.length + Math.min(f.runLimit - run, JUMP_STEP), JUMP_MAX);
    return size - f.items.length >= JUMP_AFTER ? size : 0;
  }

  let pageAt = 0; // when the last feed page was asked for
  let pageTimer = 0;
  let autoPages = 0; // pages fetched since the last scroll, keyboard or touch

  // `auto`: fetched to fill the screen, not because the reader asked.
  async function loadMore(view = cur, auto = false) {
    const f = feed(view);
    if (f.loading || f.ended || f.unavailable) return;
    // A view's first page comes at once; later ones keep their distance.
    const fresh = !f.items.length || !!f.stored; // nothing loaded in this page yet
    const wait = fresh ? 0 : pageAt + PAGE_GAP_MS - Date.now();
    if (wait > 0) {
      clearTimeout(pageTimer);
      pageTimer = setTimeout(() => loadMore(view, auto), wait);
      return;
    }
    pageAt = Date.now();
    if (auto) autoPages++;
    f.loading = true;
    f.failed = false;
    if (view === cur) syncStatus();
    // Right after a page load Instagram's session tokens may not be in the
    // page yet; give them a few tries before giving up.
    const jump = jumpSize(view, f);
    const first = !jump && !f.after;
    // A profile's first page, just fetched for its card, isn't asked again.
    let page = fresh && !jump && isProfile(view) && !profileOf(view).tab ? Sinsta.heldProfilePage(profileOf(view).user) : null;
    // Not when Instagram has pushed back: retrying is what gets sessions flagged.
    for (let attempt = 0; attempt < 3 && !page && !(attempt && Sinsta.heldBack()); attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1000 * attempt));
      page = jump ? await feedPage(view, null, jump) : await fetchPage(view, f.after);
    }
    f.loading = false;
    // A jump's page starts at the top again: what follows the last post
    // already loaded is new. (Posts newer than the first wait for a reload,
    // as they do anyway.) If it shares none, the feed has changed under
    // us: page from where we were.
    if (jump && page) {
      let last = -1;
      page.items.forEach((it, i) => {
        if (f.known.has(it.pk)) last = i;
      });
      if (last < 0) {
        f.jumpless = true;
        loadMore(view, auto);
        return;
      }
      page = { items: page.items.slice(last + 1), after: page.after };
      // Asking again would get the same answer.
      if (!page.items.length) f.jumpless = true;
    }
    if (!page) {
      f.failed = true;
      // A home view that never loaded falls back to Instagram's page.
      if (view !== 'reels' && fresh) f.unavailable = 'failed';
      schedule();
      if (view === cur) syncStatus();
      return;
    }
    // Algo needs the feed to say whom you follow; without that it can't
    // tell suggestions apart, so Instagram's page (filtered by its labels)
    // takes over.
    if (view === 'algo' && fresh && page.items.length && page.items.every((it) => it.following === null)) {
      f.unavailable = 'unclassified';
      schedule();
      return;
    }
    if (first) Sinsta.stored.put(view, page.items);
    // What was stored gives way to what came, the posts both have keeping
    // their pictures: in Instagram's ranking it comes after; in time order
    // it takes its place, newer posts on top, once their pictures are in
    // (no empty tile where a stored one showed), unless the reader has
    // moved since it showed: then their place is kept (see render). The
    // newer ones are marked, and counted while above the view (newer.js).
    const old = new Map(f.stored ? f.items.map((it) => [it.pk, it]) : []);
    const timed = f.stored && !RANKED.has(view);
    const latest = Math.max(0, ...[...old.values()].map((it) => it.takenAt || 0));
    const news = page.items.filter((it) => !old.has(it.pk) && visible(view, it));
    const moved = () => movedAt >= f.stored && old.size && page.items.some((it) => old.has(it.pk));
    if (timed && !moved() && news.length && view === cur && active) {
      f.loading = true;
      const loads = news.slice(0, 12).map((it) => {
        const img = photo(it.slides[0], isGrid() ? tileWidth() : oneList.width(it));
        img.loading = 'eager'; // (it isn't on the page yet)
        ready.set(it.slides[0], img);
        return img.decode().catch(() => {});
      });
      await Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 3000))]);
      f.loading = false;
    }
    const top = timed && !moved();
    if (timed) f.newer = new Set(news.filter((it) => (it.takenAt || 0) > latest).map((it) => it.pk));
    if (timed && view !== cur) f.scroll = 0; // (its order changed while away)
    if (f.stored) {
      page = { ...page, items: page.items.map((it) => (old.has(it.pk) ? Sinsta.stored.renew(old.get(it.pk), it) : it)) };
      if (!RANKED.has(view)) Object.assign(f, { items: [], known: new Set() });
      f.stored = false;
    }
    const at = top && view === cur && (inline() ? window.scrollY : root.scrollTop);
    for (const it of page.items) {
      if (f.known.has(it.pk)) continue;
      f.known.add(it.pk);
      f.items.push(it);
    }
    f.after = page.after;
    f.ended = !f.after;
    if (JUMP_VIEWS.has(view) && home()) Sinsta.stored.reached(view, f.items, (it) => (belongs(view, it) ? home().seenAt(it.code) !== undefined : null), JUMP_AFTER);
    if (view === cur && active) render();
    else schedule(); // (a profile's grid may go in now: see spot)
    for (const art of content.querySelectorAll('.sf-post.sf-video')) startListVideo(art); // (one that failed, from its new address)
    if (top && view === cur) {
      if (inline()) window.scrollTo(0, at);
      else root.scrollTop = at;
    }
    if (f.newer.size && view === cur && active) newer.show(f.newer); // (it goes at once if none is above)
    openLinkedPost();
    if (view === cur) syncStatus();
    fill();
    if (postPlayer.open && view === cur) grow();
  }

  // A link to one reel (/reels/<code>/) puts it first in the grid and
  // plays it.
  async function openLinked(code) {
    const f = feed('reels');
    let it = f.items.find((i) => i.code === code);
    if (!it) {
      it = await reelByCode(code);
      if (!it || cur !== 'reels' || !active) return;
      const known = f.items.find((i) => i.pk === it.pk);
      if (known) it = known;
      else {
        f.known.add(it.pk);
        f.items.unshift(it);
        render(true);
      }
    }
    if (cur === 'reels' && active) openPlayer(shown.indexOf(it));
  }

  // Arriving at a post's own page opens it in the player, once it's loaded
  // (see sync). The player takes over Instagram's entry for the page, so
  // Back leaves both. `back`: the link was followed from another of
  // Instagram's pages, which closing the player goes back to (else it goes
  // to the post's author: see closePlayer).
  let linkedPost = null; // { view, back }
  function openLinkedPost() {
    if (!linkedPost || linkedPost.view !== cur || !active || postPlayer.open || !shown.length) return;
    const { back } = linkedPost;
    linkedPost = null;
    openPlayer(0, { replace: true, back });
  }

  // "Open post" means Instagram's own page for it: its address stops
  // opening the player (until the page reloads).
  function toInstagram(href) {
    const code = postCode(new URL(href, location.href).pathname);
    if (code) feed(`post:${code}`).unavailable = 'asked';
  }

  // At the end of the feed (which the query reports for sure) there is no
  // further back to look.
  // Where Algo stops, Explore goes on: Instagram picks its posts separately
  // (none in common with Algo's, measured). Say so, and offer it.
  const EXPLORE_WHY = "Explore has more from accounts you don't follow: popular posts, often from big accounts, and it keeps going.";
  function exploreButton() {
    const b = el('button', { type: 'button', className: 'sr-retry' }, 'More in Explore');
    b.addEventListener('click', () => {
      setExploreMode('grid');
      go('/explore/');
    });
    return b;
  }

  function caughtUpButtons(f) {
    const row = el('div', { className: 'sf-actions-row' });
    if (cur === 'algo') row.append(exploreButton());
    if (!f.ended) {
      // Algo isn't in time order: there's no "back".
      const further = el('button', { type: 'button', className: 'sr-retry' }, cur === 'algo' ? 'Look further' : 'Look further back');
      further.addEventListener('click', () => {
        f.runLimit = seenRun(cur) + RUN_LIMIT;
        syncStatus();
        fill();
      });
      row.append(further);
    }
    const all = el('button', { type: 'button', className: 'sr-retry' }, "Show posts you've seen");
    all.addEventListener('click', () => {
      const h = home();
      if (h) h.showSeen();
    });
    row.append(all);
    return row;
  }

  let statusKey = '';
  function syncStatus() {
    if (!cur) return;
    const f = feed(cur);
    const run = seenRun(cur);
    const h = home();
    const count = hidingSeen(cur) ? f.items.filter((it) => belongs(cur, it) && seenBefore(cur, it)).length : 0;
    if (h) h.setHiddenCount(count);
    const hidden = count > 0;
    // Redrawing it would wake the MutationObserver, which runs this again.
    const waiting = !f.loading && !f.failed && !f.ended && paused() && run < f.runLimit;
    const key = [cur, f.loading, f.failed, f.ended, run, f.runLimit, hidden, waiting].join('|');
    if (key === statusKey) return;
    statusKey = key;
    status.replaceChildren();
    if (f.loading) {
      if (run && cur === 'algo') {
        status.append(el('p', {}, hidingSeen(cur) ? `Looking for suggestions you haven't seen… (skipped ${run})`
          : `Skipping posts from accounts you follow… (${run})`));
      }
      else if (run) status.append(el('p', {}, `Looking for posts you haven't seen… (skipped ${run})`));
      status.append(el('span', { className: 'sr-spinner' }));
    } else if (f.failed) {
      const retry = el('button', { type: 'button', className: 'sr-retry' }, 'Try again');
      retry.addEventListener('click', () => loadMore());
      status.append(el('p', {}, cur === 'reels' ? "Couldn't load reels." : "Couldn't load more posts."), retry);
    } else if (waiting) {
      status.append(el('p', {}, run ? `Scroll for more (skipped ${run} you've seen)` : 'Scroll for more'));
    } else if (run >= f.runLimit && cur === 'algo' && hidden) {
      status.append(el('p', { className: 'sf-strong' }, `No new suggestions in the last ${run} posts.`), el('p', {}, EXPLORE_WHY), caughtUpButtons(f));
    } else if (run >= f.runLimit && cur === 'algo') {
      const further = el('button', { type: 'button', className: 'sr-retry' }, 'Look further');
      further.addEventListener('click', () => {
        f.runLimit = seenRun(cur) + RUN_LIMIT;
        syncStatus();
        fill();
      });
      status.append(el('p', { className: 'sf-strong' }, `No suggestions in the last ${run} posts.`), el('p', {}, EXPLORE_WHY),
        el('div', { className: 'sf-actions-row' }, exploreButton(), further));
    } else if (run >= f.runLimit) {
      status.append(el('p', { className: 'sf-strong' }, `You're caught up: the last ${run} posts were ones you've seen.`), caughtUpButtons(f));
    } else if (f.ended) {
      if (hidden) {
        status.append(el('p', { className: 'sf-strong' }, isSearch(cur) ? "You're caught up: you've seen the rest of the results."
          : inline() ? "You're caught up: you've seen the rest of their posts."
            // Algo isn't in time order, and asking again from the top brings
            // the same suggestions: there's no further back, just no more.
            : cur === 'algo' ? "You're caught up: you've seen the rest of Instagram's suggestions for now."
              : "You're caught up: that's as far back as this feed goes."), ...(cur === 'algo' ? [el('p', {}, EXPLORE_WHY)] : []), caughtUpButtons(f));
      }
      else if (cur === 'algo') {
        status.append(el('p', {}, "That's all Instagram suggests for now."), el('p', {}, EXPLORE_WHY),
          el('div', { className: 'sf-actions-row' }, exploreButton()));
      }
      else if (!isPost(cur)) status.append(el('p', {}, cur === 'reels' || cur === 'explore' || isSearch(cur) ? "That's all Instagram has for now."
        : inline() ? "That's all of their posts." : "That's as far back as this feed goes."));
    }
    // While Algo skips posts to find a suggestion (loading, between pages,
    // or waiting for a scroll), Explore has more at once.
    if (cur === 'algo' && run && run < f.runLimit && !f.ended && !f.failed) {
      status.append(el('p', {}, EXPLORE_WHY), el('div', { className: 'sf-actions-row' }, exploreButton()));
    }
  }

  // Keep a screen and a half of posts below the fold (unless paused after a
  // long run of seen ones): fetch the next page if the bottom is near. Past
  // AUTO_PAGES without the reader moving (seen posts hidden, or Algo skipping
  // followed accounts, leave few posts per page), wait for them to scroll;
  // but till the screen is full there's nothing to scroll: up to FILL_PAGES.
  const below = () => content.getBoundingClientRect().bottom - viewBox().bottom; // < 0: the screen isn't full
  const paused = () => autoPages >= FILL_PAGES || (autoPages >= AUTO_PAGES && below() > 0);
  function fill() {
    if (!active || !cur) return;
    const f = feed(cur);
    if (f.loading || f.ended || f.failed || f.unavailable || seenRun(cur) >= f.runLimit) return;
    if (below() >= viewBox().height * 1.5) return;
    if (paused()) {
      syncStatus();
      return;
    }
    loadMore(cur, true);
  }
  // The reader moving on lets the feed fetch again.
  const moved = () => {
    movedAt = performance.now();
    const was = autoPages;
    autoPages = 0;
    if (was < AUTO_PAGES) return;
    syncStatus();
    fill();
  };
  for (const type of ['wheel', 'touchmove', 'pointerdown']) window.addEventListener(type, moved, { passive: true, capture: true });
  root.addEventListener('pointermove', (e) => {
    if (e.movementX || e.movementY) movedAt = performance.now();
  }, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'PageDown', 'End', ' ', 'j'].includes(e.key)) moved();
  }, true);

  root.addEventListener('scroll', () => (fill(), ahead.moved(), newer.reached()), { passive: true });
  window.addEventListener('scroll', () => inline() && (fill(), ahead.moved(), newer.reached()), { passive: true });
  window.addEventListener('resize', () => {
    measuredAt = 0;
    // Photos kept from an earlier size (see picture) included: the browser
    // loads the right size for each, showing the one it has until then.
    for (const img of content.querySelectorAll(`.sf-cell > ${PHOTO}[srcset]`)) img.sizes = img.closest('.sf-tile') ? tileWidth() : oneList.width(itemOf(img.closest('.sf-post')));
    if (postPlayer.open) sizeStage();
    schedule();
  });

  // ---- Player (player.js) -------------------------------------------------

  const postPlayer = SinstaPlayer({
    get cur() {
      return cur;
    },
    get active() {
      return active;
    },
    get shown() {
      return shown;
    },
    get prefs() {
      return prefs;
    },
    get listWatch() {
      return listWatch;
    },
    get gridWatch() {
      return gridWatch;
    },
    get previewTile() {
      return previewTile;
    },
    get popped() {
      return popped;
    },
    set popped(v) {
      popped = v;
    },
    home, feed, button, content, root, isPost, schedule, save, render, loadMore, toInstagram, syncSeen, visible,
    link, compact, others, richText, slideOf, trackOf, cellAt, fillCells, syncDots, watchTracks, listVideos, stopListVideo, nodeOf,
    previews, stopPreview, unload, toggleLike, syncEverywhere, plainClick,
    toggleSave, hoverSave, closeSaveTo, closeNewCollection, onSaveKey,
    HEART, CLOSE, COMMENT, LINK, BOOKMARK,
  });
  const { openPlayer, closePlayer, list, syncActions, sizeStage, grow, restorePlayer } = postPlayer;

  // ---- Surface keys -------------------------------------------------------

  // While the surface is up, scrolling keys scroll it rather than reaching
  // Instagram's hidden page; G switches list and grid, − / + change the
  // number of columns, and L, C and S act on the post under the pointer.
  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
  window.addEventListener('keydown', (e) => {
    if (!cur || covered() || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const take = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    // G also works over Instagram's own Reels player (Reels' list).
    if ((e.key === 'g' || e.key === 'G') && (active || cur === 'reels')) {
      take();
      setLayout(isGrid() ? 'list' : 'grid');
      return;
    }
    if (!active) return;
    if (e.key === '-' || e.key === '+' || e.key === '=') {
      take();
      if (isGrid()) setColumns(cols() + (e.key === '-' ? -1 : 1));
      return;
    }
    const it = hovered && hovered.isConnected ? itemOf(hovered) : null;
    if (it && (e.key === 'l' || e.key === 'L')) {
      take();
      toggleLike(it, () => syncEverywhere(it));
      return;
    }
    if (it && (e.key === 'c' || e.key === 'C')) {
      take();
      openPlayer(shown.indexOf(it), { comments: true });
      return;
    }
    if (it && (e.key === 's' || e.key === 'S')) {
      take();
      toggleSave(it, hovered.querySelector('[data-act="save"]'));
      return;
    }
    // Inline, the keys scroll the page, as usual; in the settings, they press.
    if (!SCROLL_KEYS.has(e.key) || (t.closest && t.closest('#sinsta-settings')) || inline() || oneList.key(e)) return;
    e.stopPropagation();
    // Scroll it here unless it has the focus itself, so that Space on a
    // focused button (the column count, a like) scrolls rather than presses.
    if (t !== root) {
      root.focus({ preventScroll: true });
      e.preventDefault();
      const page = root.clientHeight * 0.85;
      const by = { ArrowUp: -80, ArrowDown: 80, PageUp: -page, PageDown: page, ' ': e.shiftKey ? -page : page };
      if (e.key === 'Home') root.scrollTo({ top: 0 });
      else if (e.key === 'End') root.scrollTo({ top: root.scrollHeight });
      else root.scrollBy({ top: by[e.key] });
    }
  }, true);

  // Instagram's page keeps running under the surface; keep it silent. (Our
  // own videos sit in closed shadow roots, so their events don't get here;
  // the story viewer's do, and are left alone.)
  document.addEventListener('play', (e) => {
    const v = e.target;
    if (!active || inline() || !v.closest || !v.closest('main')) return;
    v.muted = true;
    v.pause();
  }, true);

  // ---- Wiring -------------------------------------------------------------

  // The Home link in Instagram's sidebar (Reels is gone from it, see
  // content.js). Links in Instagram's own (hidden) page are skipped, though
  // they keep their layout.
  function navLink() {
    for (const svg of document.querySelectorAll('svg[aria-label="Home"]')) {
      const a = svg.closest('a');
      if (a && !root.contains(a) && !a.closest('main, #sinsta-bar') && getComputedStyle(a).visibility === 'visible') return a;
    }
    return null;
  }

  // Where the surface goes. Instagram's sidebar widens over the page on
  // hover, from a fixed layer (z-index 10) inside the app's own stacking
  // context (z-index 0). In <body> the surface would cover the whole app,
  // widened sidebar included; in that context, at z-index 1, it stays under
  // the sidebar and over the page.
  function surfaceHost() {
    let layer = navLink();
    while (layer && layer !== document.body) {
      const cs = getComputedStyle(layer);
      if (cs.position === 'fixed' && cs.zIndex !== 'auto') break;
      layer = layer.parentElement;
    }
    for (let e = layer && layer.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.position !== 'static' && cs.zIndex !== 'auto') return e;
    }
    return document.body;
  }

  // Instagram's sidebar is fixed on the left (or, in narrow windows, a bar
  // along the bottom); the surface fills the rest. The sidebar widens over
  // the surface while the pointer is on it, so its width then isn't the room
  // it takes: keep the last measurement (or, before the first, take the
  // width it has narrow, twice the centre of its icons, which stay put), and
  // measure again once the pointer has left and it has narrowed. Found
  // wider than its icons need with the pointer off it, it may still be
  // narrowing (or, before any measurement saw the pointer on it, never have
  // been watched): that's taken only if it stays so.
  let measured = false;
  let leaveWatched = null;
  let wideAt = 0; // when it was first found wide with the pointer off it
  let wideLast = 0; // and last
  let wideTimer = 0;
  let lastLeft = 0; // the width taken last
  // Measure again once the sidebar would have narrowed.
  const lookAgain = () => { measuredAt = 0; clearTimeout(wideTimer); wideTimer = setTimeout(() => { measuredAt = 0; schedule(); }, 450); };
  function measure() {
    if (Date.now() - measuredAt < 1000) return;
    const navA = navLink();
    if (!navA) return;
    let layer = navA;
    while (layer && layer !== document.body && getComputedStyle(layer).position !== 'fixed') layer = layer.parentElement;
    if (layer && layer !== document.body && layer.matches(':hover') && layer.getBoundingClientRect().height > window.innerHeight / 2) {
      if (leaveWatched !== layer) {
        leaveWatched = layer;
        // It takes about 100 ms to narrow again; measure once it has.
        layer.addEventListener('mouseleave', () => {
          leaveWatched = null;
          measuredAt = Date.now() - 700; // and nothing measures before then
          setTimeout(() => {
            measure();
            schedule(); // (a profile's grid follows the measurement)
          }, 320);
        }, { once: true });
      }
      const svg = !measured && navA.querySelector('svg');
      if (svg) {
        const r = svg.getBoundingClientRect();
        root.style.setProperty('--sr-left', `${Math.round(r.left + r.right)}px`);
      }
      return;
    }
    measuredAt = Date.now();
    let left = 0;
    let bottom = 0;
    for (let e = navA; e && e !== document.body; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.width && r.height > window.innerHeight / 2 && r.width < window.innerWidth / 2) left = Math.max(left, r.right);
      else if (r.height && r.top > window.innerHeight / 2) bottom = Math.max(bottom, window.innerHeight - r.top);
      if (getComputedStyle(e).position === 'fixed') break;
    }
    const svg = navA.querySelector('svg');
    const narrow = svg ? svg.getBoundingClientRect().left + svg.getBoundingClientRect().right : 0;
    if (narrow && left > narrow + 8) {
      // (Sightings more than a moment apart don't add up.)
      const now = Date.now();
      if (now - wideLast > 600) wideAt = now;
      wideLast = now;
      if (now - wideAt < 400) return lookAgain(); // keeping the last measurement
    } else wideLast = 0;
    // Taken a little wider than its icons need, it may have been in its last
    // steps narrowing: look again too, once for each such width.
    if (narrow && left > narrow + 1 && left !== lastLeft) lookAgain();
    lastLeft = left;
    measured = true;
    for (const n of [root, float]) {
      n.style.setProperty('--sr-left', `${Math.round(left)}px`);
      n.style.setProperty('--sr-bottom', `${Math.round(bottom)}px`);
    }
  }

  // The surface usually goes up before Instagram has drawn its sidebar, so
  // into <body>, where it would cover the sidebar when it widens. Move it
  // into the sidebar's stacking context once that's there (checked at most
  // once a second), keeping its place.
  let hostedAt = 0;
  let rehostTimer = 0;
  function rehost() {
    const wait = hostedAt + 1000 - Date.now();
    if (wait > 0) {
      // Look again then, in case nothing else wakes the sync.
      if (!rehostTimer) rehostTimer = setTimeout(() => {
        rehostTimer = 0;
        schedule();
      }, wait);
      return;
    }
    hostedAt = Date.now();
    if (!navLink()) return;
    const host = surfaceHost();
    if (host === root.parentElement) return;
    const top = root.scrollTop;
    const focused = root.contains(document.activeElement);
    host.append(root);
    root.scrollTop = top;
    if (focused) root.focus({ preventScroll: true });
  }

  // A profile's grid and search results', in Instagram's page (inline.js).
  const { spot, place: placeInline, unplace: unplaceInline, syncWait } = SinstaInline({
    get prefs() {
      return prefs;
    },
    root, feed, isProfile, profileOf, isSearch, isInline, comingProfile, measure, schedule, save,
  });

  // Whether the surface shows this view: home views, Explore, search results
  // and profiles unless their feed couldn't be loaded (or, on a profile or
  // search results, until there's a spot for it in Instagram's page), Reels
  // in the grid layout.
  function wants(view) {
    if (!view) return false;
    if (view === 'reels') return isGrid();
    if (isInline(view) && !spot(view)) return false;
    return !feed(view).unavailable;
  }

  // Search (see exploreMode): Instagram's page, its box alone. Using the
  // box turns the page into recent searches or results, with a Back button
  // beside it; until then, and after Back, the Explore grid under it hides.
  let keptRow = null; // the box's row, kept visible
  function syncSearch() {
    const input = searchOnly() ? document.querySelector('main input') : null;
    const main = input && input.closest('main');
    let row = input;
    while (row && row.parentElement && row.parentElement !== main && row.parentElement.getBoundingClientRect().height < 120) row = row.parentElement;
    if (input && focusSearch) {
      focusSearch = false;
      store('search');
      input.focus();
    }
    const searching = !!input && (document.activeElement === input || !!input.value || !!row.querySelector('svg[aria-label="Back"]'));
    const keep = input && !searching ? row : null;
    if (keptRow && keptRow !== keep) keptRow.removeAttribute('data-sinsta-keep');
    keptRow = keep;
    if (keep) keep.setAttribute('data-sinsta-keep', '');
    document.documentElement.toggleAttribute('data-sinsta-search', !!keep);
  }

  function sync() {
    queued = false;
    if (!loaded) return; // (see load)
    const view = viewOf();
    setTitle('view', viewTitle(view));
    // Arriving at /reels/<code>/ from elsewhere means a link to that reel.
    // Within the tab, Instagram's own player rewrites the path as it plays.
    const path = nav.here().pathname;
    const wasOn = lastPath !== null && /^\/reels(\/|$)/.test(lastPath);
    const linked = path !== lastPath && !wasOn && path.match(/^\/reels\/([\w-]+)\/?$/);
    // Arriving at a post's own page means a link to it (unless it's the
    // player's own entry, as on Back). Followed from another page here, not
    // come back to with Back or Forward, closing the player goes back there.
    if (path !== lastPath) {
      linkedPost = isPost(view) && !nav.data('player') ? { view, back: lastPath !== null && !popped } : null;
    }
    popped = false;
    lastPath = path;

    let restore = false;
    if (view !== cur) {
      if (cur && active) feed(cur).scroll = root.scrollTop;
      closePlayer();
      cur = view;
      shownKey = '';
      statusKey = '';
      restore = true;
      newer.hide();
      setWatchRoot(inline() ? null : root);
    }
    syncSearch();
    const want = wants(view);
    syncWait(view, want);
    const inl = want && inline();
    const html = document.documentElement;
    html.toggleAttribute('data-sinsta-surface', want && !inl);
    html.toggleAttribute('data-sinsta-inline', inl);
    // Between the surface and a profile, the same box moves.
    if (want && root.isConnected && root.classList.contains('sf-inline') !== inl) {
      root.remove();
      if (!inl) unplaceInline();
    }
    if (want) root.classList.toggle('sf-inline', inl);
    if (want && !root.isConnected && document.body) {
      if (inl) placeInline(view);
      else {
        unplaceInline();
        surfaceHost().append(root);
      }
      active = true;
      measuredAt = 0;
      render(true);
      if (!inl) {
        measure();
        root.scrollTop = feed(view).scroll;
        root.focus({ preventScroll: true });
        for (const v of document.querySelectorAll('main video')) {
          v.muted = true;
          v.pause();
        }
      }
    } else if (!want && (root.isConnected || active)) {
      // (Inline, Instagram may have taken the box away with its page.)
      if (cur && !restore) feed(cur).scroll = root.scrollTop;
      stopPreview(), ahead.clear();
      closePlayer();
      for (const art of content.querySelectorAll('.sf-post')) {
        stopListVideo(art);
        listWatch.unobserve(art);
      }
      content.replaceChildren();
      shownKey = '';
      root.remove();
      unplaceInline();
      active = false;
    } else if (want && inl) {
      active = true;
      placeInline(view);
      render();
    } else if (want) {
      active = true;
      rehost();
      measure();
      render();
      if (restore) root.scrollTop = feed(view).scroll;
    }
    if (want) {
      const f = feed(view);
      if ((!f.items.length || f.stored) && !f.loading && !f.failed) loadMore(view);
      else fill();
      syncStatus();
    } else {
      // A profile or search results not in yet load now, rather than once
      // Instagram's grid is in, to go in as soon as there's a spot (see
      // spot): a profile once its page says it's one, or at once for an
      // account whose posts show here.
      const coming = isInline(view) ? view : !view && comingProfile();
      const f = coming && feed(coming);
      const known = () => Object.values(feeds).some((g) => g.items.some((it) => it.username === profileOf(coming).user));
      if (f && (!f.items.length || f.stored) && !f.loading && !f.failed && !f.unavailable && (view || known())) loadMore(coming);
    }
    // Over Instagram's own Reels player, the tab bar floats at the top.
    const floating = view === 'reels' && !want;
    if (floating && !float.isConnected && document.body) {
      document.body.append(float);
      measuredAt = 0;
      measure();
    } else if (!floating && float.isConnected) {
      float.remove();
    }
    if (linked && want) openLinked(linked[1]);
    openLinkedPost();
    if (postPlayer.pending && !nav.data('player')) postPlayer.pending = null;
    if (postPlayer.pending) restorePlayer(postPlayer.pending, false);
    syncControls();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  }

  function save() {
    try {
      if (storage) storage.set({ [KEY]: prefs });
      else localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  // Nothing is drawn until the preferences, stored pages and seen posts are read.
  async function load() {
    let stored = null;
    let old = null;
    const pages = Sinsta.stored.load();
    try {
      if (storage) {
        const got = await storage.get([KEY, OLD_KEY]);
        stored = got[KEY];
        old = got[OLD_KEY];
      } else {
        stored = JSON.parse(localStorage.getItem(KEY) || 'null');
        old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      }
    } catch (_) {}
    if (stored) prefs = { ...prefs, ...stored, cols: { ...prefs.cols, ...(stored.cols || {}) } };
    else if (old) {
      // The Reels grid's settings: its column count and sound carry over.
      prefs.layout = old.grid === false ? 'list' : 'grid';
      if (old.columns) prefs.cols.reels = old.columns;
      for (const k of ['muted', 'volume']) if (k in old) prefs[k] = old[k];
    }
    await Promise.all([pages, home() && home().ready]);
    loaded = true;
    shownKey = '';
    schedule();
  }

  // For content.js: where the tab bar goes, and whether Instagram's page
  // is covered.
  Sinsta.surface = {
    // Go to one of Instagram's pages from over the surface or the player.
    leave,
    // The surface's header, or (over Instagram's Reels player) the floating
    // box; null where the bar belongs on Instagram's page.
    barHost(view) {
      if ((view === cur || (view === 'profile' && inline())) && active) return header;
      if (view === 'reels') return float;
      return null;
    },
    active: () => active,
    // Whether the view is inline, in a profile's page.
    inline: () => active && inline(),
    // Whether /explore/ is Search, Instagram's box alone (see exploreMode).
    searchOnly: () => searchOnly(),
    toTop: () => (active && !inline() ? root.scrollTo({ top: 0 }) : window.scrollTo(0, 0)),
    // Explore as its grid, not Search (as the tab bar's link does).
    exploreGrid: () => setExploreMode('grid'),
    // content.js changed what shows (seen posts, favourites, a new visit).
    changed() {
      const h = home();
      const visit = h && h.visitStart();
      if (visit !== visitAt) {
        visitAt = visit;
        for (const f of Object.values(feeds)) f.runLimit = RUN_LIMIT;
      }
      // On a tab switch content.js starts the visit first; the switch
      // itself redraws.
      if (!active || viewOf() !== cur) {
        schedule();
        return;
      }
      render();
      syncStatus();
      fill();
    },
  };

  syncControls();
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true });
  window.addEventListener('popstate', schedule);
  // Search's box taking or losing the focus (see syncSearch).
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  load();
})();
