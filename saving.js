// Saving posts, from the surface and from the player. feed.js makes this
// once, giving it the parts of the surface it uses (`surface`).
const SinstaSaving = (surface) => {
  'use strict';

  const { go, besideColumn, el, icon, onTop, savePost, collections, addToCollection, removeFromCollection, newCollection } = Sinsta;
  const { button, plainClick, syncEverywhere, savesChanged, redraw, playerOpen, closePlayer, PLUS, CLOSE, CHECK } = surface;

  // As on Instagram: saving puts a post in "All posts" and opens a list of
  // your collections beside the button, to put it in one too or make a new
  // one; a note at the bottom says where it went. The pointer resting on the
  // button opens the list too, saved or not. The collections the post is in
  // are ticked, and clicking one puts it in or takes it out, so a saved post
  // can be moved between them without being unsaved.
  // On a page of saved posts, one taken out goes at once (and comes back if
  // that fails).
  const saving = new WeakSet(); // posts whose save is on its way
  const moving = new WeakMap(); // those on their way into or out of collections: how many
  // A post that just came again, with what was pressed on the one it's for
  // (`was`) meanwhile, if that's still on its way.
  const asPressed = (was, it) => (saving.has(was) || moving.get(was) ? { ...it, saved: was.saved, inCollections: was.inCollections } : it);

  // The post that last went from under the pointer, and when: the next one
  // moves up there, and a double click or key isn't meant for that. (Once
  // the pointer has moved on, by more than a shaky click does, they are.)
  let gone = { it: null, at: -Infinity, moved: 0 };
  const justGone = () => performance.now() - gone.at < 500 && gone.moved < 10;
  window.addEventListener('pointermove', (e) => {
    gone.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
  }, { passive: true, capture: true });
  window.addEventListener('click', (e) => {
    if (e.detail < 2 || !justGone()) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  // `from`: the button it was saved with, for the collections to open by.
  async function toggleSave(it, from) {
    if (!it || saving.has(it) || undoing.has(it.pk) || (justGone() && gone.it !== it)) return;
    const on = !it.saved;
    const flip = (v) => {
      it.saved = v;
      syncEverywhere(it);
      redraw(v);
    };
    saving.add(it);
    flip(on);
    if (from && !from.isConnected) gone = { it, at: performance.now(), moved: 0 };
    // Saving with the list already open by the button (from hovering) keeps it.
    const kept = on && saveTo && saveTo.it === it && saveTo.from === from;
    if (!kept) closeSaveTo();
    const picking = on && from && from.isConnected;
    if (picking && !kept) openSaveTo(it, from);
    const ok = await savePost(it.pk, on);
    saving.delete(it);
    if (!ok) {
      flip(!on);
      closeSaveTo();
      toast(on ? "Couldn't save the post." : "Couldn't remove the post from saved.");
      return;
    }
    const had = it.inCollections || [];
    if (!on) it.inCollections = []; // unsaving takes it out of them all
    savesChanged(it, on);
    redraw();
    if (!on) {
      undoable({ it, unsaved: true, ids: had, text: 'Removed from saved.', back: 'Saved again.', label: 'View saved', href: savedHref(null) });
    } else {
      backByHand();
      if (!picking) toast('Saved.', 'View saved', savedHref(null));
    }
  }

  // Your collections, loaded once a page (and more as the list scrolls).
  let colls = null; // { items, after }
  let collsJob = null;
  let collectionUse = 0; // the order in which saves are picked
  let seeks = 4; // pages that may still be loaded just to find those a post is in (see openSaveTo): none once one failed
  function loadCollections(more = false) {
    if (collsJob) return collsJob;
    if (colls && !(more && colls.after)) return Promise.resolve(colls);
    const job = collections(colls?.after ?? null).then((got) => {
      if (collsJob !== job) return null; // a new collection invalidated this load
      collsJob = null;
      if (!got) return colls; // null if nothing could be loaded
      // Merge into the current order: a save may have promoted a collection
      // while this page was on its way.
      const items = new Map(colls?.items.map((c) => [c.id, c]));
      for (const c of got.items) if (!items.has(c.id)) items.set(c.id, c);
      colls = { items: [...items.values()], after: got.after };
      return colls;
    });
    collsJob = job;
    return job;
  }

  function promoteCollection(id, lastUsed) {
    if (!colls) return;
    const items = colls.items.map((c) => (
      c.id === id && lastUsed > (c.lastUsed || 0) ? { ...c, lastUsed } : c
    ));
    items.sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0));
    colls = { ...colls, items };
  }

  // Your username, from the sidebar's Saved link (or Profile's).
  function myName() {
    for (const a of document.querySelectorAll('nav a[href], a[href$="/saved/"]')) {
      const m = (a.getAttribute('href') || '').match(/^\/([\w.]+)\/saved\/$/);
      if (m) return m[1];
    }
    return null;
  }
  function savedHref(col) {
    const me = myName();
    if (!me) return null;
    if (!col || !col.id) return `/${me}/saved/`;
    // Instagram goes by the id; the name part is only for show.
    const slug = col.name.toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '') || 'collection';
    return `/${me}/saved/${slug}/${col.id}/`;
  }

  // Leave for a page of Instagram's, closing the player if it's open.
  function leave(href) {
    closeSaveTo();
    closeNewCollection();
    if (playerOpen()) closePlayer();
    go(href);
  }

  let saveTo = null; // { node, it, from, searchKey, stays }, `stays`: its post went from the page by what was picked in it
  let hoverTimer = 0; // till the list opens for the button under the pointer
  let leaveTimer = 0; // till it closes, the pointer having left both

  // The pointer resting on `btn` opens the list for the post `itemFor` gives;
  // leaving the button and the list closes it (after a moment, to cross the
  // gap between them).
  function hoverSave(btn, itemFor) {
    btn.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse' || justGone()) return;
      clearTimeout(leaveTimer);
      clearTimeout(hoverTimer);
      if (saveTo && saveTo.from === btn) return;
      hoverTimer = setTimeout(() => {
        const it = itemFor();
        if (!it || !btn.isConnected || !btn.matches(':hover') || newCol || (saveTo && saveTo.from === btn)) return;
        closeSaveTo();
        openSaveTo(it, btn, true);
      }, 300);
    });
    btn.addEventListener('pointerleave', () => {
      clearTimeout(hoverTimer);
      leaveSave();
    });
  }
  function leaveSave() {
    clearTimeout(leaveTimer);
    if (saveTo) leaveTimer = setTimeout(closeSaveTo, 300);
  }

  function openSaveTo(it, from, focusSearch = false) {
    const search = el('input', {
      type: 'search', className: 'sf-saveto-search', ariaLabel: 'Search collections', placeholder: 'Search collections', autocomplete: 'off',
    });
    const status = el('div', { className: 'sf-saveto-note', role: 'status' }, 'Loading…');
    const listNode = el('div', { id: 'sinsta-save-collections', className: 'sf-saveto-list', role: 'group', ariaLabel: 'Collections' }, status);
    search.setAttribute('aria-controls', listNode.id);
    const add = button('sf-saveto-add', 'New collection', PLUS);
    const node = el('div', { className: 'sf-saveto', role: 'dialog', ariaLabel: 'Collections' },
      el('div', { className: 'sf-saveto-head' }, el('span', {}, 'Collections'), add), search, listNode);
    saveTo = { node, it, from, searchKey };
    node.addEventListener('pointerenter', () => clearTimeout(leaveTimer));
    node.addEventListener('pointerleave', leaveSave);
    onTop(node);
    placeSaveTo();
    if (focusSearch) search.focus({ preventScroll: true });
    add.addEventListener('click', () => {
      closeSaveTo();
      openNewCollection(it);
    });
    // The collections it's in come first, then the rest, in cached order.
    // A row keeps its place while the list is open, and what loads on
    // scrolling goes after.
    const listed = new Map();
    const open = () => saveTo && saveTo.node === node;
    let loaded;
    let query = '';
    let searchTimer;
    let searchStopped = false;
    let visible = [];
    let active = null;
    const select = (next) => {
      if (active === next) return;
      active?.row.removeAttribute('data-active');
      active = next;
      if (active) {
        active.row.setAttribute('data-active', '');
        search.setAttribute('aria-activedescendant', active.row.id);
      } else search.removeAttribute('aria-activedescendant');
    };
    const filter = (reset = false) => {
      visible = [];
      for (const entry of listed.values()) {
        entry.row.hidden = !entry.name.includes(query);
        if (!entry.row.hidden) visible.push(entry);
      }
      if (reset || !visible.includes(active)) select(visible[0] || null);
      const incomplete = query && loaded?.after && searchStopped;
      status.hidden = visible.length > 0 && !incomplete;
      if (incomplete) status.textContent = "Couldn't search all collections.";
      else if (!visible.length) {
        if (loaded === undefined) status.textContent = 'Loading…';
        else if (!loaded) status.textContent = "Couldn't load your collections.";
        else if (query && loaded.after) status.textContent = 'Searching collections…';
        else status.textContent = query ? 'No matching collections.' : 'No collections yet.';
      }
      placeSaveTo();
    };
    const fill = (got) => {
      if (!open()) return;
      loaded = got;
      const more = got ? got.items.filter((c) => !listed.has(c.id)) : [];
      listNode.append(...[...more.filter((c) => isIn(it, c)), ...more.filter((c) => !isIn(it, c))].map((c) => {
        const tick = icon(CHECK);
        tick.classList.add('sf-saveto-tick');
        const row = el('button', { id: `sinsta-save-collection-${listed.size}`, type: 'button', className: 'sf-saveto-row' },
          c.cover ? el('img', { src: c.cover, alt: '' }) : el('span', { className: 'sf-saveto-blank' }),
          el('span', { className: 'sf-saveto-name' }, c.name), tick);
        markIn(row, isIn(it, c));
        row.addEventListener('click', () => toggleIn(it, c, row));
        listed.set(c.id, { row, collection: c, name: c.name.toLocaleLowerCase() });
        return row;
      }));
      filter();
    };
    // They come 20 at a time: a few more are loaded first if one it's in
    // isn't among them. Not time and again: the pointer only rested here.
    const toTicked = async () => {
      let got = await loadCollections();
      const lacking = () => (it.inCollections || []).some((id) => !got.items.some((c) => c.id === id));
      while (seeks > 0 && open() && got && got.after && lacking() && !Sinsta.heldBack()) {
        const { after } = got;
        seeks--;
        got = await loadCollections(true);
        if (!got || got.after === after) seeks = 0; // (it failed)
      }
      return got;
    };
    // A filter can hide every row and leave nothing to scroll. While the
    // query is active, keep looking through the remaining pages.
    const loadMore = async () => {
      if (!open() || !loaded?.after || collsJob) return;
      do {
        if (query && Sinsta.heldBack()) {
          searchStopped = true;
          filter();
          return;
        }
        const { after } = loaded;
        const got = await loadCollections(true);
        if (!open()) return;
        searchStopped = !got || got.after === after;
        fill(got || loaded);
      } while (!searchStopped && query && loaded?.after);
    };
    toTicked().then((got) => {
      fill(got);
      if (query) loadMore();
    });
    search.addEventListener('input', () => {
      const next = search.value.trim().toLocaleLowerCase();
      // Keep the field under the pointer when filtering makes the list shorter.
      listNode.style.minHeight = next ? getComputedStyle(listNode).height : '';
      const changed = next !== query;
      query = next;
      searchStopped = false;
      if (changed) listNode.scrollTop = 0;
      filter(changed);
      clearTimeout(searchTimer);
      if (query) searchTimer = setTimeout(loadMore, 250);
    });
    listNode.addEventListener('scroll', () => {
      if (query || listNode.scrollTop + listNode.clientHeight < listNode.scrollHeight - 40) return;
      loadMore();
    });
    const selectRow = (e) => {
      if (e.pointerType === 'touch' && e.type !== 'click') return;
      const row = e.target.closest('.sf-saveto-row');
      if (!row || row === active?.row) return;
      const entry = visible.find((candidate) => candidate.row === row);
      if (!entry) return;
      select(entry);
      const focused = document.activeElement;
      if (focused !== row && focused?.matches('.sf-saveto-row')) row.focus({ preventScroll: true });
    };
    for (const type of ['pointermove', 'pointerdown', 'focusin', 'click']) listNode.addEventListener(type, selectRow);

    function searchKey(e) {
      const inSearch = e.target === search;
      if (!inSearch && !e.target.matches('.sf-saveto-row')) return;
      if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (inSearch && e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat && active && !isIn(it, active.collection)) toggleIn(it, active.collection, active.row);
        return;
      }
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      if (!active) return;
      const index = Math.max(0, Math.min(visible.length - 1, visible.indexOf(active) + step));
      select(visible[index]);
      if (!inSearch) active.row.focus({ preventScroll: true });
      // Scroll just the list so a key does not move the page and close it.
      const row = active.row.getBoundingClientRect();
      const list = listNode.getBoundingClientRect();
      if (row.top < list.top) listNode.scrollTop += row.top - list.top;
      else if (row.bottom > list.bottom) listNode.scrollTop += row.bottom - list.bottom;
    }
  }

  function placeSaveTo() {
    if (!saveTo || !saveTo.from.isConnected) return; // (its post went from the page: it stays where it was)
    const { node, from } = saveTo;
    const r = from.getBoundingClientRect();
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    // Above the button if there's room, else below; inside the window.
    let top = r.top - h - 8;
    if (top < 8) top = Math.min(r.bottom + 8, window.innerHeight - h - 8);
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const at = besideColumn(from, node) || { top: Math.max(8, Math.min(top, window.innerHeight - h - 8)), left };
    node.style.setProperty('top', `${at.top}px`, 'important');
    node.style.setProperty('left', `${at.left}px`, 'important');
  }

  function closeSaveTo() {
    clearTimeout(leaveTimer);
    if (!saveTo) return;
    saveTo.node.remove();
    saveTo = null;
  }

  // As on Instagram, putting a post in a collection saves it too.
  async function ensureSaved(it) {
    if (it.saved) return true;
    saving.add(it);
    it.saved = true;
    syncEverywhere(it);
    const ok = await savePost(it.pk, true);
    saving.delete(it);
    if (!ok) {
      it.saved = false;
      syncEverywhere(it);
      toast("Couldn't save the post.");
    } else savesChanged(it, true);
    return ok;
  }

  const isIn = (it, col) => (it.inCollections || []).includes(col.id);
  function markIn(row, on) {
    row.toggleAttribute('data-on', on);
    row.setAttribute('aria-pressed', String(on));
    row.title = on ? 'Remove from this collection' : 'Save to this collection';
  }

  // Put the post in the collection, or take it out if it's in. The list
  // stays open, to change others too.
  async function toggleIn(it, col, row) {
    if (row.dataset.busy) return;
    const on = !isIn(it, col);
    const lastUsed = on ? ++collectionUse : 0;
    const set = (v) => {
      const rest = (it.inCollections || []).filter((id) => id !== col.id);
      it.inCollections = v ? [...rest, col.id] : rest;
      markIn(row, v);
      redraw(v);
      if (saveTo && saveTo.it === it && !saveTo.from.isConnected) saveTo.stays = true;
    };
    row.dataset.busy = '1';
    if (undoing.has(it.pk)) { // what's pressed while it's being put back comes after that
      markIn(row, on);
      const back = await undoing.get(it.pk);
      if (!back || isIn(it, col) === on) { // (after a failure, nothing more is sent unasked)
        markIn(row, isIn(it, col));
        delete row.dataset.busy;
        return;
      }
    }
    moving.set(it, (moving.get(it) || 0) + 1);
    set(on);
    const ok = (!on || (await ensureSaved(it))) && (await (on ? addToCollection : removeFromCollection)(col.id, it.pk));
    delete row.dataset.busy;
    moving.set(it, moving.get(it) - 1);
    if (!ok) {
      set(!on);
      toast(on ? `Couldn't save to "${col.name}".` : `Couldn't remove from "${col.name}".`);
    } else {
      savesChanged(it, on, col.id);
      redraw();
      const link = ['View collection', savedHref(col)];
      if (on) {
        promoteCollection(col.id, lastUsed);
        backByHand();
        toast(`Saved to "${col.name}".`, ...link);
      } else undoable({ it, unsaved: false, ids: [col.id], text: `Removed from "${col.name}".`, back: `Put back in "${col.name}".`, label: link[0], href: link[1], links: true });
    }
  }

  let newCol = null; // { node, it }

  function openNewCollection(it) {
    const input = el('input', { type: 'text', className: 'sf-newcol-name', placeholder: 'Collection name', maxLength: 64 });
    const ok = el('button', { type: 'button', className: 'sf-newcol-save', disabled: true }, 'Save');
    const shut = button('sf-newcol-close', 'Close', CLOSE);
    const err = el('div', { className: 'sf-newcol-error', hidden: true });
    const thumb = it.thumbs && it.thumbs.length ? it.thumbs[it.thumbs.length - 1].url : '';
    const box = el('div', { className: 'sf-newcol-box', role: 'dialog', ariaLabel: 'New collection' },
      el('div', { className: 'sf-newcol-head' }, shut, el('span', {}, 'New collection'), el('span')),
      thumb ? el('img', { className: 'sf-newcol-pic', src: thumb, alt: '' }) : '',
      input, err, ok);
    const node = el('div', { className: 'sf-newcol' }, box);
    newCol = { node, it, input, submit };
    onTop(node);
    input.focus();
    input.addEventListener('input', () => {
      ok.disabled = !input.value.trim();
    });
    shut.addEventListener('click', closeNewCollection);
    node.addEventListener('click', (e) => {
      if (e.target === node) closeNewCollection();
    });
    ok.addEventListener('click', submit);
    async function submit() {
      const name = input.value.trim();
      if (!name || ok.dataset.busy) return;
      ok.dataset.busy = '1';
      ok.disabled = true;
      err.hidden = true;
      const id = (await ensureSaved(it)) ? await newCollection(name, it.pk) : null;
      delete ok.dataset.busy;
      if (id === null) {
        ok.disabled = false;
        err.textContent = "Couldn't make the collection. Try again.";
        err.hidden = false;
        return;
      }
      closeNewCollection();
      colls = collsJob = null; // list it next time
      if (id) it.inCollections = [...(it.inCollections || []), id];
      savesChanged(it, true, id);
      backByHand();
      toast(`Saved to "${name}".`, id ? 'View collection' : 'View saved', savedHref(id ? { id, name } : null));
    }
  }

  function closeNewCollection() {
    if (!newCol) return;
    newCol.node.remove();
    newCol = null;
  }

  // What was taken out can be put back from the note that says so: from a
  // grid, where it's gone from, there's no other way back to the post. Those
  // taken out while such a note shows are kept, the latest last, and put
  // back one at a time from there. Other notes go above it.
  let undos = []; // { it, unsaved, ids, text, back, label, href, links, retry }, `ids`: the collections it was in; `back`: what to say once it's back; `links`: the link shows before that too
  let undoNote = null;
  const undoing = new Map(); // pk -> a post being put back, and (once done) whether it worked
  let lastUndo = Promise.resolve(); // (one at a time)
  const missing = ({ it, ids }) => ids.filter((id) => !isIn(it, { id }));
  const offering = () => undoNote && undoNote.isConnected;
  // Not those put back by hand (once that's sure).
  const stillOut = (u) => saving.has(u.it) || moving.get(u.it) || (u.unsaved ? !u.it.saved : missing(u).length);
  function undoable(u) {
    if (!offering()) undos = [];
    undos.push(u);
    offerUndo();
  }
  // The note for the latest still out, if there's any.
  function offerUndo() {
    undos = undos.filter(stillOut);
    const u = undos.at(-1);
    if (!u) {
      if (undoNote) undoNote.remove();
      return;
    }
    const more = undos.length > 1 ? ` (${undos.length})` : '';
    const btn = el('button', { type: 'button', className: 'sf-undo' }, `${u.retry ? 'Try again' : 'Undo'}${more}`);
    btn.addEventListener('click', () => {
      if (btn.dataset.busy || saving.has(u.it)) return;
      btn.dataset.busy = '1';
      putBack(u);
    });
    const focused = undoNote && undoNote.querySelector('.sf-undo:focus-visible');
    undoNote = toast(u.text, u.links && u.label, u.href, btn);
    if (focused) btn.focus();
  }
  // A post was put back by hand: the note may have been for that one.
  function backByHand() {
    if (offering() && !undos.every(stillOut)) offerUndo();
  }
  // Saved again if it isn't, and back in its collections: at once on the
  // page, and out again if that fails, with the note offering what's left.
  async function putBack(u) {
    const { it } = u;
    const ids = missing(u);
    const save = !it.saved;
    const turn = lastUndo;
    let done;
    lastUndo = new Promise((r) => { done = r; });
    undoing.set(it.pk, lastUndo);
    undos = undos.filter((x) => x !== u);
    const show = (back) => {
      syncEverywhere(it);
      redraw(back);
    };
    saving.add(it);
    it.saved = true;
    it.inCollections = [...(it.inCollections || []), ...ids];
    show(true);
    await turn;
    let ok = true;
    if (save) {
      ok = await savePost(it.pk, true);
      if (ok) savesChanged(it, true);
      else it.saved = false;
    }
    while (ok && ids.length) {
      ok = await addToCollection(ids[0], it.pk);
      if (ok) savesChanged(it, true, ids.shift());
    }
    saving.delete(it);
    undoing.delete(it.pk);
    if (!ok) {
      it.inCollections = it.inCollections.filter((id) => !ids.includes(id));
      if (it.saved) for (const id of ids) savesChanged(it, false, id); // (the other lists' too)
      closeSaveTo();
    }
    show(ok);
    if (!ok) {
      const text = save && it.saved ? "Saved again, but couldn't put it back in all its collections." : "Couldn't put the post back.";
      undoable({ ...u, unsaved: !it.saved, ids, text, links: false, retry: true });
    } else {
      if (offering()) offerUndo();
      if (!offering()) toast(u.back, u.label, u.href);
    }
    done(ok);
  }

  // `undo`: its button, for a note that has one. That stays longer, and for
  // as long as the pointer or the keys are on it or it's at work.
  function toast(text, label, href, undo) {
    for (const t of document.querySelectorAll('.sf-toast')) if (undo || !t.querySelector('.sf-undo')) t.remove(); // sending's too
    const node = el('div', { className: 'sf-toast', role: 'status' }, el('span', {}, text));
    if (undo) node.append(undo);
    if (label && href) {
      const a = el('a', { href }, label);
      a.addEventListener('click', (e) => {
        if (!plainClick(e)) return;
        e.preventDefault();
        node.remove();
        leave(href);
      });
      node.append(a);
    }
    onTop(node);
    const end = () => {
      if (!node.isConnected) return;
      if (undo && (undo.dataset.busy || node.matches(':hover, :has(:focus-visible)'))) setTimeout(end, 1000);
      else node.remove();
    };
    setTimeout(end, undo ? 10000 : 5000);
    return node;
  }

  // The collections close on a click elsewhere, a scroll, or another post.
  // Not as a post's photos move along (a grid tile flips through them under
  // the pointer on its way to the list), which leaves the button where it is,
  // nor as the rest move up where its own post went from the page: there may
  // be another collection to put it in. Nor as the page behind the player
  // moves, making room for a post saved again there.
  document.addEventListener('pointerdown', (e) => {
    if (saveTo && !saveTo.node.contains(e.target) && !saveTo.from.contains(e.target)) closeSaveTo();
  }, true);
  window.addEventListener('resize', closeSaveTo);
  window.addEventListener('scroll', (e) => {
    if (saveTo && !saveTo.stays && !(playerOpen() && e.target === document) && !saveTo.node.contains(e.target) && !(e.target.classList && e.target.classList.contains('sf-track'))) closeSaveTo();
  }, true);

  // Keys for the collections and the new collection's box: Escape closes
  // them, and typing a name stays in the box. Whether the key was theirs.
  function onSaveKey(e) {
    if (newCol) {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        closeNewCollection();
      } else if (e.key === 'Enter' && e.target === newCol.input && !e.isComposing) {
        e.preventDefault();
        newCol.submit();
      }
      return true;
    }
    if (!saveTo) return false;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSaveTo();
      return true;
    }
    if (saveTo.node.contains(e.target)) {
      saveTo.searchKey(e);
      e.stopImmediatePropagation();
      return true;
    }
    return false;
  }
  window.addEventListener('keydown', (e) => {
    if ((saveTo || newCol) && !playerOpen()) onSaveKey(e);
  }, true);

  return { toggleSave, hoverSave, closeSaveTo, leave, closeNewCollection, onSaveKey, asPressed };
};
