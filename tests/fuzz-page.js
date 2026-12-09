// Runs in the page before the extension's scripts (see fuzz.mjs). It makes the
// stand-in behave like Instagram's app, and checks the rules.
//
// The app: the sidebar in a fixed layer that widens on hover, drawn a moment
// after the page loads; a router that changes the address at once and the page
// a moment later, sometimes with a blank in between.
//
// The rules are about what is on screen, not about how the extension works, so
// that they hold for older versions too. `now` ones are read when asked, and
// may be broken for a moment (the caller asks until they hold). `frames` ones
// are watched every frame, and never may.

(() => {
  if (window.__fuzz) return;
  const opts = window.__fuzzOpts;
  let seed = opts.seed + performance.timeOrigin % 1; // (the page's own delays need not repeat)
  const random = () => {
    seed = (seed * 16807 + 0.5) % 2147483647;
    return (seed % 1000) / 1000;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const at = () => location.pathname + location.search;

  // ---- Instagram's app ------------------------------------------------------

  const NARROW = 72;
  const css = `
    #app { position: relative; z-index: 0; min-height: 100vh; }
    #layer { position: fixed; z-index: 10; top: 0; left: 0; bottom: 0; width: ${NARROW}px; overflow: hidden; background: #fff; transition: width .1s; }
    #layer:hover { width: 244px; }
    #layer nav { position: static; width: auto; }
    #layer a { display: block; height: 48px; white-space: nowrap; }
    #layer svg, #layer a img { display: inline-block; width: 24px; height: 24px; margin: 12px 24px; }
    #app main { margin-left: ${NARROW}px; min-height: 600px; }
    #app main .profile { max-width: 935px; margin: 0 auto; }
    #app main .grid img { width: 300px; height: 300px; }`;
  const mains = new Map(); // address -> its <main>, as HTML
  const other = (path) => `<main><div>${path}</div></main>`;
  const THEIRS = /^\/(direct|notifications|create|messages|me|explore\/locations|explore\/tags)\b/; // pages the stand-in has none of
  const load = async (path) => {
    if (!mains.has(path)) {
      let html = '';
      try {
        html = THEIRS.test(path) ? '' : await (await fetch(path)).text();
      } catch (_) {}
      mains.set(path, (html.match(/<main>[\s\S]*<\/main>/) || html.match(/<section class="ig-stories">[\s\S]*?<\/section>/) || [other(path)])[0]);
    }
    return mains.get(path);
  };
  let going = 0;
  const put = (html, path) => {
    const old = document.querySelector('main, section.ig-stories');
    const box = document.createElement('div');
    box.innerHTML = html;
    const main = box.firstElementChild;
    main.setAttribute('data-path', path);
    old.replaceWith(main);
    document.title = 'Instagram';
    for (const s of main.querySelectorAll('script')) new Function(s.textContent)();
  };
  async function render() {
    const mine = ++going;
    const path = at();
    const html = await load(path);
    await wait(20 + random() * 250);
    if (mine !== going) return;
    if (random() < 0.4) {
      put('<main><div></div></main>', path);
      await wait(random() * 400);
      if (mine !== going) return;
    }
    put(html, path);
  }
  const visit = (url) => {
    history.pushState({}, '', url);
    render();
  };
  document.addEventListener('DOMContentLoaded', async () => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    document.querySelector('main, section.ig-stories').setAttribute('data-path', at());
    if (location.pathname !== '/' && document.querySelector('main .col > article')) render(); // (loaded as Home's page: see fuzz.mjs)
    const nav = document.querySelector('body > nav');
    nav.remove();
    addEventListener('popstate', render);
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('#layer a[href], main a[href]');
      if (!a || e.defaultPrevented || a.target === '_blank' || a.origin !== location.origin) return;
      e.preventDefault();
      visit(a.href);
    });
    await wait(opts.sidebarLate);
    const app = document.createElement('div');
    app.id = 'app';
    const layer = document.createElement('div');
    layer.id = 'layer';
    layer.append(nav);
    app.append(layer, document.querySelector('main, section.ig-stories'));
    document.body.prepend(app);
    fuzz.up = true;
  });

  // ---- Watching -------------------------------------------------------------

  // What plays, also in closed shadow roots, out of the page, or by autoplay.
  const played = new Set();
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    played.add(this);
    return play.call(this);
  };
  const roots = new WeakMap(); // host -> its shadow root, closed ones too
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    roots.set(this, root);
    root.addEventListener('playing', (e) => played.add(e.target), true);
    return root;
  };
  document.addEventListener('playing', (e) => played.add(e.target), true);
  const inPage = (n) => {
    for (; n; n = n.parentNode || n.host) if (n === document) return true;
    return false;
  };
  const shown = (n) => {
    if (!n || !n.isConnected) return false;
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return r.width > 0 && r.height > 0 && cs.visibility === 'visible' && cs.display !== 'none';
  };
  const $ = (s) => document.querySelector(s);
  const surface = () => $('#sinsta-surface');
  const player = () => $('#sinsta-reel-player');
  const viewer = () => $('#sinsta-viewer');
  const overlay = () => player() || viewer();

  let changes = 0;
  new MutationObserver((all) => { changes += all.length; }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });

  // Whether `box` shows a picture where it is on screen: one loaded (or a copy
  // of one), or a video.
  const pictured = (box, kinds = 'img, canvas, video, .sr-preview') => {
    const b = box.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    for (const n of box.querySelectorAll(kinds)) {
      // A video, or one in a shadow host, once it has a frame.
      const v = n.tagName === 'VIDEO' ? n : roots.get(n) && roots.get(n).querySelector('video');
      if (v && v.readyState < 2) continue;
      if (n.tagName === 'IMG' && !(n.complete && n.naturalWidth)) {
        if (!/url\(/.test(getComputedStyle(n).backgroundImage)) continue;
      }
      if (!n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; // (a video made ready, not playing yet)
      const r = n.getBoundingClientRect();
      if (r.left <= x && r.right >= x && r.top <= y && r.bottom >= y) return true;
    }
    return /url\(/.test(getComputedStyle(box).backgroundImage);
  };

  const broken = []; // rules broken in some frame
  const say = (rule, what) => {
    if (broken.some((b) => b.rule === rule)) return;
    broken.push({ rule, what });
    if (window.__fuzzBroke) window.__fuzzBroke(rule, what);
  };
  const had = new Map(); // post -> frames it has been empty for after it showed a picture
  let stageHad = -1;
  let stageTrack = null; // { node, left }: the photos in the player, and where they are scrolled to
  const frame = () => {
    const s = surface();
    const here = new Set();
    if (s && !overlay()) {
      for (const t of s.querySelectorAll('.sf-tile')) {
        const r = t.getBoundingClientRect();
        if (r.bottom < 80 || r.top > innerHeight - 80) continue;
        const track = t.querySelector('.sf-track') || t;
        const id = t.dataset.pk;
        here.add(id);
        // (A video that played before its photo was in leaves nothing to keep.)
        if (pictured(track, 'img, canvas')) had.set(id, 0);
        else if (had.has(id) && !pictured(track)) {
          had.set(id, had.get(id) + 1);
          if (had.get(id) === 4) say('a tile that has shown a picture never goes empty', `${t.getAttribute('href')}`);
        }
      }
    }
    for (const id of had.keys()) if (!here.has(id)) had.delete(id);
    const p = player();
    const stage = p && p.querySelector('.sr-stage');
    // (Swiped on to a photo of the same post, it may still be loading.)
    const node = stage && [...stage.querySelectorAll('.sr-track')].pop();
    const swiped = stageTrack && node === stageTrack.node && node && node.scrollLeft !== stageTrack.left;
    stageTrack = node ? { node, left: node.scrollLeft } : null;
    if (!stage || swiped) stageHad = -1;
    else if (pictured(stage)) stageHad = 0;
    else if (stageHad >= 0 && ++stageHad === 4) say('the player never goes empty between posts', at());
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // ---- The rules, as of now --------------------------------------------------

  const RULES = {
    'the page is locked exactly while a post or story is open': () => {
      const locked = document.documentElement.classList.contains('sinsta-viewing');
      if (locked !== !!overlay()) return `locked: ${locked}, open: ${!!overlay()}`;
    },
    'only one of the player and the story viewer is open': () => {
      if (player() && viewer()) return 'both are';
    },
    "with nothing open, Instagram's page is the address's": () => {
      const main = $('main, section.ig-stories');
      if (!overlay() && main && main.dataset.path.replace(/\/$/, '') !== at().replace(/\/$/, '')) return `address ${at()}, page ${main.dataset.path}`;
    },
    "a post or story open has its own address": () => {
      if (player() && !/^\/([\w.]+\/)?(p|reel|reels|tv)\//.test(at())) return `player at ${at()}`;
      if (viewer() && !/^\/stories\//.test(at())) return `story viewer at ${at()}`;
    },
    'the surface is up exactly when it says so': () => {
      const html = document.documentElement;
      const says = html.hasAttribute('data-sinsta-surface') || html.hasAttribute('data-sinsta-inline');
      const is = !!surface();
      const active = !!(typeof Sinsta === 'object' && Sinsta.surface && Sinsta.surface.active());
      if (says !== is || active !== is) return `in the page: ${is}, marked: ${says}, active: ${active}`;
    },
    'the page is never blank': () => {
      if (overlay()) return;
      const s = surface();
      if (shown(s) && (s.querySelector('.sf-tile, .sf-post') || [...s.children].some((n) => shown(n) && n.textContent.trim()))) return;
      const main = $('main, section.ig-stories');
      if (shown(main) || (main && [...main.querySelectorAll('*')].some(shown))) return; // (Search shows its box alone)
      return `at ${at()}`;
    },
    'the sidebar is on top': () => {
      const layer = $('#layer');
      if (!layer || overlay()) return;
      const r = layer.getBoundingClientRect();
      for (const x of [8, r.width / 2, r.width - 6]) {
        for (const y of [60, innerHeight / 2, innerHeight - 60]) {
          const n = document.elementFromPoint(x, y);
          if (n && !layer.contains(n) && n.closest('#sinsta-surface')) return `${Math.round(x)},${Math.round(y)} of ${Math.round(r.width)} wide: ${n.className || n.tagName}`;
        }
      }
    },
    'the surface fills the room beside the sidebar': () => {
      const s = surface();
      const layer = $('#layer');
      if (!s || !layer || overlay() || layer.matches(':hover') || layer.getBoundingClientRect().width > NARROW + 1) return;
      const r = s.getBoundingClientRect();
      const inline = s.classList.contains('sf-inline');
      const right = document.documentElement.clientWidth;
      if (inline ? r.left < NARROW - 1 || r.right > right + 1 : Math.abs(r.left - NARROW) > 1 || Math.abs(r.right - right) > 1) {
        return `${inline ? 'inline, ' : ''}${Math.round(r.left)} to ${Math.round(r.right)}, room ${NARROW} to ${right}`;
      }
    },
    'the page does not scroll sideways': () => {
      const d = document.scrollingElement;
      if (surface() && d.scrollWidth > d.clientWidth + 1 && getComputedStyle(d).overflowX !== 'hidden') return `${d.scrollWidth} in ${d.clientWidth}`;
    },
    'nothing plays out of sight': () => {
      const top = overlay();
      for (const m of played) {
        if (m.paused || m.ended) continue;
        // (A post's song is never in the page: it plays while the player is open.)
        if (!inPage(m)) {
          if (!(m.tagName === 'AUDIO' && player())) return `${m.tagName} out of the page: ${m.currentSrc}`;
          continue;
        }
        if (m.tagName !== 'VIDEO') continue;
        const host = m.getRootNode().host || m;
        const r = host.getBoundingClientRect();
        if (top && !top.contains(host)) return `under the ${top.id}: ${m.currentSrc}`;
        // (Off the window, or on a photo of a carousel turned away from it.)
        const track = host.closest('.sf-track, .sr-track');
        const c = track ? track.getBoundingClientRect() : { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
        const [t, l, b, rt] = [Math.max(c.top, 0), Math.max(c.left, 0), Math.min(c.bottom, innerHeight), Math.min(c.right, innerWidth)];
        if (!r.width || r.bottom <= t + 1 || r.top >= b - 1 || r.right <= l + 1 || r.left >= rt - 1) return `off screen: ${m.currentSrc}`;
      }
    },
    'one thing at a time has sound': () => {
      const loud = [...played].filter((m) => !m.paused && !m.ended && !m.muted && m.volume);
      if (loud.length > 1) return loud.map((m) => m.currentSrc).join(', ');
    },
    'no post shows twice': () => {
      const s = surface();
      const pks = s ? [...s.querySelectorAll('.sf-tile, .sf-post')].map((n) => n.dataset.pk) : [];
      const twice = pks.filter((p, i) => pks.indexOf(p) !== i);
      if (twice.length) return twice.join(', ');
    },
  };

  const fuzz = window.__fuzz = {
    up: false,
    visit,
    // The rules broken now, and those broken in some frame since the page loaded.
    check(skip = []) {
      const now = [];
      for (const [rule, read] of Object.entries(RULES)) {
        if (skip.includes(rule)) continue;
        const what = read();
        if (what) now.push({ rule, what });
      }
      return { now, frames: broken.filter((b) => !skip.includes(b.rule)) };
    },
    // How many changes the page goes through in a second with nothing done.
    async idle() {
      changes = 0;
      await wait(1000);
      return changes;
    },
    // Whether the extension shows anything here but the sidebar's items.
    ours: () => !!(overlay() || surface()),
    open: () => !!overlay(),
    // What there is to press: one of each kind on screen, where it can be.
    targets() {
      const kinds = {};
      const all = document.querySelectorAll('a[href], button, input, textarea, [role="button"], .sf-track, .sr-track, .sr-stage, .sv-stage, .sv-peek');
      for (const n of all) {
        if (n.disabled || n.target === '_blank' || n.type === 'file' || !shown(n)) continue;
        const r = n.getBoundingClientRect();
        const x = Math.round(Math.max(r.left, 0) + (Math.min(r.right, innerWidth) - Math.max(r.left, 0)) / 2);
        const y = Math.round(Math.max(r.top, 0) + (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / 2);
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(n === hit || n.contains(hit))) continue;
        const kind = `${n.tagName.toLowerCase()}${n.classList[0] ? `.${n.classList[0]}` : ''}${n.dataset.act ? `[${n.dataset.act}]` : ''}${n.closest('#layer') ? ' in the sidebar' : ''}`;
        (kinds[kind] = kinds[kind] || []).push({ kind, x, y, name: (n.getAttribute('href') || n.title || n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 40) });
      }
      return Object.values(kinds);
    },
  };
})();
