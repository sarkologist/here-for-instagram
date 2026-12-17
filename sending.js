// Sending a story or a post to people in your DMs, as Instagram's paper plane
// does: a sheet of the people and groups you message most, a search for anyone
// else, a message to go with it, and Send. The story viewer, the player and the list each put in a
// button from sendButton.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon, onTop, sendStory, sendPost, sendText, shareRecipients, searchRecipients } = Sinsta;

  const PLANE = ['M22 3L9.2 10.1', 'M11.7 20.3L22 3H2l7.2 7.1z'];
  const CLOSE = ['M6 6l12 12M18 6L6 18'];
  const CHECK = ['M6.5 12.5l3.5 3.5 7.5-8'];
  const SEARCH_MS = 300; // typing pauses this long before a search is sent

  // The open sheet: { node, input, list, to, msg, err, go, what, onToggle,
  // picked: key -> recipient, shared: keys the story or post went to but not
  // the message, query, job, timer, sending }.
  let sheet = null;
  let recent = null; // whom you message most, loaded once a page
  let recentJob = null;

  function loadRecent() {
    if (recent) return Promise.resolve(recent);
    if (!recentJob) {
      recentJob = shareRecipients().then((got) => {
        recentJob = null;
        if (got) recent = got;
        return got;
      });
    }
    return recentJob;
  }

  // A paper-plane button (class `cls`) opening the sheet for what `what()`
  // gives at the time: { story: pk, reel: reel id } or { post: pk }, or null
  // when there's nothing to send. `onToggle(open)` hears when the sheet opens
  // and closes (the story viewer stays paused while it's open).
  function sendButton(cls, what, onToggle) {
    const b = el('button', { type: 'button', className: cls, title: 'Send' }, icon(PLANE));
    b.addEventListener('click', (e) => {
      e.stopPropagation(); // not a tap on the story or the post
      const w = what();
      if (w) openSheet(w, onToggle);
    });
    return b;
  }

  const note = (text) => el('div', { className: 'sd-note' }, text);

  function openSheet(what, onToggle) {
    closeSheet();
    const input = el('input', { type: 'text', className: 'sd-search', placeholder: 'Search', maxLength: 100 });
    const to = el('div', { className: 'sd-to', hidden: true });
    const list = el('div', { className: 'sd-list' }, note('Loading…'));
    const msg = el('input', { type: 'text', className: 'sd-msg', placeholder: 'Write a message…', maxLength: 1000, hidden: true });
    const err = el('div', { className: 'sd-error', hidden: true });
    const go = el('button', { type: 'button', className: 'sd-go', disabled: true }, 'Send');
    const shut = el('button', { type: 'button', className: 'sd-close', title: 'Close (Esc)' }, icon(CLOSE));
    const box = el('div', { className: 'sd-box', role: 'dialog', ariaLabel: 'Send to' },
      el('div', { className: 'sd-head' }, el('span'), el('span', {}, 'Share'), shut), input, to, list, msg, err, go);
    const node = el('div', { className: 'sd-sheet' }, box);
    const s = { node, input, list, to, msg, err, go, what, onToggle, picked: new Map(), shared: new Set(), query: '', job: 0, timer: 0, sending: false };
    sheet = s;
    onTop(node);
    input.focus();
    if (onToggle) onToggle(true);
    shut.addEventListener('click', closeSheet);
    // A click beside the box closes it; not one that began inside it (a drag
    // selecting the search text, say).
    let downOn = null;
    node.addEventListener('pointerdown', (e) => {
      downOn = e.target;
    });
    node.addEventListener('click', (e) => {
      if (e.target === node && downOn === node) closeSheet();
    });
    go.addEventListener('click', () => send(s));
    input.addEventListener('input', () => {
      clearTimeout(s.timer);
      const query = input.value.trim();
      if (query !== s.query) s.timer = setTimeout(() => search(s, query), SEARCH_MS);
    });
    loadRecent().then((got) => {
      if (sheet === s && !s.query) show(s, got);
    });
  }

  function closeSheet() {
    if (!sheet) return;
    const s = sheet;
    sheet = null;
    clearTimeout(s.timer);
    s.node.remove();
    if (s.onToggle) s.onToggle(false);
  }

  // The list for what's typed, or, with nothing typed, whom you message most.
  // The list showing stays until the new one is in.
  async function search(s, query) {
    s.query = query;
    const job = ++s.job;
    const got = await (query ? searchRecipients(query) : loadRecent());
    if (sheet === s && job === s.job) show(s, got);
  }

  function show(s, got) {
    if (!got) {
      s.list.replaceChildren(note(s.query ? "Couldn't search." : "Couldn't load whom you message."));
    } else if (!got.length) {
      s.list.replaceChildren(note(s.query ? 'No account found.' : 'No one to send to yet.'));
    } else {
      s.list.replaceChildren(...got.map((r) => row(s, r)));
      s.list.scrollTop = 0;
    }
  }

  // A person or group, picked or not with a click. Picks are kept across
  // searches, so one send can go to people found by different searches.
  function row(s, r) {
    const key = `${r.thread ? 't' : 'u'}${r.id}`;
    const pics = el('span', { className: 'sd-pics' },
      ...r.pics.map((src) => (src ? el('img', { src, alt: '' }) : el('span', { className: 'sd-blank' }))));
    const b = el('button', { type: 'button', className: 'sd-row' }, pics,
      el('span', { className: 'sd-names' }, el('span', { className: 'sd-name' }, r.name), r.sub ? el('span', { className: 'sd-sub' }, r.sub) : ''),
      el('span', { className: 'sd-tick' }, icon(CHECK)));
    b.dataset.key = key;
    mark(b, s.picked.has(key));
    b.addEventListener('click', () => {
      if (s.sending) return;
      if (s.picked.has(key)) {
        s.picked.delete(key);
        s.shared.delete(key);
      } else s.picked.set(key, r);
      sync(s);
    });
    return b;
  }

  function mark(b, on) {
    b.toggleAttribute('data-on', on);
    b.setAttribute('aria-pressed', String(on));
  }

  function sync(s) {
    const n = s.picked.size;
    for (const b of s.list.querySelectorAll('.sd-row')) mark(b, s.picked.has(b.dataset.key));
    s.go.disabled = !n || s.sending;
    s.go.textContent = s.sending ? 'Sending…' : n > 1 ? 'Send separately' : 'Send';
    s.to.hidden = !n;
    s.msg.hidden = !n; // as Instagram's, once someone is picked
    s.msg.disabled = s.sending;
    s.to.textContent = n ? `To: ${[...s.picked.values()].map((r) => r.name).join(', ')}` : '';
  }

  // One message to each, as Instagram sends them, and what's typed as a
  // second one after it. Those it all went to are unpicked; if any failed,
  // the sheet stays open on them, to try again, which sends again only what
  // didn't go (not the story or post a second time, if only the message failed).
  async function send(s) {
    if (s.sending || !s.picked.size) return;
    s.sending = true;
    s.err.hidden = true;
    sync(s);
    const { what } = s;
    const text = s.msg.value.trim();
    const to = [...s.picked];
    const share = (r) => (what.story ? sendStory(what.story, what.reel, r) : sendPost(what.post, r));
    const sent = await Promise.all(to.map(async ([key, r]) => {
      if (!s.shared.has(key)) {
        if (!(await share(r))) return false;
        s.shared.add(key);
      }
      if (text && !(await sendText(r, text))) return false;
      s.shared.delete(key);
      return true;
    }));
    s.sending = false;
    to.forEach(([key], i) => sent[i] && s.picked.delete(key));
    const failed = to.filter((_, i) => !sent[i]).map(([key, r]) => (s.shared.has(key) ? `${r.name} (the message)` : r.name));
    if (!failed.length) {
      if (sheet === s) closeSheet();
      toast(to.length > 1 ? 'Sent separately.' : 'Sent.');
      return;
    }
    const line = `Couldn't send to ${failed.join(', ')}.`;
    if (sheet !== s) return toast(line);
    sync(s);
    s.err.textContent = `${line} Try again.`;
    s.err.hidden = false;
  }

  // A note at the bottom, in place of any other (saving's too, but for one
  // with an Undo: it goes above that).
  function toast(text) {
    for (const t of document.querySelectorAll('.sf-toast:not(:has(.sf-undo))')) t.remove();
    const node = el('div', { className: 'sf-toast', role: 'status' }, el('span', {}, text));
    onTop(node);
    setTimeout(() => node.remove(), 5000);
  }

  // Registered before the story viewer's and the player's key handlers (this
  // script loads first), so while the sheet is open the keys are its own:
  // Escape closes it, Enter in the search or message box sends, the rest type
  // there, and
  // Tab goes round the sheet's own controls, not out to the page behind it.
  window.addEventListener('keydown', (e) => {
    if (!sheet) return;
    e.stopImmediatePropagation();
    if (e.key === 'Tab') {
      const stops = [...sheet.node.querySelectorAll('input:not([hidden]):not(:disabled), button:not(:disabled)')];
      const i = stops.indexOf(document.activeElement);
      const next = stops[(i < 0 ? 0 : i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length];
      e.preventDefault();
      if (next) next.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSheet();
    } else if (e.key === 'Enter' && (e.target === sheet.input || e.target === sheet.msg) && !e.isComposing) {
      e.preventDefault();
      send(sheet);
    }
  }, true);
  window.addEventListener('popstate', closeSheet);

  return { toast, sendButton, sendOpen: () => !!sheet };
})());
