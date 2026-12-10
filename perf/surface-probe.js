// In-page recorder for surface.mjs: what the person sees of the views the
// extension draws (grid, list, player), frame by frame.
//
// - frames: rAF times while recording, for frame pacing.
// - blank: while scrolling, how much of the posts on screen shows no picture
//   yet (area-weighted, per frame), the "checkerboarding" a person notices.
// - watch(): from the next input, how long until each of a set of conditions
//   first holds on a painted frame (e.g. the next post is on stage at all,
//   then sharp). Times run from the event's timestamp to the end of the
//   frame that shows it.
(() => {
  // The extension hosts its videos in closed shadow roots: keep a key to them.
  const shadows = new WeakMap();
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const r = attach.call(this, init);
    shadows.set(this, r);
    return r;
  };
  const videosIn = (node) => {
    const out = [...node.querySelectorAll('video')];
    for (const h of node.querySelectorAll('div:not(.sr-preview), .sr-preview.sr-on')) { // (not one made ahead, hidden)
      const r = shadows.get(h);
      if (r) out.push(...r.querySelectorAll('video'));
    }
    return out;
  };

  const perf = {
    recording: false,
    frames: [],
    blank: { sum: 0, n: 0, max: 0, frames: 0, end: 0 },
    sampling: false,
    watches: [],
    start({ sample = false } = {}) {
      this.frames = [];
      this.blank = { sum: 0, n: 0, max: 0, frames: 0, end: 0 };
      this.sampling = sample;
      this.recording = true;
    },
    stop() {
      this.recording = false;
      this.sampling = false;
      return { frames: this.frames, blank: this.blank };
    },
    // From the next input of `types` (or now, `now` true), the painted time
    // each of `conds` first holds. Resolves to { cond: ms } (null if not
    // within `timeout`).
    watch(conds, { types = ['keydown', 'click', 'pointerover'], now = false, timeout = 8000 } = {}) {
      return new Promise((resolve) => {
        const w = { conds, types, t0: now ? performance.now() : null, out: {}, resolve, timeout, ctx: context() };
        this.watches.push(w);
      });
    },
    painted() {
      return new Promise((resolve) => requestAnimationFrame(() => {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => resolve(performance.now());
        ch.port2.postMessage(0);
      }));
    },
  };

  // ---- What shows -----------------------------------------------------------

  const ready = (m) => m && (m.tagName === 'VIDEO' ? m.readyState >= 2 : m.complete && m.naturalWidth > 0);
  const surface = () => document.getElementById('sinsta-surface');
  const playerOpen = () => document.documentElement.classList.contains('sinsta-viewing') && !!document.querySelector('#sinsta-reel-player .sr-stage');

  // The cell a post's track shows.
  function cellOf(track) {
    if (!track || !track.children.length) return null;
    const i = Math.max(0, Math.min(track.children.length - 1, Math.round(track.scrollLeft / (track.clientWidth || 1))));
    return track.children[i];
  }
  // Whether a cell shows a picture: any image or video in it with a frame
  // (a stand-in under the real one counts: it is a picture of the post).
  function cellShows(cell) {
    if (!cell) return false;
    for (const m of cell.querySelectorAll('img')) if (ready(m)) return true;
    return videosIn(cell).some(ready);
  }
  // The largest picture of the cell is in (not just a smaller stand-in).
  function cellSharp(cell) {
    if (!cell) return false;
    const photo = cell.querySelector('img.sr-photo');
    if (photo) return ready(photo);
    return cellShows(cell);
  }

  // The posts of the view on screen: [{ rect, shows }].
  function onScreen() {
    const s = surface();
    if (!s || !s.offsetHeight || getComputedStyle(s).visibility === 'hidden') return [];
    const inl = getComputedStyle(s).overflowY !== 'auto' && getComputedStyle(s).overflowY !== 'scroll';
    const box = inl ? { top: 0, bottom: innerHeight } : s.getBoundingClientRect();
    const out = [];
    for (const n of s.querySelectorAll('.sf-tile, .sf-post')) {
      const r = n.getBoundingClientRect();
      if (r.bottom <= box.top || r.top >= box.bottom || !r.width) continue;
      const vis = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
      const cell = cellOf(n.querySelector('.sf-track'));
      const img = cell && [...cell.querySelectorAll('img')].reverse().find(ready);
      out.push({ area: vis * r.width, shows: cellShows(cell), src: img ? img.currentSrc : null });
    }
    return out;
  }

  // The end of what's loaded is on screen, and the view has more to come.
  function atEnd() {
    const s = surface();
    const c = s && s.querySelector('.sf-content');
    if (!c) return false;
    const box = s.getBoundingClientRect();
    const st = s.querySelector('.sr-status');
    if (st && /end of|caught up/i.test(st.textContent)) return false;
    return c.getBoundingClientRect().bottom < box.bottom - 40;
  }

  const stageTrack = () => document.querySelector('#sinsta-reel-player .sr-track:not(.sr-leaving)');

  // The state an input started from, for conditions that need "another".
  function context() {
    return { track: stageTrack(), path: location.pathname, content: surface() && surface().querySelector('.sf-content > *') };
  }

  const CONDS = {
    // The view's posts on screen all show a picture.
    complete: () => {
      const all = onScreen();
      return all.length > 0 && all.every((p) => p.shows);
    },
    // Another post is on the player's stage, showing a picture of itself.
    stage: (w) => playerOpen() && stageTrack() !== w.ctx.track && cellShows(cellOf(stageTrack())),
    // ... at full size.
    sharp: (w) => playerOpen() && stageTrack() !== w.ctx.track && cellSharp(cellOf(stageTrack())),
    // The player closed and the view under it shows.
    closed: () => !playerOpen() && CONDS.complete(),
    // Any frame after the input: input latency.
    input: () => true,
    // Another view's layout is on screen: its posts in place, pictures or not.
    layout: (w) => onScreen().length > 0 && surface().querySelector('.sf-content > *') !== w.ctx.content,
    // ... and all of them showing a picture.
    shown: (w) => CONDS.layout(w) && CONDS.complete(),
  };

  // A hovered tile plays its video (others may be made ahead, hidden).
  CONDS.playing = () => [...document.querySelectorAll('#sinsta-surface .sr-preview.sr-on')].some((h) => {
    const v = shadows.get(h) && shadows.get(h).querySelector('video');
    return !!v && !v.paused && v.readyState >= 2 && v.currentTime > 0;
  });

  // The hovered tile's video, frame by frame, while it plays: each frame it
  // presents (requestVideoFrameCallback), and the gaps between them a person
  // sees as the picture freezing. Also what Firefox reports meanwhile.
  perf.watchVideo = () => {
    const h = document.querySelector('#sinsta-surface .sr-preview.sr-on');
    const v = h && shadows.get(h) && shadows.get(h).querySelector('video');
    const rec = (perf.video = { v, t0: performance.now(), frames: [], events: [], q0: v && v.getVideoPlaybackQuality() });
    if (!v) return false;
    for (const type of ['waiting', 'stalled', 'pause', 'playing', 'seeking', 'seeked', 'emptied']) {
      v.addEventListener(type, () => rec.events.push([type, Math.round(performance.now() - rec.t0), Math.round(v.currentTime * 1000)]));
    }
    const each = (now, meta) => {
      if (perf.video !== rec) return;
      rec.frames.push([now, meta.mediaTime]);
      v.requestVideoFrameCallback(each);
    };
    v.requestVideoFrameCallback(each);
    return true;
  };
  // The longest gap between presented frames (to now, if still frozen), and
  // each over GAP_MS: [ms from watchVideo, its length, clip ms before, after].
  // Watching starts from a frame (the video is playing), so the wait for the
  // first one recorded counts too.
  perf.videoStats = (GAP_MS = 70) => {
    const rec = perf.video;
    perf.video = null;
    if (!rec || !rec.v) return null;
    const f = [[rec.t0, NaN], ...rec.frames];
    const gaps = [];
    let max = 0;
    for (let i = 1; i < f.length; i++) {
      const g = f[i][0] - f[i - 1][0];
      max = Math.max(max, g);
      if (g > GAP_MS) gaps.push([Math.round(f[i - 1][0] - rec.t0), Math.round(g), Math.round(f[i - 1][1] * 1000), Math.round(f[i][1] * 1000)]);
    }
    max = Math.max(max, performance.now() - f[f.length - 1][0]);
    const q = rec.v.getVideoPlaybackQuality();
    return { frames: rec.frames.length, max: Math.round(max), gaps, events: rec.events, dropped: q.droppedVideoFrames - rec.q0.droppedVideoFrames, paused: rec.v.paused };
  };

  function checkWatches(t) {
    for (const w of perf.watches.slice()) {
      if (w.t0 == null) continue;
      for (const c of w.conds) {
        if (c in w.out || w.pending?.[c]) continue;
        if (CONDS[c](w)) {
          (w.pending = w.pending || {})[c] = true;
          perf.painted().then((t1) => {
            w.out[c] = t1 - w.t0;
            finish(w);
          });
        }
      }
      if (performance.now() - w.t0 > w.timeout) {
        for (const c of w.conds) if (!(c in w.out)) w.out[c] = null;
        finish(w);
      }
    }
  }
  function finish(w) {
    if (!w.conds.every((c) => c in w.out) || !perf.watches.includes(w)) return;
    perf.watches.splice(perf.watches.indexOf(w), 1);
    w.resolve(w.out);
  }

  for (const type of ['keydown', 'click', 'pointerover']) {
    window.addEventListener(type, (e) => {
      for (const w of perf.watches) {
        if (w.t0 != null || !w.types.includes(type)) continue;
        if (type === 'pointerover' && !(e.target.closest && e.target.closest('.sf-tile'))) continue;
        w.t0 = e.timeStamp;
        w.ctx = context();
      }
    }, { capture: true, passive: true });
  }

  const loop = (t) => {
    requestAnimationFrame(loop);
    checkWatches(t);
    if (!perf.recording) return;
    perf.frames.push(t);
    if (perf.sampling) {
      const all = onScreen();
      const area = all.reduce((a, p) => a + p.area, 0);
      if (area) {
        const blank = all.reduce((a, p) => a + (p.shows ? 0 : p.area), 0) / area;
        perf.blank.sum += blank;
        perf.blank.n++;
        perf.blank.max = Math.max(perf.blank.max, blank);
        if (blank > 0) perf.blank.frames++;
        if (atEnd()) perf.blank.end++;
      }
    }
  };
  requestAnimationFrame(loop);

  // Opening the page: when the first post, then the whole first screen,
  // shows a picture (from navigation start).
  perf.load = { layout: null, first: null, complete: null };
  const watchLoad = () => {
    if (perf.load.complete != null) return;
    const all = onScreen();
    if (perf.load.layout == null && all.length) {
      perf.load.layout = -1;
      perf.painted().then((t) => { perf.load.layout = t; });
    }
    if (perf.load.first == null && all.some((p) => p.shows)) {
      perf.load.first = -1;
      perf.painted().then((t) => { perf.load.first = t; });
    }
    if (all.length && all.every((p) => p.shows) && perf.load.complete == null) {
      perf.load.complete = -1;
      perf.load.srcs = all.map((p) => p.src).filter(Boolean);
      perf.painted().then((t) => { perf.load.complete = t; });
      return;
    }
    requestAnimationFrame(watchLoad);
  };
  requestAnimationFrame(watchLoad);

  window.__perf = perf;
})();
