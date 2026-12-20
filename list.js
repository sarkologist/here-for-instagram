// The list, one post at a time: each post has the surface to itself, sized to
// fit it, and scrolling always comes to rest on one (the browser's own scroll
// snapping, see list.css). The tab bar and stories share the first post's
// screen, and what the feed has to say (loading, caught up) has the last one.
// A post's buttons are beside it. On a profile the list sits in Instagram's
// page under the profile's header and tabs, scrolling the page with the same
// posts and keys; on search results and saved posts it scrolls freely, with
// the buttons over the posts. feed.js makes this once, giving it the parts of
// the surface it uses (`surface`).
Sinsta.list = (surface) => {
  'use strict';

  const { el } = Sinsta;
  const { root, header, content, status, inline, isGrid, timeline, shape, compact } = surface;
  const EDGE = 16; // px around a post, as in list.css
  const SIDE = 66; // px its buttons take beside it (--sf-side)
  const FIRST_MIN = 320; // px the first post needs beside the tab bar, else it has its own screen
  let going = null; // the node a key press is scrolling to, so that quick presses add up
  const on = () => root.isConnected && timeline();
  const page = () => inline(); // (the window scrolls instead of the surface)

  // Where the surface or page is scrolled to, and scrolling it there.
  const at = () => (page() ? window.scrollY : root.scrollTop);
  const scrollTo = (top, behavior = 'instant') => (page() ? window.scrollTo({ top, behavior }) : root.scrollTo({ top, behavior }));
  const maxTop = () => (page() ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight) : root.scrollHeight - root.clientHeight);

  // How wide a post shows, for picking its photo's size.
  function width(it) {
    if (page() && !timeline()) return `${Math.min(470, window.innerWidth)}px`;
    const w = (root.clientWidth || window.innerWidth) - 2 * EDGE - SIDE;
    const room = page() ? window.innerHeight - (parseFloat(root.style.getPropertyValue('--sr-bottom')) || 0) : root.clientHeight;
    return `${Math.ceil(Math.min(w, (room - 2 * EDGE) * shape(it)))}px`;
  }

  // A new post's buttons go from over its photos to beside them, under its
  // author's picture, with the likes and comments counted under theirs.
  function side(art, it) {
    if (!timeline()) return;
    const acts = art.querySelector('.sf-acts');
    acts.className = 'sf-side';
    for (const b of acts.querySelectorAll('[data-act="like"], [data-act="comments"]')) b.append(el('span', { className: 'sf-n' }));
    acts.prepend(el('a', { className: 'sf-who', href: `/${it.username}/`, ariaLabel: it.username }, el('img', { src: it.pic || '', alt: '', loading: 'lazy' })));
    acts.append(...acts.querySelectorAll('a.sf-act, .st-btn')); // after Save
    // A click between two of them doesn't open the post.
    acts.addEventListener('click', (e) => {
      if (!e.target.closest('a, button')) e.stopPropagation();
    });
    for (const n of art.querySelectorAll('.sf-likes, .sf-all')) n.remove();
    art.append(acts);
  }

  // The post's likes and comments, as they are now.
  function count(art, it) {
    const put = (sel, text) => {
      const n = art.querySelector(sel);
      if (n && n.textContent !== text) n.textContent = text;
    };
    put('.sf-likes', it.likes != null ? `${it.likes.toLocaleString('en')} like${it.likes === 1 ? '' : 's'}` : '');
    put('[data-act="like"] .sf-n', it.likes != null ? compact(it.likes) : '');
    put('[data-act="comments"] .sf-n', it.comments ? compact(it.comments) : '');
  }

  // The first post's room is what the tab bar and stories leave.
  const sizes = new ResizeObserver(() => {
    if (!on()) going = null; // (gone from the page mid-scroll, without a scrollend)
    const top = header.offsetHeight;
    const share = !page() && root.clientHeight - top >= FIRST_MIN;
    root.toggleAttribute('data-sf-share', share);
    root.style.setProperty('--sf-top', `${top}px`);
    // On its way to a post, which has moved: there at once.
    const to = going && on() && stops().find((s) => s.node === going);
    if (to) scrollTo(to.top);
  });
  sizes.observe(header);
  sizes.observe(root);

  // The posts either side of the one showing load their photo before they're
  // scrolled to: left to itself, a lazy one waits until it is on screen.
  const near = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      near.unobserve(e.target);
      for (const img of e.target.querySelectorAll('.sf-cell > img[loading="lazy"]')) img.loading = 'eager';
    }
  }, { root: null, rootMargin: '100% 0px' });

  // ---- Moving a post at a time ----------------------------------------------

  // Where scrolling comes to rest, in order: [{ node, top }].
  function stops() {
    const box = page() ? { top: 0, height: window.innerHeight } : root.getBoundingClientRect();
    const max = maxTop(), y = at();
    const middle = (n) => {
      const r = n.getBoundingClientRect();
      return Math.round(Math.max(0, Math.min(max, y + (r.top + r.bottom) / 2 - (box.top + box.height / 2))));
    };
    const posts = [...content.children];
    const own = !page() && root.hasAttribute('data-sf-share') ? posts.slice(1) : posts;
    const rest = posts.length ? [status] : [];
    return [{ node: header, top: 0 }, ...[...own, ...rest].map((node) => ({ node, top: middle(node) }))];
  }

  const nearest = (all, top) => all.reduce((best, s, i) => (Math.abs(s.top - top) < Math.abs(all[best].top - top) ? i : best), 0);

  root.addEventListener('scrollend', (e) => {
    if (!page() && e.target === root) going = null;
  });
  window.addEventListener('scrollend', () => {
    if (page()) going = null;
  });
  for (const type of ['wheel', 'pointerdown']) {
    root.addEventListener(type, () => (going = null), { passive: true });
    window.addEventListener(type, () => page() && (going = null), { passive: true });
  }

  function step(by) {
    const all = stops();
    const from = all.findIndex((s) => s.node === going);
    const to = all[Math.max(0, Math.min(all.length - 1, (from < 0 ? nearest(all, at()) : from) + by))];
    if (Math.abs(to.top - at()) < 1) return;
    going = to.node;
    scrollTo(to.top, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
  }

  const BY = { ArrowUp: -1, PageUp: -1, ArrowDown: 1, PageDown: 1 };

  return {
    width,
    side,
    count,
    // (Inline, a compact surface is as tall as its posts: all would be near.)
    watch: (art) => timeline() && near.observe(art),
    unwatch: (art) => near.unobserve(art), // (a redraw: else it keeps the post)
    reset: () => (going = null), // (another view: its posts are gone)
    // A scrolling key moves a post; false leaves it to the surface.
    key(e) {
      const by = e.key === ' ' ? (e.shiftKey ? -1 : 1) : BY[e.key];
      if (!on() || !by) return false;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat || !going) step(by); // (held down, a post at a time)
      return true;
    },
    // Back to the top: measure the posts just drawn first, or the browser
    // keeps its snap at the status under the old ones (see pick in people.js).
    top() {
      if (!on()) return false;
      stops();
      going = null;
      scrollTo(0);
      return true;
    },
    // The posts are about to be drawn again, some gone or new ones above: the
    // one showing stays, else the next one left after it takes its place.
    keep() {
      if (!on() || !content.children.length) return null;
      const all = stops();
      const { node } = all[nearest(all, at())];
      const posts = [...content.children];
      const from = node === header ? 0 : node === status ? posts.length : posts.indexOf(node);
      const pks = posts.slice(from).map((n) => n.dataset.pk);
      return () => {
        going = null;
        const left = new Map([...content.children].map((n) => [n.dataset.pk, n]));
        const to = left.get(pks.find((pk) => left.has(pk))) || (node === status && status) || content.lastElementChild;
        // At the top stays at the top, unless newer posts came in above.
        const stop = (node !== header || to !== content.firstElementChild) && stops().find((s) => s.node === to);
        scrollTo(stop ? stop.top : 0);
      };
    },
    // Posts about to be added at the end: someone waiting there, past the last
    // post, gets the first of them (the browser would keep them at the end).
    growing() {
      if (!on() || !content.children.length) return () => {};
      const all = stops();
      const last = content.lastElementChild;
      const waiting = all[nearest(all, at())].node === status || going === status;
      return () => {
        const next = last.nextElementSibling;
        if (!waiting || !next) return;
        going = null;
        scrollTo(stops().find((s) => s.node === next).top);
      };
    },
  };
};
