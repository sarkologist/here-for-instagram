// A carousel's track: a post's photos side by side, scrolling sideways,
// in the grid, the list and the player (feed.js, player.js).
Sinsta.tracks = (() => {
  'use strict';

  const { el, PHOTO, laterBehind, keepBehind, putBehind } = Sinsta; // (page.js)
  const SETTLE_MS = 150; // ms without scrolling after which a carousel has come to rest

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

  const pending = new WeakMap(); // loading photo -> latest fallback
  function finishPhoto(e) {
    const img = e.target;
    if (e.type === 'error') pending.get(img)?.();
    pending.delete(img);
    img.removeEventListener('load', finishPhoto);
    img.removeEventListener('error', finishPhoto);
  }

  // Grid hover. Decode a loaded photo before switching. A progressive
  // JPEG can paint as it arrives over a copy of the previous photo.
  function scrubTo(t, j, visit, active, video) {
    const img = t.children[j].querySelector(PHOTO);
    const show = (i) => { t.scrollLeft = i * t.clientWidth; };
    const from = cellAt(t);
    const previous = t.children[from].querySelector(PHOTO);
    if (previous?.complete && previous.naturalWidth) visit.good = from;
    if (img?.complete) {
      if (img.naturalWidth) decoded(img).then(() => {
        if (active() && visit.want === j && img.naturalWidth) show(j);
      });
      // With no photo yet, keep navigation (including videos) available.
      else if (video || visit.good == null) show(j);
      return;
    }
    if (img) {
      putBehind(t.children[j], img, t.children[from]);
      // The copy goes away on error too. Return to the last loaded
      // photo unless another hover or a swipe has taken over.
      if (!video) {
        pending.set(img, () => {
          if (active() && visit.want !== -1 && cellAt(t) === j && visit.good != null) show(visit.good);
        });
        img.addEventListener('error', finishPhoto);
        img.addEventListener('load', finishPhoto);
      }
    }
    show(j);
  }

  // Cell i and `span` cells either side get their photo, `make(slide)`,
  // loaded now (lazily they would wait until scrolled into view, and show
  // blank while they load), and, unless `decode` is false, decoded.
  // Decoding is for what the reader is about to flip to: Firefox decodes at
  // the photo's full size and keeps that, some 5–40 MB a photo, so every
  // carousel in a long grid decoded ahead ran a tab out of memory.
  function fillCells(t, it, i, make, span = 1, decode = true) {
    for (let j = Math.max(0, i - span); j <= Math.min(it.slides.length - 1, i + span); j++) {
      const c = t.children[j];
      let img = c.querySelector(PHOTO); // (a cell may hold tags before its photo)
      if (!img) {
        img = make(it.slides[j]);
        img.loading = 'eager';
        c.append(img);
        keepBehind(c, img, laterBehind.get(img));
      }
      if (decode) decoded(img);
    }
  }

  // `img` decoded: a promise. Asked for again once settled, as Firefox
  // drops what it decoded of a photo not drawn for a while, and a new size
  // may load another of its files (asking again of one decoded answers
  // within a frame).
  const decodes = new WeakMap(); // photo -> its decode() under way
  function decoded(img) {
    let p = decodes.get(img);
    if (!p) {
      p = (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => decodes.delete(img));
      decodes.set(img, p);
    }
    return p;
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

  return { trackOf, cellAt, fillCells, scrubTo, decoded, syncDots, watchTracks };
})();
