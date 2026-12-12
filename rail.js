// The story viewer's rail, above the stage with a card per story: a bar per
// account, a stretch per story, the same length as each is of scrolling. Where
// you are stays in its middle, over the stage, and the rail slides under it as
// the cards do. White is what's behind and, of the story on stage, how much
// has played. Over each account's part, its picture and name.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el } = Sinsta;

  // px: a story's length, between accounts, the most it spans, room left either side,
  // its height (as in deck.css), above the stage, from the top, and between labels.
  const RAIL = { story: 24, gap: 6, width: 1400, side: 180, height: 34, above: 8, top: 4, space: 2 };

  function storyRail() {
    const tags = el('div', { className: 'sv-rail-tags' });
    const strip = el('div', { className: 'sv-rail-in' });
    const node = el('div', { className: 'sv-rail' }, tags, el('div', { className: 'sv-rail-win' }, strip, el('i', { className: 'sv-rail-mark' })));
    let parts = []; // per run of stops of one account: { k, id, from, n, seg, tag }
    let shape = '';
    let w = 0;
    let at = null; // the stop the labels were placed for

    // From the track (stories.js: { k, j } per stop) and its accounts.
    function build(track, list) {
      const runs = [];
      track.forEach((stop, i) => {
        const last = runs[runs.length - 1];
        if (last && last.k === stop.k) last.n++;
        else runs.push({ k: stop.k, from: i, n: 1 });
      });
      const next = runs.map((r) => `${list[r.k].id}:${r.n}`).join();
      if (next === shape) return;
      shape = next;
      at = null;
      const old = new Map(parts.map((p) => [p.id, p]));
      parts = runs.map((r) => {
        const reel = list[r.k];
        const had = old.get(reel.id);
        const seg = (had && had.seg) || el('span', { className: 'sv-rail-seg' });
        const tag = (had && had.tag) || el('span', { className: 'sv-rail-tag' },
          el('img', { alt: '', src: reel.pic || '', decoding: 'async', draggable: false }), el('b', {}, (reel.highlight && reel.title) || reel.username));
        seg.style.width = `${r.n * RAIL.story}px`;
        return { ...r, id: reel.id, seg, tag };
      });
      strip.replaceChildren(...parts.map((p) => p.seg));
      tags.replaceChildren(...parts.map((p) => p.tag));
    }

    // Over a stage centred at x = cx, its top at `top`, in a viewer FW wide.
    function place(cx, top, FW) {
      w = Math.max(0, Math.min(RAIL.width, FW - 2 * RAIL.side));
      at = null;
      Object.assign(node.style, { width: `${w}px`, left: `${cx - w / 2}px` });
      node.style.top = `${Math.max(RAIL.top, Math.round(top - RAIL.height - RAIL.above))}px`;
    }

    // At stop p (fractional while moving), `played` of the story there.
    function move(p, played) {
      if (!parts.length || !w) return;
      const u = RAIL.story;
      const g = parts.findIndex((r) => p < r.from + r.n - 0.5);
      const cur = g < 0 ? parts.length - 1 : g;
      // The middle of stop i, along the strip.
      const run = (i) => parts.findIndex((r) => i < r.from + r.n);
      const mid = (i) => i * u + Math.max(0, run(i)) * RAIL.gap + u / 2;
      const i0 = Math.floor(p);
      const x = mid(i0) + (mid(i0 + 1) - mid(i0)) * (p - i0);
      const shift = w / 2 - x;
      strip.style.transform = `translateX(${shift}px)`;
      const span = parts.map((r, a) => {
        const fill = Math.min(Math.max((p - r.from + played) * u, 0), r.n * u);
        r.seg.style.setProperty('--fill', `${fill}px`);
        const l = r.from * u + a * RAIL.gap + shift;
        return [l, l + r.n * u];
      });
      if (p !== at) label(cur, span); // not as a video plays
      at = p;
    }

    // Every account's label over the middle of what shows of its part, kept
    // in view. The accounts either side of the current one's always show: one
    // that would overlap the current one's moves out, away from it, to its
    // picture alone if its name won't fit. Any other that would overlap a
    // label nearer the current account's is left out.
    function label(cur, span) {
      const order = parts.map((_, a) => a).sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
      const taken = [];
      const clear = (lo, hi) => !taken.some(([p, q]) => lo < q && hi > p);
      for (const a of order) {
        const { tag } = parts[a];
        const near = Math.abs(a - cur) === 1;
        const l = Math.max(span[a][0], 0);
        const r = Math.min(span[a][1], w);
        tag.hidden = r <= l && a !== cur && !near;
        if (tag.hidden) continue;
        tag.classList.toggle('sv-rail-other', a !== cur);
        let x;
        let half;
        for (const pic of near ? [false, true] : [false]) {
          tag.classList.toggle('sv-rail-pic', pic);
          half = tag.offsetWidth / 2;
          x = Math.min(Math.max((l + r) / 2, half), w - half);
          if (near && !clear(x - half - RAIL.space, x + half + RAIL.space)) {
            const [p, q] = taken[0]; // the current account's
            x = a < cur ? p - half - RAIL.space : q + half + RAIL.space;
          }
          if (x >= half && x <= w - half) break;
        }
        x = Math.min(Math.max(x, half), w - half); // a rail too narrow even for that: over the current one's
        const lo = x - half - RAIL.space;
        const hi = x + half + RAIL.space;
        tag.hidden = !near && !clear(lo, hi);
        if (tag.hidden) continue;
        taken.push([lo, hi]);
        tag.style.left = `${x}px`;
      }
    }

    return { node, build, place, move };
  }

  return { storyRail };
})());
