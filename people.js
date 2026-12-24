// Following and Favourites one person at a time (the byPerson setting, see
// settings.js): a column of the people with posts in the view, newest post
// first, each with how many of theirs you haven't seen, beside the posts of
// the one picked. The player still goes through them all, person after
// person. Someone with a story has it ringed round their picture, as
// everywhere on Instagram: the picture plays it, alone; the rest of the row
// picks them. People with a story and no post go last, under their own
// heading; their row plays the story. The foot says how the feed is getting
// on. feed.js makes this once, giving it what it uses (`surface`), and asks
// it what to draw (arrange).
Sinsta.people = (surface) => {
  'use strict';

  const { el, ago, openViewer, PHOTO } = Sinsta;
  const { root, content, header, status, viewBox, home, feed, cur } = surface;

  const VIEWS = new Set(['following', 'favorites']);
  const whoOf = {}; // view -> the person picked, by username
  let groups = []; // the view's people, newest post first: [{ username, pic, latest, items }]
  let switching = false; // the next redraw is another person's posts (see keep)
  let lastView = null; // arranged last

  const list = el('div', { className: 'sf-people-list' });
  const only = el('h3', { className: 'sf-people-head' }, 'Only stories');
  const foot = el('div', { className: 'sf-people-foot' });
  const node = el('nav', { className: 'sf-people' }, list, foot);
  node.setAttribute('aria-label', 'People');
  node.addEventListener('scroll', () => surface.fill(), { passive: true });
  const on = () => node.isConnected;

  // ---- What shows ---------------------------------------------------------

  // For render: the posts in the view's order (person after person), those
  // to draw (the picked one's), and what tells their drawing apart; null
  // when the view is all together.
  function arrange(visible) {
    const view = cur();
    const by = surface.on() && VIEWS.has(view) && !!(Sinsta.settings && Sinsta.settings.get('byPerson')) && !feed(view).unavailable;
    show(by);
    if (!by) return null;
    let swap = switching;
    switching = false;
    const of = new Map();
    for (const it of visible) {
      const { username, pic } = Sinsta.feedAuthor(view, it);
      let g = of.get(username);
      if (!g) of.set(username, (g = { username, pic, latest: it.takenAt || 0, items: [] }));
      g.items.push(it);
    }
    groups = [...of.values()];
    const g = groups.find((x) => x.username === whoOf[view]) || groups[0] || null;
    // Theirs gone (unfollowed, unfavourited, seen and hidden): the next
    // one's come in as if picked.
    if (g && whoOf[view] && g.username !== whoOf[view] && view === lastView) swap = true;
    lastView = view;
    whoOf[view] = g ? g.username : null;
    syncNow(); // (now: fill measures the column right after)
    return { shown: groups.flatMap((x) => x.items), draw: g ? g.items : [], head: `by:${whoOf[view]}|`, swap };
  }

  function show(by) {
    if (by && node.parentElement !== root) root.prepend(node);
    else if (!by && node.parentElement) node.remove();
    if (root.hasAttribute('data-sf-people') !== by) root.toggleAttribute('data-sf-people', by);
    if (by) return;
    drop();
    statusKey = '';
    lastView = null; // (what's drawn next isn't this view's)
  }

  // Their posts not counted as seen yet.
  function unseen(g) {
    const h = home();
    return g.items.filter((it) => !h || h.seenAt(it.code) === undefined).length;
  }

  // The stories row's accounts (content.js), which the column rings in its
  // place; the row changing says they have.
  const stories = () => (home() && home().stories ? home().stories() : []);
  let row = null;
  const rowWatch = new MutationObserver(() => sync());

  // The column as things stand: the people, their counts and stories, and
  // those with only a story. Seen posts and stories come by often: once a
  // frame.
  let queued = false;
  function sync() {
    if (queued || !on()) return;
    queued = true;
    requestAnimationFrame(syncNow);
  }
  function syncNow() {
    queued = false;
    if (!on()) return;
    const r = root.querySelector('.sinsta-stories');
    if (r !== row) {
      rowWatch.disconnect();
      if ((row = r)) rowWatch.observe(r, { childList: true, subtree: true, attributes: true });
    }
    const reels = stories();
    const named = new Set(groups.map((g) => g.username));
    draw(groups.map((g) => ({ username: g.username, pic: g.pic, latest: g.latest, fresh: unseen(g) })), whoOf[cur()],
      new Map(reels.map((x) => [x.username, x])), reels.filter((x) => !named.has(x.username)));
  }

  // Another person's posts. Moving on counts the grid's tiles wholly on
  // screen as seen: with a person's few posts there's often nothing to
  // scroll past. (Those showing: held ones, if the last switch isn't in.)
  function pick(username) {
    const view = cur();
    if (!on() || username === whoOf[view] || !groups.some((g) => g.username === username)) return;
    if (surface.isGrid()) {
      const box = viewBox();
      for (const a of (hold || content).querySelectorAll('.sf-tile')) {
        const r = a.getBoundingClientRect();
        if (r.height && r.top >= box.top - 1 && r.bottom <= box.bottom + 1) surface.markTile(a);
      }
    }
    whoOf[view] = username;
    switching = true;
    surface.render();
    if (!surface.toTop()) root.scrollTop = 0;
    const r = rows.get(username);
    if (r) r.row.scrollIntoView({ block: 'nearest' });
    surface.syncStatus();
    surface.fill();
  }

  function play(username) {
    const reel = stories().find((r) => r.username === username);
    if (reel) openViewer([reel], 0, { onClose: sync });
  }

  // ---- The column ---------------------------------------------------------

  // Rows are kept by name and moved, never drawn again: their pictures stay.
  const rows = new Map(); // key -> { row, face, img, when, n, story, storyOnly }
  function rowFor(key, username, pic) {
    let r = rows.get(key);
    if (r) return r;
    const img = el('img', { src: pic || '', alt: '', loading: 'lazy' });
    const face = el('button', { type: 'button', className: 'sf-person-face' }, el('span', { className: 'sinsta-ring' }, img));
    const name = el('span', { className: 'sf-person-name' }, username);
    const when = el('span', { className: 'sf-person-when' });
    const n = el('span', { className: 'sf-person-n' });
    const row = el('div', { className: 'sf-person' }, face, el('button', { type: 'button', className: 'sf-person-pick' }, name, when), n);
    row.dataset.user = username;
    r = { row, face, img, when, n, story: null, storyOnly: false };
    face.addEventListener('click', (e) => {
      e.stopPropagation();
      if (r.story) play(username);
      else pick(username);
    });
    row.addEventListener('click', () => (r.storyOnly ? play(username) : pick(username)));
    rows.set(key, r);
    return r;
  }

  const set = (n, text) => n.textContent !== text && (n.textContent = text);

  // people: [{ username, pic, latest (unix s), fresh (not seen yet) }], in
  // order; who: the one picked; reels: username -> their story;
  // storyOnly: [{ username, pic }].
  function draw(people, who, reels, storyOnly) {
    const want = [];
    const put = (p, key, storyOnlyRow) => {
      const r = rowFor(key, p.username, p.pic);
      const story = reels.get(p.username) || null;
      Object.assign(r, { story, storyOnly: storyOnlyRow });
      r.face.classList.toggle('sf-ringed', !!story);
      r.face.classList.toggle('sinsta-seen', !!story && !story.unseen);
      r.face.title = story ? `Play ${p.username}'s story` : '';
      r.face.setAttribute('aria-label', story ? `Play ${p.username}'s story` : p.username);
      if (p.pic && !r.img.getAttribute('src')) r.img.src = p.pic;
      set(r.when, storyOnlyRow ? '' : ago(p.latest));
      const n = storyOnlyRow ? 0 : p.fresh;
      set(r.n, n ? String(n) : '');
      r.n.hidden = !n;
      r.row.classList.toggle('sf-done', storyOnlyRow ? !story || !story.unseen : !n);
      if (r.row.hasAttribute('aria-current') !== (!storyOnlyRow && p.username === who)) r.row.toggleAttribute('aria-current');
      r.row.title = storyOnlyRow ? `Play ${p.username}'s story` : p.username;
      want.push(r.row);
    };
    for (const p of people) put(p, p.username, false);
    if (storyOnly.length) want.push(only);
    for (const p of storyOnly) put(p, `story:${p.username}`, true);
    // Only what changed moves.
    const kids = [...list.children];
    if (kids.length !== want.length || kids.some((k, i) => k !== want[i])) list.replaceChildren(...want);
    for (const [key, r] of rows) if (r.row.parentElement !== list) rows.delete(key);
  }

  // ---- No flash ------------------------------------------------------------

  // The posts showing stay, over the next person's, until those on screen
  // are in (or failed): never an empty tile between the two. They're moved,
  // not copied, so their pictures don't have to load again, into a box of
  // the same kind (styled as the posts are) where they were on screen, all
  // but the tab bar's place, as the next person's go in at the top. A second
  // switch before then keeps what showed first.
  let hold = null;
  let holdFor = 0;
  const HOLD_MS = 6000; // at most
  function keep() {
    holdFor++;
    if (hold || !content.children.length) return;
    const box = root.getBoundingClientRect();
    const r = content.getBoundingClientRect();
    const clip = Math.max(0, box.top + header.offsetHeight - r.top);
    hold = el('div', { className: `${content.className} sf-hold` });
    Object.assign(hold.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${Math.max(0, box.bottom - r.top)}px`, clipPath: `inset(${clip}px 0 0 0)` });
    hold.append(...content.childNodes);
    // Touched, it goes: what's under it is what's there.
    hold.addEventListener('pointerdown', drop);
    root.append(hold);
  }
  async function release() {
    const mine = holdFor;
    if (!hold) return;
    await new Promise((done) => requestAnimationFrame(done));
    const box = viewBox();
    const showing = [...content.querySelectorAll(`.sf-cell > ${PHOTO}`)].filter((img) => {
      const r = img.getBoundingClientRect();
      return r.width && r.bottom > box.top && r.top < box.bottom;
    });
    // (A lazy one not asked for yet can't be decoded: they're on screen.)
    for (const img of showing) img.loading = 'eager';
    await Promise.race([Promise.all(showing.map((img) => img.decode().catch(() => {}))), new Promise((done) => setTimeout(done, HOLD_MS))]);
    if (mine === holdFor) drop();
  }
  function drop() {
    if (!hold) return;
    hold.remove();
    hold = null;
    // IntersectionObserver sees through the previous person's tiles.
    // Start the new grid's second on screen only now.
    if (surface.isGrid()) surface.restartGridWatch();
  }

  // ---- Status --------------------------------------------------------------

  // Under their posts: on to the next person, or all of theirs on their
  // profile. At the foot of the column: how the feed is getting on.
  let statusKey = '';
  function syncStatus(f, run, hidden, waiting) {
    if (!on()) return false;
    const who = whoOf[cur()];
    const i = groups.findIndex((g) => g.username === who);
    const next = groups[i + 1] || null;
    const key = [cur(), who, next && next.username, next && unseen(next), groups.length, f.loading, f.failed, f.ended, run, f.runLimit, hidden, waiting].join('|');
    if (key === statusKey) return true;
    statusKey = key;
    status.replaceChildren();
    const buttons = el('div', { className: 'sf-actions-row' });
    if (next) {
      const n = unseen(next);
      const b = el('button', { type: 'button', className: 'sr-retry sf-next' }, el('img', { src: next.pic || '', alt: '' }),
        `Next: ${next.username}`, ...(n ? [el('span', { className: 'sf-next-n' }, `${n} new`)] : []));
      b.addEventListener('click', () => pick(next.username));
      buttons.append(b);
    }
    if (who) {
      const all = el('button', { type: 'button', className: 'sr-retry' }, 'All their posts');
      all.addEventListener('click', () => surface.go(`/${who}/`));
      buttons.append(all);
    }
    if (!groups.length && !f.loading) status.append(el('p', { className: 'sf-strong' }, hidden ? "You're caught up." : 'No posts here yet.'));
    if (buttons.children.length) status.append(buttons);
    foot.replaceChildren();
    if (f.loading) {
      if (run) foot.append(el('p', {}, `Looking for posts you haven't seen… (skipped ${run})`));
      foot.append(el('span', { className: 'sr-spinner' }));
    } else if (f.failed) {
      const retry = el('button', { type: 'button', className: 'sr-retry' }, 'Try again');
      retry.addEventListener('click', () => surface.more());
      foot.append(el('p', {}, "Couldn't load more posts."), retry);
    } else if (run >= f.runLimit) {
      foot.append(el('p', {}, `The last ${run} posts were ones you've seen.`), surface.caughtUpButtons(f));
    } else if (f.ended) {
      foot.append(el('p', {}, "That's as far back as this feed goes."));
    } else if (waiting) {
      const more = el('button', { type: 'button', className: 'sr-retry' }, 'More people');
      more.addEventListener('click', () => surface.more());
      foot.append(more);
    }
    return true;
  }

  // One person at a time, or not (the settings, in this tab or another):
  // the view draws again from its top.
  let byWas = null;
  if (Sinsta.settings) Sinsta.settings.onChange((v) => {
    const was = byWas;
    byWas = !!v.byPerson;
    if (was === null || was === byWas) return; // (the first call: as it is)
    for (const v of VIEWS) feed(v).scroll = 0;
    if (surface.on() && VIEWS.has(cur())) root.scrollTop = 0;
    surface.redraw();
  });

  return {
    arrange,
    keep,
    holding: () => !!hold,
    release,
    drop,
    sync,
    status: syncStatus,
    on,
    // How far the column goes below what shows, and its height: it's the
    // column that wants filling (feed.js's fill, which doesn't fill it past
    // AUTO_PAGES: more come as it's scrolled); null when it isn't up.
    // Those with only a story don't count: they can't bring more posts.
    below() {
      if (!on()) return null;
      const end = only.isConnected ? only.previousElementSibling : list.lastElementChild;
      return (end ? end.getBoundingClientRect().bottom : list.getBoundingClientRect().top) - node.getBoundingClientRect().bottom;
    },
    height: () => (on() ? node.clientHeight : null),
    // ← / → the one before or after (not over a carousel).
    key(e) {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !on() || (e.target.closest && e.target.closest('.sf-track'))) return false;
      const i = groups.findIndex((g) => g.username === whoOf[cur()]);
      const g = groups[i + (e.key === 'ArrowRight' ? 1 : -1)];
      if (g) pick(g.username);
      return true;
    },
    // Closing the player on another person's post: theirs show.
    land(it) {
      if (!it || !on()) return;
      const author = Sinsta.feedAuthor(cur(), it);
      if (!author || author.username === whoOf[cur()]) return;
      whoOf[cur()] = author.username;
      switching = true;
    },
  };
};
