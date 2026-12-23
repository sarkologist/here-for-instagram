// The list opens with what this account already knows. Scanning and feed
// updates can change it while it's open. Keep the search and scroll position.
Object.assign(Sinsta, (() => {
  'use strict';
  const { el, icon, favourites: favs, discovery, me } = Sinsta;
  const STAR = ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.8z'];
  const button = (label, ...kids) => el('button', { type: 'button', title: label, ariaLabel: label }, ...kids);
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  let panel, refresh;

  function manageButton() {
    const b = button('Manage Favourites', icon(['M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5']),
      el('span', { className: 'sinsta-label' }, 'Manage'));
    b.className = 'sinsta-manage';
    b.onclick = manageFavourites;
    return b;
  }

  function manageFavourites() {
    if (panel?.open || !me()) return;
    const account = me();
    favs.sync();
    const count = el('span', { className: 'fm-count' });
    const close = button('Close', icon(['M6 6l12 12M18 6L6 18']));
    const status = el('span', { role: 'status' });
    const explanation = el('p', { className: 'fm-explanation' },
      'Instagram doesn’t give Here your full Favourites list. We check the accounts you follow a few at a time to avoid Instagram’s limits. You can keep browsing.');
    const pause = el('button', { type: 'button' });
    const search = el('input', { type: 'search', placeholder: 'Find an account', ariaLabel: 'Find an account' });
    const sort = el('select', { ariaLabel: 'Sort favourites' },
      el('option', { value: 'old' }, 'Quietest first'),
      el('option', { value: 'new' }, 'Most recent'),
      el('option', { value: 'name' }, 'Username'));
    const hint = el('p', {});
    const waiting = el('ul', { ariaLabel: 'Pending favourites' });
    const pending = el('section', { className: 'fm-pending' },
      el('h3', {}, 'Pending'), hint, waiting);
    const list = el('ul', { ariaLabel: 'Current favourites' });
    const note = el('div', { className: 'fm-note', role: 'status', hidden: true });
    const dialog = el('dialog', { id: 'sinsta-manager', ariaLabel: 'Manage Favourites' },
      el('header', {}, el('h2', {}, 'Manage Favourites'), count, close),
      el('div', { className: 'fm-progress' }, status, pause), explanation,
      el('div', { className: 'fm-tools' }, search, sort),
      el('p', {}, 'Dates show the latest post Here has seen in your feeds.'),
      list, note);
    panel = dialog;
    const current = () => dialog.open && me() === account;
    const busy = new Set();

    async function change(key, username, want, fromPending = false) {
      const token = key || username;
      if (!current() || busy.has(token) || (key && favs.ids()?.has(key) === want)) return;
      busy.add(token);
      note.hidden = true;
      render();
      const id = key || await Sinsta.lookUpId(username);
      const result = id && me() === account && (!want || favs.ids().size < favs.limit)
        ? await Sinsta.setFavourite(id, want) : null;
      busy.delete(token);
      if (me() !== account) return;
      if (result === want) favs.set(id, username, want, true);
      else if (want && !fromPending) favs.editPending(id, username, true);
      if (!current()) return;
      note.hidden = false;
      if (result !== want) note.replaceChildren(`Couldn’t update @${username}. Try again later.`);
      else if (want) note.replaceChildren(`${fromPending ? 'Added' : 'Restored'} @${username}.`);
      else {
        const undo = button('Undo removal', 'Undo');
        undo.onclick = () => change(id, username, true);
        note.replaceChildren(el('span', {}, `Removed @${username}.`), undo);
        undo.focus();
      }
      render();
    }

    // Reuse the anchor through discovery updates while a hover is in flight.
    const links = new Map();
    function profile(id, user) {
      const key = id || user;
      let link = links.get(key);
      if (link?.dataset.cardUser !== user) {
        link = el('a', { href: '/' + encodeURIComponent(user) + '/', target: '_blank', rel: 'noopener' }, '@' + user);
        link.dataset.cardUser = user;
        if (id) link.dataset.cardId = id;
        links.set(key, link);
      }
      return link;
    }

    function renderPending(full) {
      const rows = favs.pending();
      if (!rows.length) return pending.remove();
      if (!pending.isConnected) dialog.querySelector('header').after(pending);
      hint.textContent = full ? 'All 50 spots are taken. Remove a favourite below, then choose Add.'
        : 'Try Add again. If you have 50 favourites, remove one below first.';
      const focused = document.activeElement?.dataset.pendingAction;
      waiting.replaceChildren(...rows.map(([id, user]) => {
        const add = button(`Add @${user} to Favourites`, 'Add');
        const dismiss = button(`Dismiss @${user} from pending`, 'Dismiss');
        add.dataset.pendingAction = 'add:' + (id || user);
        dismiss.dataset.pendingAction = 'dismiss:' + (id || user);
        add.disabled = full || busy.has(id || user);
        dismiss.disabled = busy.has(id || user);
        add.onclick = () => change(id, user, true, true);
        dismiss.onclick = () => {
          if (current()) favs.editPending(id, user, false);
        };
        return el('li', {}, profile(id, user), add, dismiss);
      }));
      if (focused) [...waiting.querySelectorAll('button')].find(b => b.dataset.pendingAction === focused)?.focus({ preventScroll: true });
    }

    function render() {
      if (!current()) return dialog.close();
      const state = discovery.status();
      const entries = favs.entries();
      renderPending(entries.length >= favs.limit);
      count.textContent = `${entries.length} / ${favs.limit}`;
      const checked = (state.checked || 0).toLocaleString();
      status.textContent = state.unavailable ? 'Can’t save progress in this browser.'
        : state.paused ? `Paused · ${checked} checked`
        : state.done && state.incomplete ? 'Some accounts couldn’t be checked.'
        : state.done ? `Checked ${date.format(state.done)}`
        : Sinsta.heldBack() || state.failed ? `Waiting to retry · ${checked} checked`
        : `Checking Following · ${checked} checked`;
      explanation.hidden = !!(state.done || state.unavailable);
      pause.hidden = !!state.unavailable;
      pause.textContent = state.paused ? 'Resume' : state.done ? 'Pause updates' : 'Pause';
      const term = search.value.trim().replace(/^@/, '').toLowerCase();
      const rows = entries.filter(([, user]) => user.toLowerCase().includes(term));
      rows.sort(([a, x], [b, y]) => {
        const diff = favs.lastPost(a) - favs.lastPost(b);
        return (sort.value === 'old' ? diff : sort.value === 'new' ? -diff : 0) || x.localeCompare(y);
      });
      const focused = document.activeElement?.dataset.favId;
      list.replaceChildren(...rows.map(([id, user]) => {
        const star = button(`Remove @${user} from Favourites`, icon(STAR));
        star.dataset.favId = id;
        star.disabled = busy.has(id);
        star.onclick = () => change(id, user, false);
        const time = favs.lastPost(id);
        return el('li', {}, el('div', {}, profile(id, user), el('small', {}, time ? date.format(time * 1000) : 'No posts seen')), star);
      }));
      if (!rows.length) list.append(el('li', { className: 'fm-empty' }, term ? 'No matching favourites.' : 'No favourites found yet.'));
      if (focused) [...list.querySelectorAll('button')].find(b => b.dataset.favId === focused)?.focus({ preventScroll: true });
    }

    refresh = render;
    search.oninput = sort.onchange = () => { list.scrollTop = 0; render(); };
    pause.onclick = async () => {
      if (!current()) return;
      pause.disabled = true;
      try { await discovery.toggle(); }
      catch (_) { status.textContent = 'Couldn’t save this change.'; }
      finally { pause.disabled = false; }
    };
    close.onclick = () => dialog.close();
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    };
    const guard = setInterval(() => { if (!current()) dialog.close(); }, 1000);
    dialog.onclose = () => {
      clearInterval(guard);
      if (dialog === panel) Sinsta.closeProfileCard();
      dialog.remove();
      if (dialog === panel) panel = refresh = null;
    };
    document.body.append(dialog);
    dialog.showModal();
    render();
    discovery.start(true);
  }

  // Leave keyboard navigation and scrolling to the native modal.
  for (const type of ['keydown', 'wheel']) window.addEventListener(type, e => {
    if (!panel?.open) return;
    if (e.key === 'Escape' && panel.querySelector('.sinsta-confirm, .sinsta-card')) {
      e.preventDefault();
      Sinsta.closeProfileCard();
    }
    e.stopImmediatePropagation();
  }, true);
  favs.onChange(() => refresh?.());
  discovery.onChange(() => refresh?.());
  return { manageButton, manageFavourites };
})());
