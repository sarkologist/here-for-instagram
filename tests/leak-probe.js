// Runs in the page before the extension's scripts (see leaks.test.mjs) and
// counts what the page holds on to that a round trip (open and close, go and
// come back) should give back: listeners on what is still on the page, timers
// and frames still to come, observed nodes, object URLs, requests under way,
// elements, videos with a source, canvases. Read with
// window.__leaks.counts().
//
// What it can't see: what Firefox keeps (decoded pictures, video decoders) and
// what script keeps alive without a listener or timer; for those, the memory
// soak (perf/surface.mjs --only grid-soak). Nor what is stored: seen marks
// rightly grow as posts are seen.

(() => {
  if (window.__leaks) return;
  const W = window;

  // Listeners, by target. A target that is gone (no longer on the page, or
  // collected) doesn't count: what it held goes with it.
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  const reg = new WeakMap(); // target -> Map(listener -> Map('type|capture' -> what was added))
  const targets = new Set(); // WeakRefs
  const capture = (o) => (typeof o === 'boolean' ? o : !!(o && o.capture));
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (!fn) return add.call(this, type, fn, o);
    let m = reg.get(this);
    if (!m) {
      reg.set(this, (m = new Map()));
      targets.add(new WeakRef(this));
    }
    let byFn = m.get(fn);
    if (!byFn) m.set(fn, (byFn = new Map()));
    const k = `${type}|${capture(o)}`;
    if (byFn.has(k)) return add.call(this, type, byFn.get(k), o); // (added already: the DOM ignores it)
    let w = fn;
    if (o && typeof o === 'object' && o.once) {
      w = function (e) {
        byFn.delete(k);
        return typeof fn === 'function' ? fn.call(this, e) : fn.handleEvent(e);
      };
    }
    if (o && typeof o === 'object' && o.signal) add.call(o.signal, 'abort', () => byFn.delete(k), { once: true });
    byFn.set(k, w);
    return add.call(this, type, w, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    const byFn = fn && reg.get(this)?.get(fn);
    const k = `${type}|${capture(o)}`;
    const w = byFn && byFn.get(k);
    if (w) byFn.delete(k);
    return remove.call(this, type, w || fn, o);
  };
  const onPage = (t) => t === W || t === document || (t instanceof Node ? t.isConnected : true);
  function listeners() {
    let n = 0;
    for (const r of targets) {
      const t = r.deref();
      if (!t) {
        targets.delete(r);
        continue;
      }
      if (!onPage(t)) continue;
      for (const byFn of reg.get(t).values()) n += byFn.size;
    }
    return n;
  }

  // Timers and frames still to come.
  const timeouts = new Set();
  const intervals = new Set();
  const frames = new Set();
  const { setTimeout: st, clearTimeout: ct, setInterval: si, clearInterval: ci, requestAnimationFrame: raf, cancelAnimationFrame: caf } = W;
  W.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function') return st.call(W, fn, ms, ...a);
    const id = st.call(W, () => {
      timeouts.delete(id);
      fn(...a);
    }, ms);
    timeouts.add(id);
    return id;
  };
  W.clearTimeout = (id) => (timeouts.delete(id), ct.call(W, id));
  W.setInterval = function (fn, ms, ...a) {
    const id = si.call(W, fn, ms, ...a);
    intervals.add(id);
    return id;
  };
  W.clearInterval = (id) => (intervals.delete(id), ci.call(W, id));
  W.requestAnimationFrame = (fn) => {
    const id = raf.call(W, (t) => {
      frames.delete(id);
      fn(t);
    });
    frames.add(id);
    return id;
  };
  W.cancelAnimationFrame = (id) => (frames.delete(id), caf.call(W, id));

  // Nodes observed, by kind of observer.
  const observed = {};
  for (const name of ['IntersectionObserver', 'MutationObserver', 'ResizeObserver']) {
    const C = W[name];
    if (!C) continue;
    const of = new WeakMap(); // observer -> Set of nodes
    const all = new Set(); // WeakRefs of observers
    const set = (ob) => {
      let s = of.get(ob);
      if (!s) {
        of.set(ob, (s = new Set()));
        all.add(new WeakRef(ob));
      }
      return s;
    };
    const { observe, unobserve, disconnect } = C.prototype;
    C.prototype.observe = function (node, ...a) {
      set(this).add(node);
      return observe.call(this, node, ...a);
    };
    if (unobserve) {
      C.prototype.unobserve = function (node) {
        set(this).delete(node);
        return unobserve.call(this, node);
      };
    }
    C.prototype.disconnect = function () {
      set(this).clear();
      return disconnect.call(this);
    };
    observed[name] = () => {
      let n = 0;
      for (const r of all) {
        const ob = r.deref();
        if (!ob) all.delete(r);
        else n += of.get(ob).size;
      }
      return n;
    };
  }

  // Object URLs not revoked; requests under way.
  const urls = new Set();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (o) => {
    const u = createObjectURL.call(URL, o);
    urls.add(u);
    return u;
  };
  URL.revokeObjectURL = (u) => (urls.delete(u), revokeObjectURL.call(URL, u));
  let fetching = 0;
  const f = W.fetch;
  W.fetch = function (...a) {
    fetching++;
    const p = f.apply(this, a);
    p.then(() => fetching--, () => fetching--);
    return p;
  };

  // Closed shadow roots, to look into (the extension hosts its videos in them).
  const roots = new Set(); // WeakRefs
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) {
    const r = attach.call(this, o);
    roots.add(new WeakRef(r));
    return r;
  };
  const everywhere = (sel) => {
    const out = [...document.querySelectorAll(sel)];
    for (const r of roots) {
      const root = r.deref();
      if (!root) roots.delete(r);
      else if (root.host.isConnected) out.push(...root.querySelectorAll(sel));
    }
    return out;
  };

  W.__leaks = {
    counts: () => ({
      listeners: listeners(),
      timeouts: timeouts.size,
      intervals: intervals.size,
      frames: frames.size,
      ...Object.fromEntries(Object.entries(observed).map(([k, n]) => [`observed ${k}`, n()])),
      objectURLs: urls.size,
      fetching,
      elements: everywhere('*').length,
      videos: everywhere('video, audio').filter((v) => v.getAttribute('src') || v.srcObject).length,
      canvases: everywhere('canvas').length,
    }),
  };
})();
