// One scheduler in Firefox's background page. The stand-in (plain web pages
// without extension messaging) runs the same scheduler in memory.
const SinstaPacing = (() => {
  'use strict';
  const minute = 60000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const key = account => 'sinsta-pacing-' + account;
  const backgroundLimit = 20;

  function requestLimit(state, now) {
    let hourly = 0, daily = 0;
    for (const [end, count] of state.minutes || []) {
      if (end <= now - day) continue;
      if (end > now - hour) hourly += count;
      daily += count;
    }
    const block = state.block > now ? state.block : 0;
    // A whole minute expires together. If both windows are full, wait
    // until the later one opens. Neither queues work for later.
    if (block || hourly >= 600 || daily >= 3000) {
      const opens = span => state.minutes.find(([end]) => end > now - span)[0] + span;
      const h = hourly >= 600 ? opens(hour) : 0;
      const d = daily >= 3000 ? opens(day) : 0;
      if (block >= Math.max(h, d)) return { reason: 'instagram', until: block };
      return { reason: d >= h ? 'daily' : 'hourly', until: Math.max(h, d) };
    }
  }

  // Only fixed categories are stored, alongside each minute's total. Older
  // buckets may have a total alone, including part of the upgrade minute.
  const purposes = {
    badge: 'Notification checks', guesses: 'Notification lookups', discovery: 'Favourites discovery',
    tray: 'Stories row', favourites: 'Favourite stories', stories: 'Stories', feed: 'Home feeds',
    explore: 'Explore and search', reels: 'Reels', profile: 'Profiles', media: 'Post details',
    comments: 'Comments', saved: 'Saved posts', sharing: 'Sharing and replies',
    actions: 'Likes, follows and stars', other: 'Other', previous: 'Before tracking',
  };
  function usage(state, now = Date.now()) {
    const counts = {};
    let total = 0;
    for (const [end, count, split] of state?.minutes || []) {
      if (end <= now - day) continue;
      total += count;
      let previous = count;
      for (const [name, n] of Object.entries(split || {})) {
        counts[name] = (counts[name] || 0) + n;
        previous -= n;
      }
      if (previous) counts.previous = (counts.previous || 0) + previous;
    }
    return { total, counts };
  }

  // Count starts in rolling windows. Minute buckets for the longer windows
  // expire only when the whole bucket is outside, up to 59s late.
  function decide(state, kind, now, purpose) {
    const background = kind !== 'foreground';
    const discovery = kind === 'discovery';
    state.starts = (state.starts || []).filter(t => t > now - minute);
    state.background = (state.background || []).filter(t => t > now - minute);
    state.minutes = (state.minutes || []).filter(([end]) => end > now - day);
    const limit = requestLimit(state, now);
    if (limit) return limit;
    if (background && (state.pause > now || state.background.length >= backgroundLimit)) return false;
    if (discovery && now < state.discovery + 15000) return state.discovery + 15000 - now;

    // Four tokens, refilling one every 300ms. Only short limits queue work.
    const refill = Math.max(0, Math.floor((now - (state.at ?? now)) / 300));
    const tokens = Math.min(4, (state.tokens ?? 4) + refill);
    if (state.starts.length >= 60) return state.starts[0] + minute - now;
    if (!tokens) return state.at + 300 - now;
    state.at = tokens === 4 ? now : state.at + refill * 300;
    state.tokens = tokens - 1;
    state.starts.push(now);
    if (background) state.background.push(now);
    if (discovery) state.discovery = now;
    const end = (Math.floor(now / minute) + 1) * minute;
    const last = state.minutes.at(-1);
    const bucket = last?.[0] === end ? last : [end, 0];
    if (bucket !== last) state.minutes.push(bucket);
    bucket[1]++;
    const split = bucket[2] ||= {};
    const name = Object.hasOwn(purposes, purpose) && purpose !== 'previous' ? purpose : 'other';
    split[name] = (split[name] || 0) + 1;
    return true;
  }

  function scheduler(storage) {
    const accounts = new Map();
    function queue(account) {
      const id = key(account);
      const waiting = [];
      let state, busy = false, timer;
      async function pump() {
        if (busy) return;
        busy = true;
        clearTimeout(timer);
        try {
          if (!state) state = storage ? (await storage.get(id))[id] || {} : {};
          while (waiting.length) {
            const job = waiting[0];
            const now = Date.now();
            if (job.priority === 0) {
              // A burst of failures during one pause counts as one incident.
              if (!(state.pause > now)) {
                state.delay = now < state.pause + day ? Math.min(8 * hour, state.delay * 2) : hour / 2;
                state.pause = now + state.delay;
              }
              // A 429 explicitly asks us to stop, even for foreground work.
              if (job.kind === 'limit' && !(state.block > now)) {
                state.pause = Math.max(state.pause, now + state.delay);
              }
              if (Number.isFinite(job.retryAt)) state.pause = Math.max(state.pause, job.retryAt);
              if (job.kind === 'limit') state.block = state.pause;
            } else {
              const result = decide(state, job.kind, now, job.purpose);
              if (typeof result === 'number') {
                timer = setTimeout(pump, result);
                return;
              }
              if (result !== true) {
                waiting.shift().resolve({ allowed: false, pause: state.pause, ...result });
                continue;
              }
            }
            waiting.shift();
            // Reserve before sending. Keep the in-memory reservation even if
            // storage failed and decline the request rather than bypass pacing.
            try {
              if (storage) await storage.set({ [id]: state });
              const limit = job.kind === 'limit' ? requestLimit(state, now) : null;
              job.resolve({ allowed: job.priority !== 0, pause: state.pause, ...limit });
            } catch (_) {
              job.resolve({ allowed: false, pause: state.pause, reason: 'storage' });
            }
          }
        } catch (_) {
          for (const job of waiting.splice(0)) job.resolve({ allowed: false, reason: 'storage' });
        } finally {
          busy = false;
        }
      }
      return (kind, retryAt, purpose) => new Promise(resolve => {
        const priority = kind === 'limit' ? 0 : ['pause', 'foreground', 'background', 'discovery'].indexOf(kind);
        if (priority < 0 || (priority >= 2 && waiting.length > 1)) return resolve({ allowed: false });
        waiting.push({ kind, priority, resolve, retryAt, purpose });
        waiting.sort((a, b) => a.priority - b.priority);
        pump();
      });
    }
    return ({ account, kind, retryAt, purpose }) => {
      if (!accounts.has(account)) accounts.set(account, queue(account));
      return accounts.get(account)(kind, retryAt, purpose);
    };
  }

  return { scheduler, key, backgroundLimit, purposes, usage };
})();
