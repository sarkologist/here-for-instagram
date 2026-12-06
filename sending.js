// Sending a story or a post to people in your DMs, as Instagram's paper plane
// does: a sheet of the people and groups you message most, a search for anyone
// else, a message to go with it, and Send. The story viewer, the player and the list each put in a
// button from sendButton. A post can also go on your own story, as the app's
// "Add to story" puts it: a picture of the post that opens it when tapped.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon, onTop, sendStory, sendPost, sendText, addToStory, shareRecipients, searchRecipients } = Sinsta;

  const PLANE = ['M22 3L9.2 10.1', 'M11.7 20.3L22 3H2l7.2 7.1z'];
  const CLOSE = ['M6 6l12 12M18 6L6 18'];
  const CHECK = ['M6.5 12.5l3.5 3.5 7.5-8'];
  const ADD = ['M12 8v8M8 12h8', 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z'];
  const BACK = ['M15 5l-7 7 7 7'];
  const SEARCH_MS = 300; // typing pauses this long before a search is sent

  // The open sheet: { node, input, list, to, msg, err, go, what, onToggle,
  // picked: key -> recipient, shared: keys the story or post went to but not
  // the message, query, job, timer, sending, story: the "Add to story" step
  // while it shows (see storyStep) }.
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
  // gives at the time: { story: pk, reel: reel id } or { item: the post },
  // or null when there's nothing to send. `onToggle(open)` hears when the sheet opens
  // and closes (the story viewer stays paused while it's open).
  function sendButton(cls, what, onToggle) {
    const b = el('button', { type: 'button', className: cls, title: 'Send' }, icon(PLANE));
    b.addEventListener('click', (e) => {
      e.stopPropagation(); // not a tap on the story or the post
      const w = what();
      if (w) openSheet(w.item ? { ...w, post: w.item.pk } : w, onToggle);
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
    const back = el('button', { type: 'button', className: 'sd-close', title: 'Back', hidden: true }, icon(BACK));
    const toStory = what.item ? el('button', { type: 'button', className: 'sd-row sd-story' },
      el('span', { className: 'sd-pics' }, icon(ADD)), el('span', { className: 'sd-names' }, el('span', { className: 'sd-name' }, 'Add to story'))) : '';
    const preview = el('div', { className: 'sd-preview', hidden: true });
    const box = el('div', { className: 'sd-box', role: 'dialog', ariaLabel: 'Send to' },
      el('div', { className: 'sd-head' }, el('span', {}, back), el('span', {}, 'Share'), shut), toStory, input, to, list, preview, msg, err, go);
    const node = el('div', { className: 'sd-sheet' }, box);
    const s = { node, input, list, to, msg, err, go, back, toStory, preview, what, onToggle, picked: new Map(), shared: new Set(), query: '', job: 0, timer: 0, sending: false, story: null };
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
    go.addEventListener('click', () => (s.story ? share(s) : send(s)));
    if (toStory) toStory.addEventListener('click', () => storyStep(s));
    back.addEventListener('click', () => sendStep(s));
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
    if (s.story && s.story.url) URL.revokeObjectURL(s.story.url);
    if (s.onToggle) s.onToggle(false);
  }

  // ---- Add to story ---------------------------------------------------------

  // The sheet's second step: the picture that would go on your story, and a
  // button to put it there. Back goes to whom to send to.
  async function storyStep(s) {
    if (s.sending || s.story) return;
    const story = { card: null, url: '', posting: false };
    s.story = story;
    for (const n of [s.toStory, s.input, s.to, s.list, s.msg, s.err]) n.hidden = true;
    s.back.hidden = false;
    s.preview.hidden = false;
    s.preview.replaceChildren(note('Drawing…'));
    s.go.textContent = 'Share to story';
    s.go.disabled = true;
    const card = await storyCard(s.what.item);
    if (sheet !== s || s.story !== story) return;
    if (!card) {
      s.preview.replaceChildren(note("Couldn't load the post's picture."));
      return;
    }
    story.card = card;
    story.url = URL.createObjectURL(card.jpeg);
    s.preview.replaceChildren(el('img', { src: story.url, alt: 'Your story' }), el('span', { className: 'sd-busy' }, 'Sharing…'));
    s.go.disabled = false;
    s.go.focus();
  }

  function sendStep(s) {
    if (!s.story || s.story.posting) return;
    if (s.story.url) URL.revokeObjectURL(s.story.url);
    s.story = null;
    for (const n of [s.toStory, s.input, s.list]) n.hidden = false;
    s.back.hidden = true;
    s.preview.hidden = true;
    s.preview.replaceChildren();
    s.err.hidden = true;
    sync(s);
    s.input.focus();
  }

  // Puts the picture on your story. Tried once a click: if it fails, the
  // sheet says so and stays on the picture, to try again.
  async function share(s) {
    const story = s.story;
    if (!story || !story.card || story.posting) return;
    story.posting = true;
    s.go.disabled = true;
    s.back.disabled = true;
    s.go.textContent = 'Sharing…';
    s.err.hidden = true;
    const { jpeg, w, h, box } = story.card;
    s.preview.toggleAttribute('data-busy', true);
    const done = await addToStory(jpeg, w, h, s.what.item, box);
    s.preview.toggleAttribute('data-busy', false);
    story.posting = false;
    if (done) {
      if (sheet === s) closeSheet();
      if (Sinsta.home && Sinsta.home.storyAdded) Sinsta.home.storyAdded();
      toast(done.linked ? 'Added to your story.' : 'Added to your story, without a link to the post.', { label: 'View', act: viewMine, ms: 10000 });
      return;
    }
    if (sheet !== s) return toast("Couldn't add to your story.");
    s.go.disabled = false;
    s.back.disabled = false;
    s.go.textContent = 'Share to story';
    s.err.textContent = "Couldn't add to your story. Try again.";
    s.err.hidden = false;
  }

  // Your own stories, in the viewer, from the newest.
  async function viewMine() {
    const me = Sinsta.me();
    const reels = me && (await Sinsta.fetchReels([me]));
    if (reels && reels[0]) Sinsta.openViewer(reels, 0);
  }

  // A picture loaded as data, to draw on a canvas without tainting it (an
  // <img> of Instagram's pictures would), or null.
  async function bitmap(url) {
    if (!url) return null;
    const f = typeof content === 'object' && content && content.fetch ? content.fetch.bind(content) : window.fetch.bind(window);
    try {
      const res = await f(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return null;
      return await createImageBitmap(await res.blob());
    } catch (_) {
      return null;
    }
  }

  // The story picture for `it`, as the app draws a shared post: the post's
  // first picture under its author's name on a card, on a gradient of the
  // picture's own colours. Resolves to { jpeg, w, h, box } (`box`: where
  // the card is, as addToStory takes it), or null if the picture can't be
  // loaded.
  const W = 1080;
  const H = 1920;
  async function storyCard(it) {
    const slide = it.slides[0];
    const [pic, face] = await Promise.all([bitmap(slide.thumbs[0] && slide.thumbs[0].url), bitmap(it.pic)]);
    if (!pic) return null;
    const c = el('canvas', { width: W, height: H });
    const g = c.getContext('2d');
    const cardW = 840;
    const head = 112;
    const picH = Math.round(Math.min(1300, Math.max(420, (cardW * (slide.h || pic.height)) / (slide.w || pic.width))));
    const cardH = head + picH;
    const x0 = (W - cardW) / 2;
    const y0 = Math.round((H - cardH) / 2);
    const R = 28;
    // The gradient: the picture's top and bottom, each averaged to a colour.
    const tiny = el('canvas', { width: 1, height: 2 });
    const t = tiny.getContext('2d');
    t.drawImage(pic, 0, 0, 1, 2);
    let px;
    try {
      px = t.getImageData(0, 0, 1, 2).data;
    } catch (_) {
      return null;
    }
    const shade = (i) => `rgb(${px[i] * 0.8}, ${px[i + 1] * 0.8}, ${px[i + 2] * 0.8})`;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, shade(0));
    bg.addColorStop(1, shade(4));
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // The card, its shadow, the author's picture and name.
    g.save();
    g.shadowColor = 'rgba(0, 0, 0, 0.3)';
    g.shadowBlur = 48;
    g.shadowOffsetY = 12;
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(x0, y0, cardW, cardH, R);
    g.fill();
    g.restore();
    const fx = x0 + 32;
    const fy = y0 + (head - 60) / 2;
    g.save();
    g.beginPath();
    g.arc(fx + 30, fy + 30, 30, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#dbdbdb';
    g.fillRect(fx, fy, 60, 60);
    if (face) g.drawImage(face, fx, fy, 60, 60);
    g.restore();
    g.fillStyle = '#262626';
    g.font = '600 34px system-ui, -apple-system, "Segoe UI", sans-serif';
    g.textBaseline = 'middle';
    g.fillText(it.username, fx + 80, y0 + head / 2, cardW - 144);
    // The picture, cropped to fill as object-fit: cover does.
    g.save();
    g.beginPath();
    g.roundRect(x0, y0 + head, cardW, picH, [0, 0, R, R]);
    g.clip();
    const k = Math.max(cardW / pic.width, picH / pic.height);
    g.drawImage(pic, x0 + (cardW - pic.width * k) / 2, y0 + head + (picH - pic.height * k) / 2, pic.width * k, pic.height * k);
    g.restore();
    let jpeg = null;
    try {
      jpeg = await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.9));
    } catch (_) {}
    if (!jpeg) return null;
    return { jpeg, w: W, h: H, box: { x: 0.5, y: (y0 + cardH / 2) / H, width: cardW / W, height: cardH / H } };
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

  // A note at the bottom, in place of any other (saving's too), for 5 s or
  // `ms`; with `label`, a button that does `act`.
  function toast(text, { label, act, ms = 5000 } = {}) {
    for (const t of document.querySelectorAll('.sf-toast')) t.remove();
    const node = el('div', { className: 'sf-toast', role: 'status' }, el('span', {}, text));
    if (label) {
      const b = el('button', { type: 'button', className: 'sf-toast-act' }, label);
      b.addEventListener('click', () => {
        node.remove();
        act();
      });
      node.append(b);
    }
    onTop(node);
    setTimeout(() => node.remove(), ms);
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
      const stops = [...sheet.node.querySelectorAll('input:not([hidden]):not(:disabled), button:not([hidden]):not(:disabled)')];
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

  return { sendButton, sendOpen: () => !!sheet };
})());
