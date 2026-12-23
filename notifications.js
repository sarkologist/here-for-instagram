// Per-account badge checks. Only the visible tab holding the lock asks
// Instagram. The other tabs can render the same count and best matches.
Sinsta.notifications = (trayReel) => {
  'use strict';
  const { me, api, el, icon, userIds, fetchReels, recentPosts, openViewer, go, favourites } = Sinsta;
  const storage = typeof browser === 'object' && browser.storage?.local;
  const key = account => 'sinsta-badge-' + account;
  const read = async id => (storage ? (await storage.get(id))[id] : JSON.parse(localStorage.getItem(id))) || {};
  // Some notifications light the Notifications dot but never appear in the
  // web panel, such as "X added to their story" for accounts you get alerts
  // for. Say so on the dot, and guess what they are: a notification arrives
  // right after what it is about, so look for stories and posts by followed
  // accounts published between the last check without it and the first
  // check with it.
  const BADGE_MS = 60000;
  const SLACK = 120; // seconds a notification may trail what it is about
  const PRECISE = 15 * 60; // a narrower window gives a confident guess
  const PHONE = ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11 18h2'];
  let owner, appOnly = 0, guesses = [], precise = false;
  let timer;
  function schedule(delay) {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(() => checkBadge(), delay);
  }

  function show(account, state) {
    if (account !== me()) return;
    owner = account;
    if (state.at > Date.now() - BADGE_MS) schedule(state.at + BADGE_MS - Date.now());
    appOnly = state.count || 0;
    guesses = state.guesses || [];
    precise = state.windows?.every(([a, b]) => b - a <= PRECISE + SLACK);
    syncBadgeTip();
  }
  if (storage) browser.storage.onChanged.addListener((changes, area) => {
    const account = me();
    if (area === 'local' && changes[key(account)]) show(account, changes[key(account)].newValue || {});
  });
  else window.addEventListener('storage', e => {
    if (e.key === key(me())) show(me(), JSON.parse(e.newValue) || {});
  });

  async function checkBadge(afterClick = 0) {
    schedule(BADGE_MS);
    const account = me();
    if (!account || document.hidden) return;
    const id = key(account);
    const visible = () => account === me() && !document.hidden;
    try {
      // A newly visible tab may have missed the broadcast.
      const cached = await read(id);
      if (!visible()) return;
      show(account, cached);
      const due = state => !state.at || Date.now() - state.at >= BADGE_MS || state.at < afterClick;
      if (!due(cached) || !Sinsta.allowBackground(1)) return;
      await favourites.exclusive(id, async () => {
        const state = await read(id);
        if (!visible() || !due(state)) return;
        // A slow lookup must not hold up a check after opening Notifications.
        const signal = AbortSignal.timeout(15000);
        const current = () => visible() && !signal.aborted;
        const write = async () => {
          if (storage) await storage.set({ [id]: state });
          else localStorage.setItem(id, JSON.stringify(state));
          show(account, state);
        };
        let at;
        const n = await Sinsta.appOnlyNotifications({ current, signal, onSend() { at = Date.now(); } });
        if (!at || account !== me()) return;
        state.at = at;
        if (n === null) return write(); // share failed attempts too
        const now = Math.floor(at / 1000);
        if (!n) {
          state.windows = [];
          delete state.guesses;
        } else if (!state.count || n > state.count) {
          const from = Math.max(state.quietAt || 0, now - 86400) - SLACK;
          state.windows = [...(state.windows || []), [from, now]].slice(-5);
          delete state.guesses;
        }
        state.count = n;
        state.quietAt = now;
        await write();
        if (!n || state.guesses || !current() || !Sinsta.allowBackground(4)) return;
        const found = await guessAppOnly(state.windows, current, signal);
        if (!current()) return;
        state.guesses = found;
        await write();
      });
    } catch (_) { /* Try again on the next visible check. */ }
  }

  async function guessAppOnly(windows, current, signal) {
    // Visibility can change before the DOM sweep updates the active ID set.
    const favIds = new Set(favourites.entries().map(([id]) => id));
    const opts = { background: true, current, signal, purpose: 'guesses' };
    const since = Math.min(...windows.map((w) => w[0]));
    const inWindow = (t) => windows.some(([a, b]) => t > a && t <= b + 60);
    // Instagram's stories tray stops at 120 accounts, so favourites' stories
    // are asked for directly too. Favourites rank first: alerts are usually
    // for accounts you care about.
    const [tray, favReelsNow, posts] = await Promise.all([
      api('/api/v1/feed/reels_tray/', opts),
      favIds.size ? fetchReels([...favIds], opts) : null,
      recentPosts(since, 4, opts),
    ]);
    if (!current()) return [];
    const reelsById = new Map();
    for (const reel of [...((tray && tray.tray) || []).map(trayReel), ...(favReelsNow || [])]) {
      if (reel && !reelsById.has(reel.id)) reelsById.set(reel.id, reel);
    }
    const fav = (user) => favIds.has(userIds.get(user));
    const found = [];
    for (const reel of reelsById.values()) {
      if (!inWindow(reel.latest)) continue;
      found.push({ at: reel.latest, fav: fav(reel.username), label: `${reel.username}'s story`, reel });
    }
    for (const p of posts || []) {
      if (inWindow(p.takenAt)) found.push({ at: p.takenAt, fav: fav(p.username), label: `${p.username}'s ${p.kind}`, href: p.href });
    }
    // Only the three labels displayed and their targets, never post bodies.
    return found.sort((a, b) => b.fav - a.fav || b.at - a.at).slice(0, 3);
  }

  function ago(t) {
    const mins = Math.max(1, Math.round((Date.now() / 1000 - t) / 60));
    return mins < 60 ? `${mins}m ago` : `${Math.round(mins / 60)}h ago`;
  }

  function syncBadgeTip() {
    if (owner !== me()) {
      owner = me();
      appOnly = 0;
      guesses = [];
    }
    const svg = document.querySelector('svg[aria-label="Notifications"]');
    const item = svg && svg.closest('a, [role="link"], [role="button"]');
    if (!item) return;
    let tip = appOnly === 0 ? ''
      : appOnly === 1 ? '1 notification that only shows in the Instagram app'
        : `${appOnly} notifications that only show in the Instagram app`;
    if (tip && guesses.length) {
      const list = guesses.slice(0, 3).map((g) => `${g.label} (${ago(g.at)})`);
      tip += `\n${precise ? 'Probably' : 'Possibly'}: ${list.join(', ')}`;
    }
    if (tip && item.title !== tip) {
      item.title = tip;
      item.dataset.sinstaTip = '';
    } else if (!tip && 'sinstaTip' in item.dataset) {
      item.removeAttribute('title');
      delete item.dataset.sinstaTip;
    }
    // The sidebar shows its labels when hovered or wide: put a phone icon and
    // the count after "Notifications" (the label row is too narrow for words).
    // Clicking it opens the best guess instead of the panel.
    const label = [...item.querySelectorAll('span')].find((s) => s.childElementCount === 0 && s.textContent.trim() === 'Notifications');
    const row = label && label.parentElement && label.parentElement.parentElement;
    let note = item.querySelector('.sinsta-app-note');
    if (!tip || !row) {
      if (note) note.remove();
      return;
    }
    if (!note) {
      note = el('span', { className: 'sinsta-app-note' }, icon(PHONE), el('span', {}));
      note.addEventListener('click', (e) => {
        if (!guesses.length) return; // no guess: let it open the panel
        e.preventDefault();
        e.stopPropagation();
        const best = guesses[0];
        if (owner !== me()) return;
        if (best.reel) openViewer([best.reel], 0);
        else if (/^\/(p|reel)\/[\w-]+\/$/.test(best.href)) go(best.href);
      });
    }
    if (note.lastChild.textContent !== String(appOnly)) note.lastChild.textContent = String(appOnly);
    note.title = guesses.length ? `Open ${guesses[0].label}` : tip;
    if (note.parentElement !== row) row.append(note);
  }

  window.addEventListener('load', () => schedule(2000));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else checkBadge();
  });
  // Opening the panel clears the dot: check again shortly after.
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('a:has(svg[aria-label="Notifications"]), [role="link"]:has(svg[aria-label="Notifications"])')) return;
    if (e.target.closest('.sinsta-app-note') && guesses.length) return;
    const clicked = Date.now(), account = me();
    setTimeout(() => { if (account === me()) checkBadge(clicked); }, 3000);
  }, true);

  return syncBadgeTip;
};
