// A profile's grid, search results' and saved posts', which feed.js draws in Instagram's
// page (inline) in place of Instagram's own: where it goes, and, until it can
// go in, holding Instagram's page back. feed.js makes this once, giving it the
// parts of the surface it uses (`surface`).
const SinstaInline = (surface) => {
  'use strict';

  const { root, feed, isProfile, profileOf, isSearch, isSaved, isInline, comingProfile, measure, schedule, save } = surface;
  const { savedIn } = Sinsta.views;
  const REPLACED = 'data-sinsta-replaced';
  const LOADING = 'svg[aria-label^="Load"], [role="progressbar"], [data-visualcompletion="loading-state"]'; // Instagram's

  const tiles = () => [...document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]')].filter((a) => !root.contains(a));
  const lcaOf = (a, b) => {
    let x = a;
    while (x && !x.contains(b)) x = x.parentElement;
    return x;
  };
  // Steps up from `a` to its ancestor `b`.
  const depth = (a, b) => {
    let n = 0;
    for (let x = a; x && x !== b; x = x.parentElement) n++;
    return n;
  };
  const kindOf = (view) => (isSearch(view) ? 'search' : isSaved(view) ? 'saved' : 'profile');

  // The row with the name over a page of saved posts, which follows its
  // link back to your collections. Going from one collection to another, the
  // one before's stays up a while: the same row with the same name isn't the
  // new one's, unless the name had only just come in, before the address, or
  // both may have that name (their addresses have the same) and it's still
  // there after WAIT_MS.
  let headed = null; // the last row taken: { view, row, name, slug, renamed, left }, the last two being when
  function savedHeading(view) {
    let box = document.querySelector('main a[href$="/saved/"]:not([aria-selected])');
    while (box && box.tagName !== 'MAIN' && !box.nextElementSibling) box = box.parentElement;
    const row = box && box.tagName !== 'MAIN' && box.nextElementSibling;
    if (!row || row === root || !row.textContent.trim() || row.querySelector(LOADING)) return null; // (no name: its loading, or ours)
    const now = performance.now();
    const name = row.textContent.trim();
    const slug = Sinsta.nav.here().pathname.split('/')[3];
    const was = headed;
    const same = was && was.row === row && was.name === name;
    if (same && was.view === view) {
      was.left = 0;
      return row;
    }
    if (same) {
      was.left = was.left || now;
      const early = was.renamed && was.left - was.renamed < 1000;
      if (!early && !(was.slug === slug && now - was.left > WAIT_MS - 100)) return null;
    }
    const renamed = was && was.view === view && was.name && was.name !== name ? now : 0;
    headed = { view, row, name, slug, renamed, left: 0 };
    return row;
  }

  // What the grid comes after in Instagram's page: a profile's tab that's
  // selected; search results' heading (the query); the row with the name of
  // what's saved. `tile`: the first of
  // Instagram's tiles, which the heading comes before.
  function anchorOf(view, tile) {
    if (isSaved(view)) return savedHeading(view);
    if (isSearch(view)) {
      const q = view.slice('search:'.length);
      return [...document.querySelectorAll('main h1, main h2, main span')]
        .find((n) => !n.childElementCount && n.textContent.trim() === q && (!tile || n.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING)) || null;
    }
    const { user, tab } = profileOf(view);
    return document.querySelector(`main a[href="/${user}/${tab ? `${tab}/` : ''}"][aria-selected="true"]`);
  }

  // Out of any box that clips, which would crop the grid as it reaches out
  // to the room beside the sidebar.
  function unclipped(view, box) {
    if (!isSearch(view)) return box;
    for (let e = box.parentElement; e && e.tagName !== 'MAIN'; e = e.parentElement) {
      if (getComputedStyle(e).overflowX !== 'visible') box = e;
    }
    return box;
  }

  // A profile's Posts grid: the box, after the header and the tabs, that
  // holds Instagram's tiles; search results', the box after the heading
  // (the query) that holds them, or, without such a heading, the tiles'
  // own box. How far up from the tab or heading the box they share is goes
  // in the preferences (see spot).
  function gridBlock(view) {
    const all = tiles();
    if (isSearch(view) && !all.length) return null;
    const anchor = anchorOf(view, all[0]);
    if (!isSearch(view) && !anchor) return null;
    const tile = isSearch(view) ? all[0] : all.find((a) => anchor.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (isSearch(view) && !anchor) return unclipped(view, lcaOf(all[0], all[all.length - 1]));
    const lca = tile && lcaOf(anchor.parentElement, tile);
    if (!lca) return null;
    let block = tile;
    while (block.parentElement !== lca) block = block.parentElement;
    const p = surface.prefs;
    const up = depth(anchor, lca);
    if (!p.inlineUp || p.inlineUp[kindOf(view)] !== up) {
      p.inlineUp = { ...p.inlineUp, [kindOf(view)]: up };
      save();
    }
    return unclipped(view, block);
  }

  // Where the grid goes: after Instagram's (`block`, hidden), or, while
  // that isn't there yet and the view's posts are known (from earlier, or
  // its own request answering first), after the box holding the tab or the
  // heading, as far up as the last grid was found. So what is known shows
  // under Instagram's header as soon as that is in, rather than after
  // Instagram's own grid has loaded. (Saved posts' comes right after the row
  // with the name: no grid need have been found before, and for All posts
  // Instagram may never show one.)
  // Saved posts go in without that row too, in place of all Instagram has in
  // its page, when it isn't there after WAIT_MS: still loading, or failed.
  let alone = null; // the view that did, while it's on (see syncWait)
  const has = (view) => feed(view).items.some((it) => !isSaved(view) || savedIn(view, it)); // (those taken out stay in the list, hidden)
  function spot(view) {
    const block = gridBlock(view);
    if (block) return { block, after: block };
    const known = has(view);
    const up = known && ((surface.prefs.inlineUp || {})[kindOf(view)] || (isSaved(view) ? 1 : 0));
    const anchor = up && anchorOf(view);
    if (isSaved(view) && known && !anchor) {
      if (waitFor && waitFor.view === view && performance.now() - waitFor.since >= WAIT_MS) alone = view;
      const main = alone === view && document.querySelector('main');
      return main ? { block: null, main } : null;
    }
    let after = anchor;
    for (let i = 1; after && i < up; i++) after = after.parentElement;
    if (!after || !after.parentElement || !after.parentElement.closest('main')) return null;
    // Where a box that clips holds the heading too, Instagram's grid, once
    // in, takes it (see gridBlock): wait for that rather than move then.
    return unclipped(view, after) === after ? { block: null, after } : null;
  }

  let replaced = null;
  let held = []; // what follows the grid (or is beside it, alone in the page) while it stands in for Instagram's still to come (its loading)
  function hold(nodes) {
    for (const n of held) if (!nodes.includes(n) && n !== replaced) n.removeAttribute(REPLACED);
    for (const n of nodes) if (!n.hasAttribute(REPLACED)) n.setAttribute(REPLACED, '');
    held = nodes;
  }

  function place(view) {
    const s = spot(view);
    const block = s && s.block;
    if (replaced && replaced !== block) replaced.removeAttribute(REPLACED);
    replaced = block;
    if (!s) {
      hold([]);
      return;
    }
    if (block) block.setAttribute(REPLACED, '');
    if (s.main ? root.parentElement !== s.main : s.after.nextElementSibling !== root) {
      if (s.main) s.main.append(root);
      else s.after.after(root);
    }
    const others = s.main ? [...s.main.children].filter((n) => n !== root) : [];
    if (!block && !s.main) for (let n = root.nextElementSibling; n; n = n.nextElementSibling) others.push(n);
    hold(others);
    // Instagram's profile column is narrower than the page: reach out of it
    // to the room beside the sidebar, as the surface has elsewhere.
    // (Until the sidebar has been measured, it stays in the column.)
    measure();
    const measured = root.style.getPropertyValue('--sr-left');
    if (!measured) return;
    const left = parseFloat(measured);
    // (From the parent's content box, where the box starts unshifted.)
    const parent = root.parentElement;
    const start = parent.getBoundingClientRect().left + parent.clientLeft + parseFloat(getComputedStyle(parent).paddingLeft);
    const shift = `${Math.round(left - start)}px`;
    const width = `${Math.round(document.documentElement.clientWidth - left)}px`;
    // (Only .sf-inline uses these, so the surface can't keep them when
    // Instagram takes the box away with the profile's page.)
    if (root.style.getPropertyValue('--sr-shift') !== shift) root.style.setProperty('--sr-shift', shift);
    if (root.style.getPropertyValue('--sr-width') !== width) root.style.setProperty('--sr-width', width);
  }

  function unplace() {
    if (replaced) replaced.removeAttribute(REPLACED);
    replaced = null;
    hold([]);
    root.style.removeProperty('--sr-shift');
    root.style.removeProperty('--sr-width');
  }

  // Until the surface can go in (see spot), a profile or search shows
  // neither page: not Instagram's as it was (the post just closed, the last
  // profile), nor its own loading. Instagram's shows if it settles without
  // a grid (a private profile), or after WAIT_MS. A profile's list also
  // waits for the profile's page, though it takes the surface rather than a
  // spot in it.
  const WAIT_MS = 2000;
  let waitFor = null; // { view, since }
  function syncWait(shown, want) {
    const view = shown || comingProfile();
    if (alone !== view) alone = null;
    const empty = isProfile(view) && !isInline(view) && feed(view).ended && !feed(view).items.length;
    if (want || !(isInline(view) || isProfile(view)) || empty || feed(view).unavailable) waitFor = null;
    else if (!waitFor || waitFor.view !== view) {
      waitFor = { view, since: performance.now() };
      setTimeout(schedule, WAIT_MS + 50); // (a coarse clock may not have it over yet on the dot)
    }
    const hold = !!waitFor && performance.now() - waitFor.since < WAIT_MS && !settledWithout(view);
    document.documentElement.toggleAttribute('data-sinsta-wait', hold);
  }

  // Instagram's profile is up, with nothing still loading, and no grid; or
  // nothing is saved here, which its page says.
  function settledWithout(view) {
    if (isSaved(view)) return feed(view).ended && !has(view) && !tiles().length;
    if (!isProfile(view)) return false;
    const header = document.querySelector('main header');
    return !!header && header.textContent.includes(profileOf(view).user)
      && !document.querySelector(`main article, main :is(${LOADING})`);
  }

  return { spot, place, unplace, syncWait };
};
