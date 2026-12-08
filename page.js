// The page: going places through Instagram's router, the history entries
// the post player and the story viewer give posts and stories, the tab's
// title, and helpers for the elements the extension adds.
Object.assign(Sinsta, (() => {
  'use strict';

  // Navigate through Instagram's own router (no page reload). In Firefox the
  // event has to be created in the page's world for its router to read it.
  function go(url) {
    try {
      const page = window.wrappedJSObject || window;
      const clone = (o) => (typeof cloneInto === 'function' ? cloneInto(o, window) : o);
      page.history.pushState(clone({}), '', url);
      page.dispatchEvent(new page.PopStateEvent('popstate', clone({ state: {} })));
    } catch (_) {
      location.assign(url);
    }
  }

  // ---- History -------------------------------------------------------------

  // The player and the story viewer give each post and story its own
  // history entry, at Instagram's own address for it (/p/<code>/,
  // /stories/<name>/<pk>/), so Back and Forward go through them as through
  // pages. Instagram's router is never told: the entries are pushed without
  // a popstate, and the popstates that land on them, or come back from them
  // to where they were opened (the base), stop here, before Instagram's own
  // listener (this one is registered at document start). To Instagram, and
  // to here(), the page stays on the base.
  const nav = (() => {
    const SESSION = Math.random().toString(36).slice(2);
    const owners = {}; // 'player', 'story': { restore(data), leave() }
    const bases = new Map(); // base id -> Instagram's state on the base entry
    let bids = 0;
    let entry = null; // { s, href, routed }: the current entry, while it's ours
    let known = location.href; // where Instagram's router last was
    let relaying = false;
    const page = () => window.wrappedJSObject || window;
    const clone = (o) => (typeof cloneInto === 'function' ? cloneInto(o, window) : o);

    function ours(state) {
      try {
        const s = state && typeof state.sinsta === 'string' && JSON.parse(state.sinsta);
        return s && s.session === SESSION && owners[s.owner] ? s : null;
      } catch (_) {
        return null;
      }
    }

    function write(s, url, push) {
      page().history[push ? 'pushState' : 'replaceState'](clone({ sinsta: JSON.stringify(s) }), '', url);
      entry = { s, href: location.href };
    }

    // What `owner` shows is now at `url`, described by `data` (for restore).
    // A new entry, unless the current one is already there (as after Back);
    // `how`: 'push' makes one even at the same address, 'replace' takes over
    // Instagram's entry instead (for a page that opens straight into it, so
    // Back leaves both at once).
    function at(owner, url, data, how) {
      try {
        const href = new URL(url, location.href).href;
        const cur = entry;
        if (cur && cur.s.owner === owner) {
          const same = how !== 'push' && (cur.href === href || cur.routed);
          write({ ...cur.s, depth: cur.s.depth + (same ? 0 : 1), data }, url, !same);
          return;
        }
        const base = here().href;
        const bid = cur ? cur.s.bid : ++bids;
        if (!cur) bases.set(bid, page().history.state);
        write({ session: SESSION, owner, base, bid, depth: cur ? cur.s.depth + 1 : 1, data }, url, !(how === 'replace' && !cur));
      } catch (e) {
        console.warn('Here for Instagram: history', e);
      }
    }

    // `owner` has closed. `step`: closed by the person, which is a step of
    // its own, back on the base's address, so Back from there reopens what
    // it closed on. Otherwise it closed for a page Instagram goes on to,
    // from which Back comes back.
    function done(owner, step) {
      const cur = entry;
      if (!cur || cur.s.owner !== owner) return;
      entry = null;
      if (!step) return;
      try {
        const st = bases.has(cur.s.bid) ? bases.get(cur.s.bid) : null;
        page().history.pushState(st, '', cur.s.base);
      } catch (e) {
        console.warn('Here for Instagram: history', e);
      }
      known = location.href;
    }

    // Instagram is on another page (Back from it landed on one of ours): it
    // goes back to the base as from that page, and what was showing opens on
    // it again.
    function route(s) {
      const h = page().history;
      h.replaceState(bases.has(s.bid) ? bases.get(s.bid) : null, '', s.base);
      entry = { s, href: location.href, routed: true };
      let init;
      try {
        init = clone({});
        init.state = h.state;
      } catch (_) {
        init = clone({ state: {} });
      }
      relaying = true;
      try {
        page().dispatchEvent(new (page().PopStateEvent)('popstate', init));
      } finally {
        relaying = false;
      }
      known = location.href;
    }

    window.addEventListener('popstate', (e) => {
      if (relaying) return;
      const s = ours(e.state);
      const was = entry;
      if (s) {
        e.stopImmediatePropagation();
        if (was && was.s.owner !== s.owner) owners[was.s.owner].leave();
        entry = { s, href: location.href };
        if (!was && known !== s.base) route(s);
        owners[s.owner].restore(s.data);
        return;
      }
      entry = null;
      // Back (or, after closing, Forward) to the base: Instagram is there already.
      const home = was && location.href === was.s.base;
      if (was) owners[was.s.owner].leave();
      known = location.href;
      if (home) e.stopImmediatePropagation();
    }, true);

    // Instagram going on to another page while one of ours was current.
    new MutationObserver(() => {
      if (entry && location.href !== entry.href) {
        const owner = entry.s.owner;
        entry = null;
        owners[owner].leave();
      }
      if (!entry) known = location.href;
    }).observe(document, { childList: true, subtree: true });

    // The address Instagram is on: the base while one of ours is current.
    function here() {
      return new URL(entry && location.href === entry.href ? entry.s.base : location.href);
    }

    return {
      at,
      done,
      here,
      own: (owner, handlers) => { owners[owner] = handlers; },
      // The current entry's data, if it's `owner`'s.
      data: (owner) => (entry && entry.s.owner === owner ? entry.s.data : null),
    };
  })();

  // ---- Page title ----------------------------------------------------------

  // The tab's title says what's on it: the story in the viewer, else the
  // post in the player, else the view (a tab bar's, Search, a search, a
  // profile). Where none is ours (a post's own page) it's Instagram's own.
  // Instagram names a profile, then soon says just "Instagram" again, as it
  // does everywhere: ours goes back over it each time.
  const title = (() => {
    const layers = { story: null, player: null, view: null };
    const named = new Map(); // username -> Instagram's title for the profile
    let theirs = null; // the title Instagram last set
    let mine = null; // the title last set here
    function apply() {
      if (document.title !== mine) {
        theirs = document.title;
        const m = theirs.match(/\(@([\w.]+)\)/);
        if (m) named.set(m[1], theirs);
      }
      const top = layers.story || layers.player || layers.view;
      const want = !top ? theirs
        : top.user ? named.get(top.user) || `@${top.user} • Instagram`
          : `${top} • Instagram`;
      if (want === null || document.title === want) return;
      document.title = want;
      mine = document.title; // (unchanged while there's no <head> yet)
    }
    new MutationObserver(apply).observe(document, { childList: true, subtree: true });
    // What `layer` ('story', 'player', 'view') shows now: a text, or
    // { user } for a profile (Instagram's title for it, once it has set
    // one); null for nothing.
    return (layer, what) => {
      layers[layer] = what || null;
      apply();
    };
  })();

  // ---- DOM helpers --------------------------------------------------------

  // Every element the extension adds carries the id of the copy that made
  // it. Reloading or updating the extension runs it again in tabs already
  // open, where the previous copy's elements stay behind, dead (a second
  // tab bar, a second end-of-feed note); this copy removes them.
  const GEN = Math.random().toString(36).slice(2);
  const mark = (node) => {
    node.setAttribute('data-sinsta-gen', GEN);
    return node;
  };
  for (const node of document.querySelectorAll('[data-sinsta-gen]')) {
    if (node.getAttribute('data-sinsta-gen') !== GEN) node.remove();
  }

  function el(tag, props, ...kids) {
    const node = mark(Object.assign(document.createElement(tag), props));
    node.append(...kids);
    return node;
  }

  // A video inside a closed shadow root, so scripts that scan the page's videos
  // don't find it (one extension paired ours with Instagram's hidden player,
  // clipped its bottom and re-routed its clicks). Returns the video; style and
  // place its host, from hostOf().
  // A copy of what `src` (a picture, or such a copy) shows, cropped to fill
  // `box` as object-fit: cover does, to go behind a picture still loading.
  // Drawn now from what is already decoded: nothing to load, where a CSS
  // background or a second <img> of the same URL may load it again (as
  // with DevTools' Disable Cache), showing nothing meanwhile.
  function stillOf(src, box) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(box.offsetWidth * dpr));
    const h = Math.max(1, Math.round(box.offsetHeight * dpr));
    const c = el('canvas', { className: 'sr-still', width: w, height: h });
    const sw = src.naturalWidth || src.width;
    const sh = src.naturalHeight || src.height;
    const k = Math.max(w / sw, h / sh);
    try {
      c.getContext('2d').drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
    } catch {}
    return c;
  }

  // A post's photo as an <img> choosing among Instagram's sizes
  // (`slide.thumbs`, largest first) for `sizes`, loaded lazily.
  const slideOfImg = new WeakMap(); // <img> -> the slide it shows
  function photo(slide, sizes) {
    const img = el('img', { alt: '', loading: 'lazy', decoding: 'async' });
    slideOfImg.set(img, slide);
    if (slide.thumbs.length) {
      img.src = slide.thumbs[slide.thumbs.length - 1].url;
      img.srcset = slide.thumbs.map((c) => `${c.url} ${c.width}w`).join(', ');
      img.sizes = sizes;
    }
    return img;
  }
  // Whether loaded `img` of `slide` is sharp at `width` CSS px (or is the
  // largest there is). Drawn at another size it is left as it is: its
  // `sizes` unchanged, it loads nothing; any change to src, srcset or sizes
  // has Firefox decode it again before the next frame (some 5 ms a photo).
  function sharpFor(slide, img, width) {
    const got = (slide.thumbs.find((c) => c.url === img.currentSrc) || {}).width || img.naturalWidth;
    return got >= Math.min(width * (window.devicePixelRatio || 1), slide.thumbs.length ? slide.thumbs[0].width : 0);
  }

  // Pictures behind a cell's photo while it loads, so it never shows empty.
  // A cell's photo is its <img> that isn't one of these.
  const PHOTO = 'img:not(.sf-behind)';
  const behind = new WeakMap(); // cell -> what is behind its photo
  const laterBehind = new WeakMap(); // a photo -> an <img> to keep behind it, once in its cell
  // What cell `c` shows: its photo once in, else what is behind it.
  function shownIn(c) {
    const img = c.querySelector(PHOTO);
    return img && img.complete && img.naturalWidth ? img : behind.get(c);
  }
  // `node` behind cell `c`'s photo `img` until it is in (or fails).
  function setBehind(c, img, node) {
    const was = behind.get(c);
    if (was) was.replaceWith(node);
    else {
      c.prepend(node);
      const clear = () => {
        const s = behind.get(c);
        if (s && s.parentNode === c) s.remove(); // (not where a redraw has since moved it)
        behind.delete(c);
      };
      img.addEventListener('load', clear, { once: true });
      img.addEventListener('error', clear, { once: true });
    }
    behind.set(c, node);
  }
  // Puts what cell `from` shows behind cell `c`, until its photo `img` is in.
  function putBehind(c, img, from) {
    const src = shownIn(from);
    if (src) setBehind(c, img, stillOf(src, c));
  }
  // Keeps `was`, a loaded <img> of the same photo (from before a redraw),
  // behind `img` until it is in: nothing to load or draw again.
  function keepBehind(c, img, was) {
    laterBehind.delete(img);
    if (!was || (img.complete && img.naturalWidth)) return;
    was.className = 'sf-behind';
    setBehind(c, img, was);
  }

  function shadowVideo(props, fit) {
    const host = el('div');
    const v = el('video', props);
    Object.assign(v.style, { display: 'block', width: '100%', height: '100%', objectFit: fit });
    host.attachShadow({ mode: 'closed' }).append(v);
    return v;
  }
  const hostOf = (v) => v.getRootNode().host;

  function unload(v) {
    if (!v) return;
    v.pause();
    v.removeAttribute('src');
    v.load();
    hostOf(v).remove();
  }

  // Videos made ahead, hidden, for posts on screen, so one played (a
  // hovered tile) starts at once. Behind what shows: only once the view has
  // been still a moment and every picture on screen is in; one at a time,
  // each only to its first frames (preload metadata), given up if the view
  // moves first; at most MAX, nearest the pointer first. Once there are MAX,
  // the farthest gives way to any of the NEAR nearest the pointer not made
  // yet, so they follow it (fewer than MAX, so that one isn't given up and
  // made again at each small move). `spots()`: the posts on screen,
  // [{ key, cell, src }], or null while a picture is loading or nothing
  // should (the one loading then given up). take(): a spot's video, if made
  // and not failed, its own from then on. moved(): the view moved. clear():
  // it was drawn afresh.
  function videosAhead(spots, { STILL_MS = 150, MAX = 8, NEAR = 4 } = {}) {
    const made = new Map(); // key -> <video>, hosted in its cell
    let loading = null;
    let timer = 0;
    let at = { x: innerWidth / 2, y: innerHeight / 2 };
    addEventListener('pointermove', (e) => {
      at = { x: e.clientX, y: e.clientY };
      if (!timer) soon(); // (after a spell when nothing should load)
    }, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => soon());
    const away = (cell) => {
      const r = cell.getBoundingClientRect();
      return Math.hypot(r.left + r.width / 2 - at.x, r.top + r.height / 2 - at.y);
    };
    const drop = (k, v) => {
      made.delete(k);
      if (loading === v) loading = null;
    };
    const giveUp = (keep) => {
      for (const [k, v] of made) {
        if (keep(k, v)) continue;
        drop(k, v);
        unload(v);
      }
    };
    function step() {
      timer = 0;
      const on = spots();
      if (!on) return giveUp((k, v) => v !== loading && hostOf(v).isConnected);
      const want = new Map(on.filter((s) => s.cell && s.src).map((s) => [s.key, s]));
      giveUp((k, v) => {
        const s = want.get(k);
        return s && hostOf(v).parentNode === s.cell && v.getAttribute('src') === s.src;
      });
      if (loading) return;
      const near = [...want.values()].map((s) => ({ s, d: away(s.cell) })).sort((a, b) => a.d - b.d).map(({ s }) => s);
      const next = (made.size < MAX ? near : near.slice(0, NEAR)).find((s) => !made.has(s.key));
      if (!next) return;
      if (made.size >= MAX) {
        const far = near.findLast((s) => made.has(s.key)).key;
        giveUp((k) => k !== far);
      }
      const v = shadowVideo({ muted: true, loop: true, playsInline: true, preload: 'metadata', src: next.src }, 'cover');
      hostOf(v).className = 'sr-preview';
      next.cell.append(hostOf(v));
      made.set(next.key, (loading = v));
      const done = () => {
        if (loading !== v) return;
        loading = null;
        if (!timer) step(); // (else it's due)
      };
      for (const type of ['loadeddata', 'suspend', 'stalled', 'error']) v.addEventListener(type, done, { once: true });
    }
    function soon() {
      clearTimeout(timer);
      timer = setTimeout(step, STILL_MS);
    }
    function moved() {
      giveUp((k, v) => v !== loading);
      soon();
    }
    function clear() {
      giveUp(() => false);
      soon();
    }
    function take(key, cell, src) {
      const v = made.get(key);
      if (!v) return null;
      drop(key, v);
      if (!v.error && hostOf(v).parentNode === cell && v.getAttribute('src') === src) return v;
      unload(v);
      return null;
    }
    return { soon, moved, clear, take };
  }

  // A seekbar with the time beside it, for whichever video attach() was last
  // given. It follows playback every frame and seeks as it is dragged.
  function seekbar() {
    const input = el('input', { type: 'range', className: 'sinsta-seek', min: 0, max: 1, step: 'any', value: 0, title: 'Seek' });
    const clock = el('span', { className: 'sinsta-clock' });
    const row = el('div', { className: 'sinsta-seekrow' }, input, clock);
    let video = null;
    let raf = 0;
    let pressed = false;
    let text = '';
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    function sync() {
      raf = video ? requestAnimationFrame(sync) : 0;
      if (!video) return;
      const d = video.duration;
      const t = video.currentTime;
      const next = d ? `${fmt(t)} / ${fmt(d)}` : '';
      if (next !== text) clock.textContent = text = next;
      // Writing the value during a press on the slider can cancel it in Firefox.
      if (!pressed) {
        const v = String(d ? t / d : 0);
        if (input.value !== v) input.value = v;
      }
    }
    input.addEventListener('pointerdown', () => { pressed = true; });
    window.addEventListener('pointerup', () => { pressed = false; }, true);
    input.addEventListener('input', () => {
      if (video && video.duration) video.currentTime = Number(input.value) * video.duration;
    });
    // Let go of focus, so the player's keys (arrows, space) work again.
    input.addEventListener('change', () => input.blur());
    function attach(v) {
      video = v;
      if (video && !raf) raf = requestAnimationFrame(sync);
      if (!video) {
        cancelAnimationFrame(raf);
        raf = 0;
        clock.textContent = text = '';
        input.value = '0';
      }
    }
    return { row, attach };
  }

  // Playback speeds, slowest first; shift(rate, ±1) is the next one along.
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  function shiftSpeed(rate, delta) {
    const i = SPEEDS.indexOf(rate);
    return SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? SPEEDS.indexOf(1) : i) + delta))];
  }
  // The next speed up for a click, back to the slowest after the fastest.
  const cycleSpeed = (rate) => SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length];
  function setRate(video, rate) {
    // load() resets playbackRate to the default, so set both.
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  }
  const speedLabel = (rate) => `${rate}×`;

  // Show a full-window overlay in the browser's top layer, so it covers
  // whatever Instagram stacks with z-index (in narrow or zoomed windows,
  // parts of its hidden feed otherwise show through).
  function onTop(node) {
    document.body.append(node);
    if (!node.showPopover || node.matches(':popover-open')) return;
    node.popover = 'manual';
    node.showPopover();
  }

  function icon(paths) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = mark(document.createElementNS(NS, 'svg'));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  // How long ago a unix time was, as Instagram writes it: 5m, 3h, 2d, 4w.
  function ago(seconds) {
    const mins = Math.max(1, Math.round((Date.now() / 1000 - seconds) / 60));
    if (mins < 60) return `${mins}m`;
    if (mins < 60 * 24) return `${Math.round(mins / 60)}h`;
    if (mins < 60 * 24 * 7) return `${Math.floor(mins / 60 / 24)}d`;
    return `${Math.floor(mins / 60 / 24 / 7)}w`;
  }

  // ---- Zoom ----------------------------------------------------------------

  // Pinch-zoomed in, two-finger scrolling pans the page. The wheel handlers
  // (the feed's carousels, the player, the story viewer) leave it alone, and
  // the sideways scrollers stop scrolling so that it reaches the page
  // (zoom.css). Clicks, keys and dots still turn photos and stories.
  const zoomed = () => !!window.visualViewport && visualViewport.scale > 1.01;
  if (window.visualViewport) {
    const sync = () => document.documentElement.toggleAttribute('data-sinsta-zoomed', zoomed());
    visualViewport.addEventListener('resize', sync);
    sync();
  }

  // Whether scrolling `t` moves `node`: not a carousel's track what lies over
  // its photos, which it holds still (.sf-over).
  const scrollMoves = (t, node) => {
    const over = node.closest('.sf-over');
    return t === document || !t.contains || (t.contains(node) && !(over && over.parentElement === t));
  };

  // Where `box`, opened from `from` in the list's column of buttons (list.js),
  // goes: beside the column, not over the other buttons, and on the side away
  // from the photo if there's room. Null if `from` is anywhere else.
  function besideColumn(from, box) {
    const column = from.closest('.sf-side');
    if (!column) return null;
    const c = column.getBoundingClientRect();
    const r = from.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    return {
      top: Math.max(8, Math.min((r.top + r.bottom - h) / 2, window.innerHeight - h - 8)),
      left: c.right + 8 + w + 8 <= window.innerWidth ? c.right + 8 : Math.max(8, c.left - w),
    };
  }

  return { zoomed, scrollMoves, besideColumn, go, nav, title, mark, el, stillOf, photo, slideOfImg, sharpFor, laterBehind, keepBehind, putBehind, PHOTO, shadowVideo, hostOf, unload, videosAhead, seekbar, shiftSpeed, cycleSpeed, setRate, speedLabel, onTop, icon, ago };
})());
