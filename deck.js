// The story viewer's deck of cards beside the stage: where each card goes,
// how it turns and how much of it shows, and a card with its picture
// (stories.js decides what each shows and places them).
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, stillOf } = Sinsta;

  // The free room on each side of the stage is split by a geometric falloff:
  // each card's visible share is DECK.ratio of the nearer one's, and cards
  // whose share would be under DECK.minStrip stage widths are left out. A
  // card's outer edge goes where its share ends and the nearer card covers
  // the rest of it. Its scale and angle follow its share, so near cards are
  // large and flat, far ones smaller and turned.
  const DECK = { ratio: 0.91, scaleFar: 0.63, angleNear: 0, angleFar: 20, minStrip: 0.075, persp: 1.4, fade: 0.09, margin: 0.015 };

  // Right-hand card placements, nearest first: { x, th, s, edge } (edge:
  // where its share ends), for a viewer FW × FH with a stage W wide; and the
  // perspective distance d.
  function deckSlots(FW, FH, W) {
    const slots = [];
    const d = DECK.persp * FH;
    const room = FW / 2 - DECK.margin * FW - W / 2;
    if (!W || room <= 0) return { slots, d };
    let n = 40;
    let strips = [];
    for (; n >= 1; n--) {
      const sum = (1 - DECK.ratio ** n) / (1 - DECK.ratio);
      strips = Array.from({ length: n }, (_, k) => (room * DECK.ratio ** k) / sum);
      if (strips[n - 1] >= DECK.minStrip * W) break;
    }
    let edge = W / 2;
    for (let k = 0; k < n; k++) {
      edge += strips[k];
      const u = strips[k] / strips[0];
      const s = DECK.scaleFar + (1 - DECK.scaleFar) * u;
      const th = DECK.angleNear + (DECK.angleFar - DECK.angleNear) * (1 - u);
      // Turned with its outer edge toward the viewer, that edge projects to
      // (x + half·cos θ) · d / (d − half·sin θ); put it at `edge`.
      const r = (th * Math.PI) / 180;
      const half = (W * s) / 2;
      const x = (edge * (d - half * Math.sin(r))) / d - half * Math.cos(r);
      slots.push({ x, th, s, edge });
    }
    return { slots, d };
  }

  // Where a card `off` places from the middle goes, and how dim it is. While
  // the carousel scrolls (`moving`), `off` is fractional: between two places,
  // a card is part way from one to the other. `push` moves it outward, in px;
  // `unit` is a place's width when there's no room for cards.
  function deckPlace(slots, off, { push = 0, moving = false, unit = 0 } = {}) {
    const d = Math.abs(off);
    const sign = Math.sign(off);
    const n = slots.length;
    if (!d) return { transform: 'none', dim: 0 };
    if (!n && !moving) return { transform: 'none', dim: Math.min(0.85, 0.15 + d * DECK.fade) };
    if (!n) {
      // No room for cards beside the stage: while scrolling, they slide in
      // from off screen.
      return { transform: `translateX(${off * unit}px)`, dim: Math.min(d, 1) * 0.3 };
    }
    const k = Math.min(Math.floor(d), n);
    const f = k === n ? 0 : d - k;
    const a = k ? slots[k - 1] : { x: 0, th: 0, s: 1 };
    const b = slots[Math.min(k, n - 1)];
    const x = a.x + (b.x - a.x) * f + push;
    const th = a.th + (b.th - a.th) * f;
    const s = a.s + (b.s - a.s) * f;
    const far = 0.15 + DECK.fade;
    return {
      transform: `translateX(${sign * x}px) rotateY(${-sign * th}deg) scale(${s})`,
      dim: d < 1 ? d * far : Math.min(0.85, 0.15 + d * DECK.fade),
    };
  }

  // Peeking at the card D places out fans the deck open on its side, like a
  // hand of cards: every other card there shows DECK.ratio as much of itself,
  // as if one place further out, and the peeked card takes the room that
  // frees. How far (px, outward) that moves the card j places out, by j.
  function deckFan(slots, W, D) {
    const n = slots.length;
    const E = [W / 2, ...slots.map((t) => t.edge)]; // where each share ends; E[0] the stage's edge
    const strip = (j) => E[j] - E[j - 1];
    let gain = 0;
    for (let j = 1; j <= n; j++) if (j !== D) gain += strip(j) * (1 - DECK.ratio);
    const shift = [0];
    let e = E[0];
    for (let j = 1; j <= n; j++) {
      e += j === D ? strip(j) + gain : strip(j) * DECK.ratio;
      shift.push(e - E[j]);
    }
    return shift;
  }

  // How much of the card D places out shows while it's peeked at, in its own
  // px: its share, and what every other card on that side gives up.
  function deckOpen(slots, W, D) {
    const E = [W / 2, ...slots.map((t) => t.edge)];
    let open = E[D] - E[D - 1];
    for (let j = 1; j < E.length; j++) if (j !== D) open += (E[j] - E[j - 1]) * (1 - DECK.ratio);
    const t = slots[D - 1];
    return open / (t.s * Math.cos((t.th * Math.PI) / 180));
  }

  // A card for an account's stories: its picture, avatar and a dot per story.
  function deckCard(reel) {
    const img = el('img', { className: 'sv-peek-img', alt: '', decoding: 'async', draggable: false, fetchPriority: 'low' });
    const avatar = el('img', { className: 'sv-peek-avatar', alt: reel.username, title: reel.username, decoding: 'async', draggable: false });
    if (reel.pic) avatar.src = reel.pic;
    const dots = el('div', { className: 'sv-peek-dots' });
    const label = el('div', { className: 'sv-peek-label' }, avatar, dots);
    const card = el('div', { className: 'sv-peek' }, el('div', { className: 'sv-peek-clip' }, img), el('div', { className: 'sv-peek-dim' }), label);
    card.parts = { img, dots };
    card.reel = reel;
    // Opaque until its picture is in (see .sv-peek-wait); one that fails
    // stays black.
    img.addEventListener('load', () => card.classList.remove('sv-peek-wait'));
    // What it showed before, behind its picture until that is in (cardPicture).
    const clearBehind = () => {
      if (card.behind) card.behind.remove();
      card.behind = null;
    };
    img.addEventListener('load', clearBehind);
    img.addEventListener('error', clearBehind);
    return card;
  }

  // Show `src` on a card (`pic`: a profile picture, drawn blurred).
  function cardPicture(card, src, pic) {
    const { img } = card.parts;
    // `ready`: decoded already, so it shows the one before until it's in.
    const put = (ready) => {
      if (card.want !== src) return;
      img.src = src;
      card.classList.toggle('sv-peek-wait', !ready && !img.complete);
      card.classList.toggle('sv-peek-pic', pic);
    };
    if (card.want === src) return;
    card.want = src;
    // A card already showing a picture keeps it until the next one is in (or
    // fails), as scrubbing would otherwise flash the black of .sv-peek-wait
    // between stories: behind the next, which comes in over it as it loads,
    // blurry then sharp (Instagram's are progressive JPEGs). From or to the
    // profile picture, only once in.
    if (!img.getAttribute('src') || card.classList.contains('sv-peek-wait')) put();
    else if (pic || card.classList.contains('sv-peek-pic')) {
      const next = new Image();
      next.src = src;
      if (next.complete) put(true);
      else next.decode().then(() => put(true), () => put());
    } else {
      const shown = img.complete && img.naturalWidth ? img : card.behind;
      const still = shown && stillOf(shown, img);
      img.src = src;
      if (still && !img.complete) {
        if (card.behind) card.behind.replaceWith(still);
        else img.before(still);
        card.behind = still;
      }
    }
  }

  // Cards (key -> card) whose stop has gone from the track (an account's
  // stories came in since it had one card, or the deck switched between a
  // card per account and per story) are reused, so as not to flash empty:
  // each becomes that of a stop of its account with none, nearest the stage
  // first, taking the card whose place (`off` from the stage, as off(stop)
  // gives a stop's) was nearest; it shows what it did until the stop's
  // picture is in. Any left over go. Returns the stops' keys -> cards.
  function deckSpare(cards, track, keyOf, idOf, off) {
    const keys = new Set(track.map(keyOf));
    const spare = new Map(); // account id -> cards
    for (const [key, card] of cards) {
      if (keys.has(key)) continue;
      cards.delete(key);
      spare.set(card.reel.id, [...(spare.get(card.reel.id) || []), card]);
    }
    const reuse = new Map();
    for (const [id, left] of spare) {
      const free = track.filter((st) => idOf(st) === id && !cards.has(keyOf(st))).sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)));
      for (const st of free) {
        if (!left.length) break;
        left.sort((a, b) => Math.abs(a.off - off(st)) - Math.abs(b.off - off(st)));
        reuse.set(keyOf(st), left.shift());
      }
      for (const card of left) card.remove();
    }
    return reuse;
  }

  // Apply styles at once, without transitions.
  function deckSnap(node, apply) {
    node.classList.add('sv-snap');
    apply();
    node.getBoundingClientRect();
    node.classList.remove('sv-snap');
  }

  return { deckSlots, deckPlace, deckFan, deckOpen, deckCard, cardPicture, deckSnap, deckSpare };
})());
