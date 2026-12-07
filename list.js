// The list, one post at a time: each post has the surface to itself, sized to
// fit it, and scrolling always comes to rest on one (the browser's own scroll
// snapping, see list.css). The tab bar and stories share the first post's
// screen, and what the feed has to say (loading, caught up) has the last one.
// On profiles and search results, which sit in Instagram's page, the list
// scrolls freely. feed.js makes this once, giving it the parts of the surface
// it uses (`surface`).
Sinsta.list = (surface) => {
  'use strict';

  const { root, header, content, status, inline, isGrid, shape } = surface;
  const EDGE = 16; // px around a post, as in list.css
  const FIRST_MIN = 320; // px the first post needs beside the tab bar, else it has its own screen
  let going = null; // the node a key press is scrolling to, so that quick presses add up
  const on = () => root.isConnected && !inline() && !isGrid();

  // How wide a post shows, for picking its photo's size.
  function width(it) {
    if (inline()) return `${Math.min(470, window.innerWidth)}px`;
    const w = (root.clientWidth || window.innerWidth) - 2 * EDGE;
    const h = (root.clientHeight || window.innerHeight) - 2 * EDGE;
    return `${Math.ceil(Math.min(w, h * shape(it)))}px`;
  }

  // The first post's room is what the tab bar and stories leave.
  const sizes = new ResizeObserver(() => {
    if (!on()) going = null; // (gone from the page mid-scroll, without a scrollend)
    const top = header.offsetHeight;
    const share = root.clientHeight - top >= FIRST_MIN;
    root.toggleAttribute('data-sf-share', share);
    root.style.setProperty('--sf-top', `${top}px`);
    // On its way to a post, which has moved: there at once.
    const to = going && on() && stops().find((s) => s.node === going);
    if (to) root.scrollTo({ top: to.top, behavior: 'instant' });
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
  }, { root, rootMargin: '100% 0px' });

  // ---- Moving a post at a time ----------------------------------------------

  // Where scrolling comes to rest, in order: [{ node, top }].
  function stops() {
    const box = root.getBoundingClientRect();
    const max = root.scrollHeight - root.clientHeight;
    const middle = (n) => {
      const r = n.getBoundingClientRect();
      return Math.round(Math.max(0, Math.min(max, root.scrollTop + (r.top + r.bottom) / 2 - (box.top + root.clientHeight / 2))));
    };
    const posts = [...content.children];
    const own = root.hasAttribute('data-sf-share') ? posts.slice(1) : posts;
    const rest = posts.length ? [status] : [];
    return [{ node: header, top: 0 }, ...[...own, ...rest].map((node) => ({ node, top: middle(node) }))];
  }

  const nearest = (all, top) => all.reduce((best, s, i) => (Math.abs(s.top - top) < Math.abs(all[best].top - top) ? i : best), 0);

  root.addEventListener('scrollend', (e) => {
    if (e.target === root) going = null;
  });
  for (const type of ['wheel', 'pointerdown']) root.addEventListener(type, () => (going = null), { passive: true });

  function step(by) {
    const all = stops();
    const from = all.findIndex((s) => s.node === going);
    const to = all[Math.max(0, Math.min(all.length - 1, (from < 0 ? nearest(all, root.scrollTop) : from) + by))];
    if (Math.abs(to.top - root.scrollTop) < 1) return;
    going = to.node;
    root.scrollTo({ top: to.top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  const BY = { ArrowUp: -1, PageUp: -1, ArrowDown: 1, PageDown: 1 };

  return {
    width,
    // (Inline, the surface is as tall as its posts: all would be near.)
    watch: (art) => !inline() && near.observe(art),
    // A scrolling key moves a post; false leaves it to the surface.
    key(e) {
      const by = e.key === ' ' ? (e.shiftKey ? -1 : 1) : BY[e.key];
      if (!on() || !by) return false;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat || !going) step(by); // (held down, a post at a time)
      return true;
    },
    // The posts are about to be drawn again, some gone or new ones above: the
    // one showing stays, else the next one left after it takes its place.
    keep() {
      if (!on() || !content.children.length) return null;
      const all = stops();
      const { node } = all[nearest(all, root.scrollTop)];
      const posts = [...content.children];
      const from = node === header ? 0 : node === status ? posts.length : posts.indexOf(node);
      const pks = posts.slice(from).map((n) => n.dataset.pk);
      return () => {
        going = null;
        const left = new Map([...content.children].map((n) => [n.dataset.pk, n]));
        const to = left.get(pks.find((pk) => left.has(pk))) || (node === status && status) || content.lastElementChild;
        // At the top stays at the top, unless newer posts came in above.
        const stop = (node !== header || to !== content.firstElementChild) && stops().find((s) => s.node === to);
        root.scrollTo({ top: stop ? stop.top : 0, behavior: 'instant' });
      };
    },
    // Posts about to be added at the end: someone waiting there, past the last
    // post, gets the first of them (the browser would keep them at the end).
    growing() {
      if (!on() || !content.children.length) return () => {};
      const all = stops();
      const last = content.lastElementChild;
      const waiting = all[nearest(all, root.scrollTop)].node === status || going === status;
      return () => {
        const next = last.nextElementSibling;
        if (!waiting || !next) return;
        going = null;
        root.scrollTo({ top: stops().find((s) => s.node === next).top, behavior: 'instant' });
      };
    },
  };
};
