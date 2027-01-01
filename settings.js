// Settings: the gear at the end of the tab bar opens them in a panel over
// the page, with the layout (feed.js's List / Grid switch and column count,
// for the view on screen) and the Feedback link. Those below and the layout
// are kept in the page's local storage, shared by every Instagram tab: a
// change shows in all of them at once, and survives the extension being
// reloaded or removed. Older copies in the extension's storage move over.
//
// - tabs: which of the bar's tabs show (at least one does). A hidden tab's
//   address still works; it is only out of the bar, and Home's links no
//   longer land on it.
// - cardPerStory: in the story viewer, a card per story rather than per
//   account (C flips it there too).
// - byPerson: Following and Favourites one person at a time (people.js)
//   rather than all together, newest first.
// - autoRemute: in the player and story viewer, unmuting lasts only for the
//   post or story on screen; the next starts muted.
// - resetSpeed: start each post or story at 1×.
// - unmuteOnSpeedUp: turn on sound when switching above 1×.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon, onTop } = Sinsta;
  const KEY = 'sinsta-settings';
  const OLD_PER_STORY = 'storyCardPerStory'; // before there were settings
  const ext = typeof browser === 'object' && browser.storage && browser.storage.local;
  const GEAR = [
    'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
    'M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z',
  ];

  const readLocal = (key) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch (_) { return undefined; }
  };
  const writeLocal = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) { return false; }
  };
  // An old copy in the extension's storage is moved over, then removed, so
  // it can't come back if the page's storage is cleared later.
  const dropExt = async (keys) => {
    if (!ext || !keys.length) return;
    try { await ext.remove(keys); } catch (_) {}
  };

  let values = { hiddenTabs: [], cardPerStory: false, byPerson: false, gridMosaic: false, autoRemute: false, resetSpeed: false, unmuteOnSpeedUp: false };
  const heard = new Set();
  const tell = () => { for (const fn of heard) fn(values); };
  const take = (got) => {
    // Keep the choice made when this setting applied only to Reels.
    const { reelsMosaic, ...current } = got || {};
    values = { ...values, gridMosaic: reelsMosaic ?? values.gridMosaic, ...current };
    tell();
  };

  const ready = (async () => {
    let got = readLocal(KEY);
    window.addEventListener('storage', (e) => {
      if (e.storageArea === localStorage && e.key === KEY) take(readLocal(KEY));
    });
    if (ext && got !== undefined) {
      take(got);
      // The local copy is used; drop any old copy in the extension's storage.
      ext.get([KEY, OLD_PER_STORY]).then((old) => {
        const keys = [KEY, OLD_PER_STORY].filter((k) => old[k] !== undefined);
        if (keys.length) return dropExt(keys);
      }).catch(() => {});
      return;
    }
    let moved = [];
    let migrated = false;
    if (ext) {
      try {
        const old = await ext.get([KEY, OLD_PER_STORY]);
        const latest = readLocal(KEY); // may have been written by another tab meanwhile
        if (latest !== undefined) got = latest;
        else if (old[KEY] !== undefined) {
          got = old[KEY];
          migrated = true;
        } else if (old[OLD_PER_STORY] !== undefined) {
          got = { cardPerStory: !!old[OLD_PER_STORY] };
          migrated = true;
        }
        moved = [KEY, OLD_PER_STORY].filter((k) => old[k] !== undefined);
      } catch (_) { /* (the local copy still loads) */ }
    }
    take(got);
    // Only rewrite the local copy when moving/updating an old one, so a
    // change made while ext.get() was out isn't overwritten.
    if (migrated && got && writeLocal(KEY, values)) got = values;
    if (moved.length && got !== undefined && readLocal(KEY) !== undefined) await dropExt(moved);
  })();

  const settings = {
    get: (k) => values[k],
    shouldUnmute(previous, next) {
      return values.unmuteOnSpeedUp && previous <= 1 && next > 1;
    },
    resetPlayback({ muted, speed }, setMuted, setSpeed) {
      if (values.autoRemute && !muted) setMuted(true);
      if (values.resetSpeed && speed !== 1) setSpeed(1);
    },
    // fn(values), now and on every change, from this tab or another.
    onChange(fn) {
      heard.add(fn);
      fn(values);
    },
    set(k, v) {
      values = { ...values, [k]: v };
      writeLocal(KEY, values);
      tell();
    },
    ready,
  };

  // Each tab holds its own snapshot. Give layout and each view's count
  // their own keys so a save in an older tab can't roll them back.
  const SURFACE = 'sinsta-surface';
  const LAYOUT = 'sinsta-layout';
  const columns = (view) => 'sinsta-cols:' + view;
  const prefs = {
    layout: 'grid',
    cols: { following: 4, favorites: 3, algo: 3, reels: 4, explore: 4, profile: 4, 'profile-reels': 4, search: 4, saved: 4 },
    muted: false,
    volume: 1,
    speed: 1,
    comments: true,
  };

  function write(key, value) {
    return writeLocal(key, value);
  }

  const surfaceSettings = {
    prefs,
    saveLayout(layout) {
      prefs.layout = layout;
      write(LAYOUT, layout);
    },
    saveColumns(view, count) {
      prefs.cols[view] = count;
      write(columns(view), count);
    },
    save() {
      // Older installs have only this snapshot. Separate keys always win.
      write(SURFACE, prefs);
    },
    async loadPrefs() {
      const views = Object.keys(prefs.cols);
      const keys = [SURFACE, 'sinsta-reels', LAYOUT, ...views.map(columns)];
      const got = Object.fromEntries(keys.map((k) => [k, readLocal(k)]));
      if (ext) {
        let old = {};
        try { old = await ext.get(keys); } catch (_) {}
        const moved = [];
        for (const k of keys) {
          if (old[k] === undefined) continue;
          const local = readLocal(k); // may have been written by another tab meanwhile
          if (local !== undefined) {
            got[k] = local;
            moved.push(k);
          } else if (got[k] !== undefined) {
            moved.push(k); // (the local copy was there before the await)
          } else {
            got[k] = old[k];
            if (write(k, old[k])) moved.push(k);
          }
        }
        if (moved.length) await dropExt(moved);
      }
      const stored = got[SURFACE];
      const old = got['sinsta-reels'];
      if (stored) Object.assign(prefs, stored, { cols: { ...prefs.cols, ...stored.cols } });
      else if (old) {
        prefs.layout = old.grid === false ? 'list' : 'grid';
        if (old.columns) prefs.cols.reels = old.columns;
        for (const k of ['muted', 'volume']) if (k in old) prefs[k] = old[k];
      }
      // Round speeds saved on the old quarter-step scale to the nearest tenth.
      prefs.speed = Sinsta.shiftSpeed(prefs.speed, 0);
      if (prefs.lastSpeed) prefs.lastSpeed = Sinsta.shiftSpeed(prefs.lastSpeed, 0);
      prefs.layout = got[LAYOUT] ?? prefs.layout;
      for (const view of views) prefs.cols[view] = got[columns(view)] ?? prefs.cols[view];
    },
  };

  // The tab bar's tabs, in its order, once settingsButton has them.
  let order = [];
  const tabShown = (id) => !values.hiddenTabs.includes(id);
  // Where Home lands with no last view: Algo, or with it out of the bar, the
  // first tab left.
  const homeView = () => (tabShown('algo') ? 'algo' : order.find(tabShown) || 'algo');

  // The gear and its panel, for the bar's groups of tabs (.sinsta-tab, each
  // with data-view), view(id): { label }, and the slot for the layout
  // controls. Tabs unticked leave the bar, and a group with none left goes.
  // Snapshot on opening. Reading it costs no Instagram requests.
  function requestUsage() {
    const rows = el('div', {});
    const details = el('details', { className: 'sinsta-usage' },
      el('summary', {}, 'Requests in the last 24 hours'), rows);
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      const account = Sinsta.me();
      rows.replaceChildren();
      if (!details.open || !account) return;
      const key = SinstaPacing.key(account);
      try {
        const stored = await ext.get(key);
        if (current !== generation || account !== Sinsta.me()) return;
        const { total, counts } = SinstaPacing.usage(stored[key]);
        const line = (label, n) => el('div', {}, el('span', {}, label), el('b', {}, n.toLocaleString()));
        rows.replaceChildren(line('Total across tabs', total),
          ...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => line(SinstaPacing.purposes[k], n)),
          el('p', { className: 'sinsta-set-note' }, 'Daily limit 3,000 per account. Reopen for updated counts.'));
      } catch (_) {
        if (current === generation) rows.textContent = 'Request counts unavailable.';
      }
    }
    details.addEventListener('toggle', refresh);
    return details;
  }

  function settingsButton(groups, view, slot) {
    order = groups.flatMap((g) => [...g.children].map((t) => t.dataset.view));
    const tabs = order.map((id) => ({ id, label: view(id).label }));
    const gear = el('button', { type: 'button', className: 'sinsta-gear', title: 'Settings' }, icon(GEAR));
    gear.setAttribute('aria-label', 'Settings');
    gear.setAttribute('aria-expanded', 'false');
    const tabBoxes = tabs.map((t) => {
      const box = el('input', { type: 'checkbox' });
      box.dataset.view = t.id;
      box.addEventListener('change', () => {
        const hidden = tabBoxes.filter((b) => !b.checked).map((b) => b.dataset.view);
        settings.set('hiddenTabs', hidden);
      });
      return box;
    });
    const mosaic = el('input', { type: 'checkbox', name: 'gridMosaic' });
    mosaic.addEventListener('change', () => settings.set('gridMosaic', mosaic.checked));
    const perStory = el('input', { type: 'checkbox', name: 'cardPerStory' });
    perStory.addEventListener('change', () => settings.set('cardPerStory', perStory.checked));
    const autoRemute = el('input', { type: 'checkbox', name: 'autoRemute' });
    const resetSpeed = el('input', { type: 'checkbox', name: 'resetSpeed' });
    const unmuteOnSpeedUp = el('input', { type: 'checkbox', name: 'unmuteOnSpeedUp' });
    autoRemute.addEventListener('change', () => settings.set('autoRemute', autoRemute.checked));
    resetSpeed.addEventListener('change', () => settings.set('resetSpeed', resetSpeed.checked));
    unmuteOnSpeedUp.addEventListener('change', () => settings.set('unmuteOnSpeedUp', unmuteOnSpeedUp.checked));
    const by = ['time', 'person'].map((v) => {
      const box = el('input', { type: 'radio', name: 'sinsta-by', value: v });
      box.addEventListener('change', () => box.checked && settings.set('byPerson', v === 'person'));
      return box;
    });
    const row = (box, ...text) => el('label', { className: 'sinsta-set-row' }, box, ...text);
    const manage = el('button', { type: 'button', className: 'sinsta-set-manage' }, 'Manage Favourites');
    manage.addEventListener('click', () => { show(false); gear.focus(); Sinsta.manageFavourites(); });
    const usage = requestUsage();
    const log = el('textarea', { readOnly: true, rows: 8, ariaLabel: 'Diagnostic report' });
    const diagnostics = el('details', { className: 'sinsta-diagnostics' },
      el('summary', {}, 'Diagnostic report'),
      el('p', { className: 'sinsta-set-note' }, 'This tab, newest first. Select to copy. Cleared on reload.'), log);
    diagnostics.addEventListener('toggle', () => {
      if (!diagnostics.open) { log.value = ''; return; }
      const view = document.querySelector('#sinsta-surface > .sf-grid') ? 'Here grid'
        : document.querySelector('#sinsta-surface > .sf-list') ? 'Here list' : 'No Here grid or list';
      log.value = view + '\n' + Sinsta.diagnosticReport();
      log.scrollTop = 0;
    });
    log.addEventListener('click', () => log.select());
    const panel = el('div', { id: 'sinsta-settings', hidden: true, role: 'dialog' },
      el('section', { className: 'sinsta-set-layout' }, el('h3', {}, 'Layout'), slot,
        el('p', { className: 'sinsta-set-note' }, 'Each tab keeps its own number of columns.'),
        row(mosaic, 'Uncropped mosaic in all grids')),
      el('h3', {}, 'Following and Favourites'),
      row(by[0], 'Newest first'),
      row(by[1], 'One person at a time'), manage,
      el('h3', {}, 'Tabs'),
      el('div', { className: 'sinsta-set-tabs' }, ...tabBoxes.map((b, i) => row(b, tabs[i].label))),
      el('h3', {}, 'Playback'),
      row(autoRemute, 'Mute again for each post or story'),
      row(resetSpeed, 'Reset speed to 1× for each post or story'),
      row(unmuteOnSpeedUp, 'Turn on sound when switching above 1×'),
      el('h3', {}, 'Stories'),
      row(perStory, 'A card per story', el('span', { className: 'sinsta-set-key' }, 'C')),
      usage, diagnostics, el('div', { className: 'sinsta-set-foot' }, Sinsta.feedbackLink));
    panel.setAttribute('aria-label', 'Settings');

    settings.onChange((v) => {
      for (const b of tabBoxes) b.checked = !v.hiddenTabs.includes(b.dataset.view);
      // The last tab showing stays.
      const on = tabBoxes.filter((b) => b.checked);
      for (const b of tabBoxes) b.disabled = on.length === 1 && b.checked;
      mosaic.checked = !!v.gridMosaic;
      perStory.checked = !!v.cardPerStory;
      autoRemute.checked = !!v.autoRemute;
      resetSpeed.checked = !!v.resetSpeed;
      unmuteOnSpeedUp.checked = !!v.unmuteOnSpeedUp;
      by[0].checked = !v.byPerson;
      by[1].checked = !!v.byPerson;
      for (const g of groups) {
        for (const t of g.children) t.hidden = !tabShown(t.dataset.view);
        g.hidden = ![...g.children].some((t) => !t.hidden);
      }
      if (!panel.hidden) place(); // the gear moves with the tabs
    });

    // Under the gear, its right edge in line with the gear's, kept on screen.
    function place() {
      const r = gear.getBoundingClientRect();
      panel.style.top = `${Math.round(r.bottom + 8)}px`;
      panel.style.left = `${Math.max(8, Math.round(r.right - panel.offsetWidth))}px`;
    }
    function show(on) {
      if (on === !panel.hidden) return;
      panel.hidden = !on;
      if (!on) usage.open = diagnostics.open = false;
      gear.setAttribute('aria-expanded', String(on));
      if (on) {
        onTop(panel); // over Instagram's page and ours
        place();
      } else if (panel.matches(':popover-open')) panel.hidePopover();
    }
    gear.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      show(panel.hidden);
    });
    document.addEventListener('pointerdown', (e) => {
      if (!panel.hidden && !panel.contains(e.target) && !gear.contains(e.target)) show(false);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || panel.hidden) return;
      e.stopPropagation();
      show(false);
      gear.focus();
    }, true);
    // It stays by the gear as the window changes or the page scrolls (as
    // the layout controls can scroll it, on profiles).
    const follow = () => !panel.hidden && place();
    window.addEventListener('resize', follow);
    document.addEventListener('scroll', follow, { capture: true, passive: true });
    return gear;
  }

  return { settings, surfaceSettings, settingsButton, tabShown, homeView };
})());
