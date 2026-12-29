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

  // To the view's top: the surface's, or Instagram's page, whose Reels player
  // scrolls a box of its own, not the page. Return whether we were below the top.
  function scrollToTop(target) {
    if (target) {
      const moved = (target === window ? window.scrollY : target.scrollTop) > 0;
      target.scrollTo({ top: 0 });
      return moved;
    }
    let moved = window.scrollY > 0;
    window.scrollTo(0, 0);
    for (const n of document.querySelectorAll('main, main *')) {
      if (n.scrollTop > 0) {
        moved = true;
        n.scrollTop = 0;
      }
    }
    return moved;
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
    const owners = {}; // 'player', 'story': { restore(data), leave(), close() }
    const bases = new Map(); // base id -> Instagram's state on the base entry
    let bids = 0;
    let entry = null; // { s, href, routed }: the current entry, while it's ours (`routed`: see route)
    let known = location.href; // where Instagram's router last was
    let relaying = false;
    let writing = false; // one of ours is being written (see moved)
    let going = null; // { from }: closed, and on the way back to what is under it, from that address (see back)
    let closes = 0; // Escapes pressed on that way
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

    // A history call of ours, which isn't Instagram going anywhere.
    function writes(call) {
      writing = true;
      try {
        call();
      } finally {
        writing = false;
      }
    }

    function write(s, url, push) {
      writes(() => page().history[push ? 'pushState' : 'replaceState'](clone({ sinsta: JSON.stringify(s) }), '', url));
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
        arrived(); // (it is open: Escapes are for it)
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

    // Back, as something closed, to where it was opened from. That may be one
    // of ours, which shows again, but only once the browser is there: an
    // Escape pressed before that closes it too, as one just after would.
    const BACK_MS = 1000; // at most: with nothing to go back to, no popstate says so
    function back(steps = 1) {
      const way = { from: location.href };
      going = way;
      setTimeout(() => { if (going === way) arrived(); }, BACK_MS);
      page().history.go(-steps);
    }
    window.addEventListener('keydown', (e) => {
      if (!going || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closes++;
    }, true);
    function arrived() {
      going = null;
      closes = 0;
    }

    // `owner` has closed. `step`: closed by the person, which is a step of
    // its own, back on the base's address, so Back from there reopens what
    // it closed on. Otherwise it closed for a page Instagram goes on to,
    // from which Back comes back.
    function done(owner, step) {
      const cur = entry;
      if (!cur || cur.s.owner !== owner) return;
      // Closed before it was showing again: its entry is made its own again.
      if (cur.routed && location.href === cur.href) write(cur.s, cur.routed, false);
      const st = step && bases.has(cur.s.bid) ? bases.get(cur.s.bid) : null;
      // Opened over the other's entry (see cover): back to that entry,
      // which shows it again as Back would (and Forward reopens this). Till
      // its popstate comes, this entry stays current (it's still the
      // address), so nothing takes the address for a page of Instagram's.
      const under = ours(st);
      if (under) {
        back(cur.s.depth);
        return;
      }
      entry = null;
      if (!step) return;
      try {
        writes(() => page().history.pushState(st, '', cur.s.base));
      } catch (e) {
        console.warn('Here for Instagram: history', e);
      }
      known = location.href;
    }

    // As Instagram hears a popstate, it isn't to go back once more itself.
    // Its dialog for a post shared in a chat closes on any popstate, then
    // goes back unless the page is at /direct/t, which it never is: from the
    // chat box over Home, to the page before Home (or, with a link followed
    // from the player, back to the post).
    let holding = 0;
    function holdBack() {
      try {
        const h = page().history;
        const none = () => {};
        clearTimeout(holding);
        h.back = typeof exportFunction === 'function' ? exportFunction(none, window) : none;
        holding = setTimeout(() => { delete h.back; }); // (once all its listeners have heard)
      } catch (e) {
        console.warn('Here for Instagram: history', e);
      }
    }

    // Instagram is on another page (Back from it landed on one of ours): it
    // goes back to the base as from that page, and what was showing opens on
    // it again (at its own address, `routed`, till then the base's).
    function route(s) {
      const h = page().history;
      const own = location.href;
      writes(() => h.replaceState(bases.has(s.bid) ? bases.get(s.bid) : null, '', s.base));
      entry = { s, href: location.href, routed: own };
      let init;
      try {
        init = clone({});
        init.state = h.state;
      } catch (_) {
        init = clone({ state: {} });
      }
      holdBack();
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
        const left = closes;
        arrived();
        if (was && was.s.owner !== s.owner) owners[was.s.owner].leave();
        entry = { s, href: location.href };
        if (!was && known !== s.base) route(s);
        // (Not if Instagram, told by route, went on elsewhere at once.)
        if (!entry || entry.s !== s) return;
        owners[s.owner].restore(s.data);
        if (!left) return;
        owners[s.owner].close();
        if (going) closes = left - 1; // (for what comes back next)
        return;
      }
      arrived();
      entry = null;
      // Back (or, after closing, Forward) to the base: Instagram is there already.
      const home = was && location.href === was.s.base;
      if (was) owners[was.s.owner].leave();
      known = location.href;
      if (home) e.stopImmediatePropagation();
      else holdBack();
    }, true);

    // Instagram going on to another page while one of ours was current.
    function moved() {
      if (writing) return;
      if (going && location.href !== going.from) arrived(); // (Instagram went on instead)
      if (entry && location.href !== entry.href) {
        const owner = entry.s.owner;
        entry = null;
        owners[owner].leave();
      }
      if (!entry) known = location.href;
    }
    new MutationObserver(moved).observe(document, { childList: true, subtree: true });
    // As its router changes the address, which may be well before it changes
    // the page: else Back or closing meanwhile goes by where it was. (Not as
    // Back or Forward lands, which the popstate handles.)
    try {
      if (window.navigation) {
        window.navigation.addEventListener('currententrychange', (e) => {
          if (e.navigationType === 'push' || e.navigationType === 'replace') moved();
        });
      }
    } catch (_) {}

    // The address Instagram is on: the base while one of ours is current.
    function here() {
      return new URL(entry && location.href === entry.href ? entry.s.base : location.href);
    }

    return {
      at,
      done,
      back,
      here,
      get going() {
        return !!going;
      },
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
      const raw = !top ? theirs
        : top.user ? named.get(top.user) || `@${top.user} • Instagram`
          : `${top} • Instagram`;
      // document.title collapses ASCII whitespace on read. Comparing it
      // with an uncollapsed caption would make each write wake this same
      // observer again forever, without yielding to the next frame.
      if (raw === null) return;
      const want = raw.replace(/[\t\n\f\r ]+/g, ' ').replace(/^ | $/g, '');
      if (document.title === want) return;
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
  // A copy of what `src` (a picture, or such a copy) shows, fitted to
  // `box` like the original, to go behind a picture still loading.
  // Drawn now from what is already decoded: nothing to load, where a CSS
  // background or a second <img> of the same URL may load it again (as
  // with DevTools' Disable Cache), showing nothing meanwhile.
  function stillOf(src, box, contain = false) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(box.offsetWidth * dpr));
    const h = Math.max(1, Math.round(box.offsetHeight * dpr));
    const c = el('canvas', { className: 'sr-still', width: w, height: h });
    const sw = src.naturalWidth || src.width;
    const sh = src.naturalHeight || src.height;
    const k = contain ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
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
    if (src) setBehind(c, img, stillOf(src, c, !!c.closest('.sf-mosaic')));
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

  // Plays `v` once it can go on without a stop (readyState 4): one made ahead
  // (see videosAhead) has only its first frames, and would play those, then
  // stand still till the network answers. On a slow network that may not come:
  // after WAIT_MS it plays with what it has. Not if `wanted()` is no longer so.
  const WAIT_MS = 1500;
  function playOnceReady(v, wanted) {
    v.preload = 'auto';
    const play = () => {
      clearTimeout(late);
      v.removeEventListener('canplaythrough', play);
      if (wanted()) v.play().catch(() => {});
    };
    const late = setTimeout(play, WAIT_MS);
    if (v.readyState === 4) play();
    else v.addEventListener('canplaythrough', play);
  }

  // Whether `v` is still loading (idle once all in, or once Firefox has
  // enough ahead). Nothing else should load meanwhile, if it's the one
  // playing: they would share the link, and it froze on a slow one.
  const loadingVideo = (v) => !!v && !v.error && v.networkState === HTMLMediaElement.NETWORK_LOADING;

  // Videos made ahead, hidden, for posts on screen, so one played (a
  // hovered tile) starts at once. Behind what shows: only once the view has
  // been still a moment and every picture on screen is in; one at a time,
  // each only to its first frames (preload metadata), given up if the view
  // moves first; at most MAX, nearest the pointer first. Once there are MAX,
  // the farthest gives way to any of the NEAR nearest the pointer not made
  // yet, so they follow it (fewer than MAX, so that one isn't given up and
  // made again at each small move). `may()`: whether
  // anything should load. `spots()`: the posts on screen, [{ key, cell, src }],
  // or null while a picture is loading. While neither, what is loading is
  // given up. take(): a spot's video, if made
  // and not failed, its own from then on. moved(): the view moved. clear():
  // it was drawn afresh.
  // The one the pointer is heading for loads on, so that it plays without
  // waiting (see playOnceReady). That is all of its file, as Firefox can't be
  // told to stop, so one at a time: the one before, if not all in, is given up,
  // but only for one less than half as far, so that a pointer moving to and fro
  // doesn't load them over and over.
  function videosAhead(may, spots, { STILL_MS = 150, MAX = 8, NEAR = 4, HEADING_PX = 10 } = {}) {
    const made = new Map(); // key -> <video>, hosted in its cell
    let loading = null;
    let timer = 0;
    let at = { x: innerWidth / 2, y: innerHeight / 2 };
    let next = null; // the one loading on
    let held = true; // nothing should load, as of the last step
    const allIn = (v) => v.buffered.length > 0 && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.1;
    let from = at; // where the pointer was, HEADING_PX ago or more
    addEventListener('pointermove', (e) => {
      at = { x: e.clientX, y: e.clientY };
      if (!timer) soon(); // (after a spell when nothing should load)
      const dx = at.x - from.x;
      const dy = at.y - from.y;
      const moved = Math.hypot(dx, dy);
      if (moved < HEADING_PX) return;
      from = at;
      if (e.pointerType !== 'touch') loadNext(e.target, dx / moved, dy / moved);
    }, { passive: true, capture: true });
    const toEdge = (r) => Math.hypot(Math.max(r.left - at.x, 0, at.x - r.right), Math.max(r.top - at.y, 0, at.y - r.bottom));
    // The nearest one made whose middle is within 45° of where the pointer is
    // heading, (dx, dy), and less than its width away.
    function loadNext(over, dx, dy) {
      if (held || !may()) return;
      let best = null;
      let now = Infinity; // how far `next` is, if still made
      for (const v of made.values()) {
        const host = hostOf(v);
        if (v === loading || v.error || !host.closest('#sinsta-surface')?.contains(over)) continue; // (a layer may be over it)
        const r = host.getBoundingClientRect();
        const d = toEdge(r);
        if (v === next) now = d;
        const x = r.left + r.width / 2 - at.x;
        const y = r.top + r.height / 2 - at.y;
        if (d < r.width && x * dx + y * dy > Math.hypot(x, y) * Math.SQRT1_2 && (!best || d < best.d)) best = { v, d };
      }
      if (!best || best.v === next || allIn(best.v) || (now < Infinity && !allIn(next) && best.d * 2 > now)) return;
      dropNext();
      next = best.v;
      next.preload = 'auto';
    }
    function dropNext() {
      const was = next;
      next = null;
      if (was) giveUp((k, v) => v !== was || allIn(v));
    }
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
      const on = may() && spots();
      held = !on;
      if (held) {
        dropNext();
        return giveUp((k, v) => v !== loading && hostOf(v).isConnected);
      }
      const want = new Map(on.filter((s) => s.cell && s.src).map((s) => [s.key, s]));
      giveUp((k, v) => {
        const s = want.get(k);
        return s && hostOf(v).parentNode === s.cell && v.getAttribute('src') === s.src;
      });
      if (loading) return;
      const near = [...want.values()].map((s) => ({ s, d: away(s.cell) })).sort((a, b) => a.d - b.d).map(({ s }) => s);
      const add = (made.size < MAX ? near : near.slice(0, NEAR)).find((s) => !made.has(s.key));
      if (!add) return;
      if (made.size >= MAX) {
        const far = near.findLast((s) => made.has(s.key)).key;
        giveUp((k) => k !== far);
      }
      const v = shadowVideo({ muted: true, loop: true, playsInline: true, preload: 'metadata', src: add.src }, 'cover');
      hostOf(v).className = 'sr-preview';
      add.cell.append(hostOf(v));
      made.set(add.key, (loading = v));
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
      held = true;
      dropNext();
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

  const SOUND_OFF = ['M4 9v6h4l5 4V5L8 9z', 'M16.5 9.5l5 5M21.5 9.5l-5 5'];
  const SOUND_ON = ['M4 9v6h4l5 4V5L8 9z', 'M16.5 8.5a5 5 0 0 1 0 7'];
  const MIN_SPEED = 0.5;
  const MAX_SPEED = 2;
  // Work in tenths so repeated steps never leave a rounding tail in the label.
  function shiftSpeed(rate, delta) {
    return Math.max(MIN_SPEED, Math.min(MAX_SPEED, (Math.round(rate * 10) + delta) / 10));
  }
  function speedControl(buttonClass, setSpeed, prefs = {}) {
    const button = el('button', { className: buttonClass + ' sinsta-speed', type: 'button' });
    const slider = el('input', {
      className: 'sinsta-speed-slider', type: 'range', min: MIN_SPEED, max: MAX_SPEED, step: 0.1,
      title: 'Playback speed',
    });
    const box = el('div', { className: 'sinsta-speed-box' }, button, slider);
    const toggleRate = () => slider.valueAsNumber === 1 ? prefs.lastSpeed || 1.5 : 1;
    button.addEventListener('click', () => setSpeed(toggleRate()));
    slider.addEventListener('input', () => setSpeed(slider.valueAsNumber));
    box.addEventListener('click', (e) => e.stopPropagation());

    function sync(rate) {
      if (rate !== 1) prefs.lastSpeed = rate;
      slider.value = rate;
      button.textContent = rate + '×';
      slider.setAttribute('aria-valuetext', button.textContent);
      button.title = 'Speed (< >). Click for ' + toggleRate() + '×';
    }
    sync(prefs.speed || 1);
    return { box, sync };
  }

  function setRate(video, rate) {
    // load() resets playbackRate to the default, so set both.
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  }

  // Show a full-window overlay in the browser's top layer, so it covers
  // whatever Instagram stacks with z-index (in narrow or zoomed windows,
  // parts of its hidden feed otherwise show through).
  // The post player and the story viewer cover the page one at a time:
  // opening one closes the other (`close`), and the page under them stays
  // locked (html.sinsta-viewing) while either is open.
  // `covers()` counts the openings, for what waits to open one.
  const covering = new Map(); // 'player', 'story' -> close
  let opened = 0;
  function cover(name, close) {
    opened++;
    covering.set(name, close); // first, so the page stays locked throughout
    document.documentElement.classList.add('sinsta-viewing');
    for (const [other, shut] of [...covering]) if (other !== name) shut();
  }
  function uncover(name) {
    covering.delete(name);
    if (!covering.size) document.documentElement.classList.remove('sinsta-viewing');
  }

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

  function compact(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return Math.round(n / 1e3) + 'K';
    return n.toLocaleString('en');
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

  function placeCard(a, card) {
    const r = a.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = card;
    const gap = 6;
    const below = r.bottom + gap + h <= window.innerHeight || r.top - gap - h < 0;
    const top = below ? r.bottom + gap : r.top - gap - h;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    let at = besideColumn(a, card) || { top: Math.max(8, top), left };
    if (a.closest('dialog')) {
      // Leave the name under the pointer and the row controls uncovered
      // when possible. On narrow screens keep the whole preview in reach.
      const side = r.left - gap - w >= 8 ? r.left - gap - w
        : r.right + gap + w <= innerWidth - 8 ? r.right + gap : left;
      const y = side === left ? top : (r.top + r.bottom - h) / 2;
      at = { left: side, top: Math.max(8, Math.min(y, innerHeight - h - 8)) };
    }
    card.style.setProperty('top', `${at.top}px`, 'important');
    card.style.setProperty('left', `${at.left}px`, 'important');
  }

  return { zoomed, scrollMoves, besideColumn, placeCard, go, scrollToTop, nav, title, mark, el, stillOf, photo, slideOfImg, sharpFor, laterBehind, keepBehind, putBehind, PHOTO, shadowVideo, hostOf, unload, playOnceReady, videosAhead, loadingVideo, seekbar, SOUND_OFF, SOUND_ON, shiftSpeed, speedControl, setRate, cover, uncover, covers: () => opened, onTop, icon, ago, compact };
})());
