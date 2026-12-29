// The post player: a view's posts one at a time, in order, with the caption
// and comments beside them; each post gets its own history entry. feed.js
// makes this once, giving it the parts of the surface it uses (`surface`); the
// surface's state (the view on screen, its posts, the preferences) is read
// through `surface` as it is when used.
const SinstaPlayer = (surface) => {
  'use strict';

  const {
    go, nav, title: setTitle, el, shadowVideo, hostOf, icon, seekbar, shiftSpeed, speedControl, setRate, cover, uncover, onTop, complete, songFor, ago,
    likeComment, comments, replies, addComment, sendButton, tagged, tagButton, toggleTags,
  } = Sinsta;
  const {
    home, feed, button, content, root, isPost, schedule, save, render, loadMore, toInstagram, syncSeen, visible,
    link, compact, others, richText, slideOf, trackOf, cellAt, fillCells, syncDots, watchTracks, listVideos, stopListVideo, nodeOf,
    previews, stopPreview, unload, toggleLike, syncEverywhere, plainClick,
    toggleSave, hoverSave, closeSaveTo, closeNewCollection, onSaveKey,
    HEART, CLOSE, COMMENT, LINK, BOOKMARK,
  } = surface;

  const WHEEL_STEP = 40; // px of scrolling that moves the player one post
  const WHEEL_IDLE = 200; // ms without scroll events that ends a gesture
  const UP = ['M6 15l6-6 6 6'];
  const DOWN = ['M6 9l6 6 6-6'];
  const SOUND_OFF = ['M4 9v6h4l5 4V5L8 9z', 'M16.5 9.5l5 5M21.5 9.5l-5 5'];
  const SOUND_ON = ['M4 9v6h4l5 4V5L8 9z', 'M16.5 8.5a5 5 0 0 1 0 7'];

  // One wheel gesture, a trackpad's momentum tail included, acts once: `act`
  // gets the direction once it has gone far enough. A gesture keeps the `key`
  // it started with (an axis), which it returns; events for another key are
  // ignored.
  function wheelGesture() {
    let sum = 0;
    let last = 0;
    let acted = false;
    let key = null;
    return (delta, k, act) => {
      const now = Date.now();
      if (now - last > WHEEL_IDLE) {
        sum = 0;
        acted = false;
        key = k;
      }
      last = now;
      if (acted || k !== key || !act) return key;
      sum += delta;
      if (Math.abs(sum) < WHEEL_STEP) return key;
      acted = true;
      act(Math.sign(sum));
      return key;
    };
  }

  const wheelScale = (e) => (e.deltaMode === 1 ? 16 : 1); // lines to px

  // The player's: the author, and the caption's first line, cut short.
  function postTitle(it) {
    const chars = [...((it.caption || '').split('\n').find((l) => l.trim()) || '').trim()]; // (whole emoji)
    const text = chars.length > 60 ? `${chars.slice(0, 59).join('').trimEnd()}…` : chars.join('');
    return text ? `${it.username}: ${text}` : `${it.username}'s ${it.kind}`;
  }

  let playerOpen = false;
  let replaceEntry = false; // the player's first entry takes over Instagram's (openLinkedPost)
  let backOnClose = false; // closing goes Back, to the page the post was linked from
  let pendingPlayer = null; // an entry of the player's to show (restorePlayer)
  let pendingSince = 0;
  const PENDING_MS = 3000; // an Escape this soon is for the post on its way; later, its view may never come
  let pi = 0; // index into list()
  let si = 0; // slide of the post on screen
  let video = null;
  let strack = null; // the post's photos, side by side (see trackOf)
  let slideTarget = null; // the photo a click, key or scrub is scrolling to
  let preload = null; // { index, video } for the next post
  const AHEAD = 3; // posts whose photos load ahead
  let ahead = []; // their images
  let song = null; // { it, audio, held } the open post's song (see loadSong)
  const playerWheel = wheelGesture();
  let playing = []; // what the player goes through: the view's posts as they were when it opened

  const list = () => playing;

  const stage = el('div', { className: 'sr-stage' });
  const seek = seekbar();
  const stageAvatar = el('img', { className: 'sr-avatar', alt: '' });
  const userLink = el('a', { className: 'sr-user' });
  const songLabel = el('span', { className: 'sr-song', hidden: true });
  const muteBtn = button('sr-btn', 'Sound (M)', SOUND_ON);
  const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.05, title: 'Volume' });
  const volumeBox = el('div', { className: 'sr-volume' }, muteBtn, slider);
  const speedBox = speedControl('sr-btn', setSpeed, surface.prefs);
  const userMore = el('span');
  const head = el('div', { className: 'sr-head' }, stageAvatar, el('span', { className: 'sr-names' }, userLink, userMore), songLabel, el('span', { className: 'sr-gap' }), speedBox.box, volumeBox);
  const caption = el('div', { className: 'sr-caption' });
  const foot = el('div', { className: 'sr-foot' }, caption, seek.row);
  const dots = el('div', { className: 'sr-dots' });
  stage.append(head, foot, dots);

  // Like, comments, Send and a link to the post, beside it as in the app.
  function action(title, paths) {
    const b = button('sr-act', title, paths);
    b.append(el('span'));
    return b;
  }
  const likeBtn = action('Like (L)', HEART);
  const commentBtn = action('Comments (C)', COMMENT);
  const sendBtn = sendButton('sr-act', () => list()[pi] && { post: list()[pi].pk });
  const saveBtn = action('Save (S)', BOOKMARK);
  const linkBtn = el('a', { className: 'sr-act', title: 'Open post' }, icon(LINK));
  const tagsBtn = tagButton(null, 'sr-act'); // shown for a post with tags (see tags.js)
  const actions = el('div', { className: 'sr-actions' }, likeBtn, commentBtn, sendBtn, saveBtn, linkBtn, tagsBtn);

  // Beside the post: its author, its caption in full, then the comments.
  let cList = el('div', { className: 'sr-clist' }); // the post's own (see loadComments)
  const cClose = button('sr-btn', 'Hide (C)', CLOSE);
  const cPic = el('img', { className: 'sr-avatar', alt: '' });
  const cUser = el('a', { className: 'sr-cuser' });
  const cTime = el('span', { className: 'sr-ctime' });
  const cMore = el('span');
  const cTitle = el('div', { className: 'sr-ctitle' }, cPic, el('span', { className: 'sr-names' }, cUser, cMore), cTime);
  const replyText = el('span');
  const replyCancel = button('sr-btn', 'Cancel reply', CLOSE);
  const replyBar = el('div', { className: 'sr-replying', hidden: true }, replyText, replyCancel);
  const cInput = el('textarea', { className: 'sr-cinput', rows: 1, placeholder: 'Add a comment…', maxLength: 2200 });
  const cPost = el('button', { type: 'button', className: 'sr-cpost', disabled: true }, 'Post');
  const cError = el('div', { className: 'sr-cerror', hidden: true });
  const cForm = el('div', { className: 'sr-cform' }, cInput, cPost);
  const cOff = el('div', { className: 'sr-coff', hidden: true }, 'Comments are turned off.');
  const panel = el('div', { className: 'sr-comments', hidden: true },
    el('div', { className: 'sr-chead' }, cTitle, cClose), cList, replyBar, cError, cForm, cOff);
  const prevBtn = button('sr-arrow', 'Previous (↑)', UP);
  const nextBtn = button('sr-arrow', 'Next (↓)', DOWN);
  const arrows = el('div', { className: 'sr-arrows' }, prevBtn, nextBtn);
  const closeBtn = button('sr-close', 'Close (Esc)', CLOSE);
  const player = el('div', { id: 'sinsta-reel-player' }, stage, actions, panel, arrows, closeBtn);

  closeBtn.addEventListener('click', () => closePlayer(true));
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  });
  slider.addEventListener('input', () => setVolume(Number(slider.value)));
  slider.addEventListener('click', (e) => e.stopPropagation());
  for (const box of [userLink, cUser, linkBtn, userMore, cMore]) {
    box.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a) return;
      e.stopPropagation();
      if (!plainClick(e)) return;
      e.preventDefault();
      const href = a.getAttribute('href');
      if (a === linkBtn) toInstagram(href);
      closePlayer();
      go(href);
    });
  }
  // In a carousel, as in the story viewer, a click on the left third goes
  // back a photo and elsewhere on to the next. Otherwise a click pauses a
  // video.
  stage.addEventListener('click', (e) => {
    // A tag's name (on its spot or in the list) goes to the profile, as the
    // author's does.
    const tag = e.target.closest('.st-tag, .st-name');
    if (tag && plainClick(e)) {
      e.preventDefault();
      closePlayer();
      go(tag.getAttribute('href'));
    }
    if (e.target.closest('a, button, input, .sr-caption, .sinsta-seekrow')) return;
    const it = list()[pi];
    if (it && it.slides.length > 1) {
      const box = stage.getBoundingClientRect();
      slide(e.clientX - box.left < box.width * 0.3 ? -1 : 1);
    } else {
      togglePause();
    }
  });

  // Keep the current slide until the pointed-at photo is ready. Releasing
  // the key leaves the player on the last slide it actually showed.
  const mac = navigator.platform.startsWith('Mac');
  let pendingScrub = null;
  const cancelScrub = () => { pendingScrub = null; };
  stage.addEventListener('pointerleave', cancelScrub);
  stage.addEventListener('pointerdown', cancelScrub);
  stage.addEventListener('wheel', cancelScrub, { passive: true });
  window.addEventListener('blur', cancelScrub);
  window.addEventListener('keyup', (e) => {
    if (e.key === (mac ? 'Meta' : 'Control')) cancelScrub();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!(mac ? e.metaKey : e.ctrlKey) || e.buttons || e.pointerType === 'touch' || !strack.contains(e.target)) return cancelScrub();
    const it = list()[pi];
    if (!it || it.slides.length < 2) return;
    const box = strack.getBoundingClientRect();
    const i = Math.max(0, Math.min(it.slides.length - 1, Math.floor((e.clientX - box.left) / box.width * it.slides.length)));
    if (pendingScrub === i) return;
    cancelScrub();
    if (i === cellAt(strack) && slideTarget == null) return;
    pendingScrub = i;
    const track = strack;
    fillCells(track, it, i, bigPhoto, 0, false);
    const photo = track.children[i].querySelector('.sr-photo');
    Sinsta.tracks.decoded(photo).then(() => {
      if (track !== strack || pendingScrub !== i) return;
      cancelScrub();
      if (!photo.naturalWidth && !it.slides[i].video) return;
      const left = i * track.clientWidth;
      slideTarget = si === i && track.scrollLeft === left ? null : i;
      track.scrollLeft = left;
    });
  });

  watchTracks(stage, (t, i) => {
    if (t !== strack) return;
    const it = list()[pi];
    syncDots(dots, i, 'sr-on');
    if (it) fillCells(t, it, i, bigPhoto, it.slides.length);
  }, (t, i) => {
    if (t !== strack) return;
    slideTarget = null;
    if (i === si) return;
    si = i;
    // A carousel can still come to rest after the player closed (its timer,
    // or a late scrollend), when there is no post to show.
    if (list()[pi]) showMedia(null);
  });
  player.addEventListener('click', (e) => {
    if (e.target === player) closePlayer(true);
  });
  player.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) return; // a pinch (or Ctrl + wheel) zooms the page
    if (Sinsta.zoomed()) return; // zoomed in, it pans the page
    if (panel.contains(e.target)) return; // scrolls the comments
    // Over a photo's tagged names too long for it, scrolls them, until they
    // end; the rest of that gesture (a trackpad's momentum) doesn't go on to
    // the next post.
    const names = e.target.closest('.st-list');
    if (names && Math.abs(e.deltaY) > Math.abs(e.deltaX)
      && (e.deltaY < 0 ? names.scrollTop > 0 : names.scrollTop < names.scrollHeight - names.clientHeight - 1)) {
      playerWheel(0, 'names', null);
      return;
    }
    // Over the volume control, scrolling sets the volume instead.
    if (volumeBox.contains(e.target)) {
      e.preventDefault();
      const v = surface.prefs.muted ? 0 : surface.prefs.volume;
      setVolume(Math.round((v - Math.sign(e.deltaY) * 0.05) * 20) / 20);
      return;
    }
    // Up and down moves between posts; sideways, a carousel scrolls itself.
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    const key = playerWheel(e.deltaY * wheelScale(e), sideways ? 'x' : 'y', sideways ? null : step);
    const it = list()[pi];
    if (key !== 'x' || !it || it.slides.length < 2) e.preventDefault();
  }, { passive: false });

  // ---- Like and comments ----------------------------------------------------

  likeBtn.addEventListener('click', () => {
    const it = list()[pi];
    toggleLike(it, () => syncEverywhere(it));
  });
  commentBtn.addEventListener('click', toggleComments);
  saveBtn.addEventListener('click', () => toggleSave(list()[pi], saveBtn));
  hoverSave(saveBtn, () => list()[pi]);
  cClose.addEventListener('click', toggleComments);
  const flipTags = () => tagsBtn.toggleAttribute('data-on', toggleTags(strack, list()[pi], 'contain'));
  tagsBtn.addEventListener('click', flipTags);
  function syncActions() {
    const it = list()[pi];
    if (!it) return;
    likeBtn.toggleAttribute('data-on', it.liked);
    likeBtn.title = it.liked ? 'Unlike (L)' : 'Like (L)';
    likeBtn.lastChild.textContent = it.likes != null ? compact(it.likes) : '';
    commentBtn.lastChild.textContent = it.comments ? compact(it.comments) : '';
    saveBtn.toggleAttribute('data-on', it.saved);
    saveBtn.title = it.saved ? 'Remove from saved (S)' : 'Save (S)';
    commentBtn.toggleAttribute('data-on', !panel.hidden);
    tagsBtn.hidden = !tagged(it);
    tagsBtn.toggleAttribute('data-on', !!strack && strack.hasAttribute('data-tags'));
  }

  function toggleComments() {
    panel.hidden = !panel.hidden;
    surface.prefs.comments = !panel.hidden;
    save();
    player.classList.toggle('sr-with-comments', !panel.hidden);
    syncFoot();
    sizeStage();
    syncActions();
    if (!panel.hidden) loadComments();
  }

  // Comments of the post on screen: { pk, token, list, top, caption, next,
  // loading, failed, none, done }, `list` being what shows them, scrolled to `top`.
  let thread = null;
  // Those of the posts visited since the player opened, by pk, the latest
  // last: coming back to one shows it as it was left, with nothing asked for
  // again. Closing drops them, so opening a post afresh has its new comments.
  const threads = new Map();
  const KEPT = 30; // posts, at most
  let replyTo = null; // { pk, username, box } of the comment being replied to

  function captionBlock(it) {
    if (!it.caption) return null;
    return el('div', { className: 'sr-cap' }, ...richText(it.caption));
  }

  function newThread(pk) {
    const t = { pk, token: null, list: el('div', { className: 'sr-clist' }), top: 0, caption: null, next: null, loading: false, failed: false, none: false, done: false };
    t.list.addEventListener('scroll', () => {
      if (t !== thread) return;
      t.top = t.list.scrollTop;
      fillComments();
    }, { passive: true });
    return t;
  }

  function loadComments() {
    const it = list()[pi];
    if (!it || (thread && thread.pk === it.pk)) return;
    const t = threads.get(it.pk) || newThread(it.pk);
    threads.delete(it.pk);
    threads.set(it.pk, t);
    if (threads.size > KEPT) threads.delete(threads.keys().next().value);
    thread = t;
    setReply(null);
    cError.hidden = true;
    // (These, and whether it has comments, may have come since, with the
    // rest of a partial post.)
    t.token = it.token;
    if (t.caption !== it.caption) {
      t.caption = it.caption;
      const old = t.list.querySelector('.sr-cap');
      if (old) old.remove();
      const cap = captionBlock(it);
      if (cap) t.list.prepend(cap);
    }
    cList.replaceWith(t.list);
    cList = t.list;
    cList.scrollTop = t.top; // (lost while it was off the page)
    cOff.hidden = !it.commentsOff;
    cForm.hidden = it.commentsOff;
    t.none = it.commentsOff && !it.comments;
    if (t.next || t.failed || t.none) fillComments();
    else moreComments(t); // the first page, whatever room the caption leaves (unless it is in)
  }

  // The next page of `t`'s comments. It goes in even if the person has moved
  // on meanwhile, to be there when they come back.
  async function moreComments(t) {
    if (t.loading || t.done) return;
    t.loading = true;
    t.failed = false;
    const spinner = el('div', { className: 'sr-cstatus' }, el('span', { className: 'sr-spinner' }));
    t.list.append(spinner);
    const page = await comments(t.pk, t.next);
    spinner.remove();
    t.loading = false;
    if (!page) {
      t.failed = true;
      const retry = el('button', { type: 'button', className: 'sr-clink' }, 'Couldn\'t load comments. Try again');
      retry.addEventListener('click', () => {
        retry.parentElement.remove();
        moreComments(t);
      });
      t.list.append(el('div', { className: 'sr-cstatus' }, retry));
      return;
    }
    const seen = new Set([...t.list.querySelectorAll('.sr-c')].map((n) => n.dataset.pk));
    t.list.append(...page.comments.filter((c) => !seen.has(c.pk)).map((c) => commentNode(c, null, t)));
    t.next = page.next;
    t.done = !page.next || !page.comments.length;
    if (t.done && !t.list.querySelector('.sr-c')) {
      t.list.append(el('div', { className: 'sr-cstatus' }, 'No comments yet.'));
    }
    if (t === thread) fillComments();
  }

  // Asks for more once the end of what is loaded is near (after a failure,
  // only Try again does; not where they are off and there are none).
  function fillComments() {
    if (thread.failed || thread.none) return;
    if (cList.scrollHeight - cList.scrollTop - cList.clientHeight < cList.clientHeight) moreComments(thread);
  }

  // `parent`: the top-level comment a reply belongs to; `t`: its thread.
  function commentNode(c, parent, t) {
    const like = button('sr-clike', '', HEART);
    const meta = el('div', { className: 'sr-cmeta' }, el('span', {}, ago(c.at)));
    if (c.pinned) meta.prepend(el('span', { className: 'sr-cpin' }, 'Pinned'));
    const likes = el('span');
    meta.append(likes);
    // As on Instagram: the author's picture with a heart, on a comment they liked.
    const author = list().find((i) => i.pk === t.pk);
    if (c.byAuthor && author) {
      meta.append(el('span', { className: 'sr-cby', title: `Liked by ${author.username}` },
        el('img', { src: author.pic || '', alt: '' }), icon(HEART)));
    }
    const reply = el('button', { type: 'button', className: 'sr-clink' }, 'Reply');
    meta.append(reply);
    const body = el('div', { className: 'sr-cbody' },
      el('div', { className: 'sr-ctext' }, el('a', { href: `/${c.username}/`, className: 'sr-cuser' }, c.username), ' ', ...richText(c.text)),
      ...(c.gif ? [el('img', { className: 'sr-cgif', src: c.gif.url, alt: 'GIF', loading: 'lazy' })] : []),
      meta);
    const node = el('div', { className: 'sr-c' },
      el('a', { href: `/${c.username}/`, className: 'sr-cpic' }, el('img', { src: c.pic, alt: '', loading: 'lazy' })),
      body, like);
    node.dataset.pk = c.pk;
    const box = parent ? parent.box : el('div', { className: 'sr-creplies' });
    const syncLike = () => {
      like.toggleAttribute('data-on', c.liked);
      like.title = c.liked ? 'Unlike' : 'Like';
      likes.textContent = c.likes ? `${c.likes.toLocaleString('en')} like${c.likes === 1 ? '' : 's'}` : '';
      likes.hidden = !c.likes;
    };
    syncLike();
    like.addEventListener('click', async () => {
      if (like.dataset.busy) return;
      const flip = (v) => {
        c.liked = v;
        c.likes += v ? 1 : -1;
        syncLike();
      };
      const on = !c.liked;
      flip(on);
      like.dataset.busy = '';
      const ok = await likeComment(c.pk, on);
      delete like.dataset.busy;
      if (!ok) flip(!on);
    });
    // Replies to a reply go to the thread's top comment, as on Instagram.
    const top = parent || { pk: c.pk, box };
    reply.addEventListener('click', () => setReply({ pk: top.pk, username: c.username, box: top.box }));
    if (parent) return node;
    body.append(box);
    if (c.replies) {
      let next = null;
      let count = 0;
      const moreBtn = el('button', { type: 'button', className: 'sr-clink sr-cmore' });
      const label = () => {
        moreBtn.textContent = count ? `View more replies (${c.replies - count})` : `View replies (${c.replies})`;
      };
      label();
      moreBtn.addEventListener('click', async () => {
        if (moreBtn.disabled) return;
        moreBtn.disabled = true;
        const page = await replies(t.pk, c.pk, next);
        moreBtn.disabled = false;
        if (!page) {
          moreBtn.textContent = 'Couldn\'t load replies. Try again';
          return;
        }
        const have = new Set([...box.children].map((n) => n.dataset.pk));
        const fresh = page.comments.filter((r) => !have.has(r.pk));
        box.append(...fresh.map((r) => commentNode(r, top, t)));
        count += fresh.length;
        next = page.next;
        if (!next || !fresh.length) moreBtn.remove();
        else label();
      });
      body.append(moreBtn);
    }
    return node;
  }

  function setReply(r) {
    replyTo = r;
    replyBar.hidden = !r;
    if (!r) return;
    replyText.textContent = `Replying to @${r.username}`;
    if (!cInput.value.trim()) cInput.value = `@${r.username} `;
    syncInput();
    cInput.focus();
    cInput.setSelectionRange(cInput.value.length, cInput.value.length);
  }
  replyCancel.addEventListener('click', () => {
    if (replyTo && cInput.value.trim() === `@${replyTo.username}`) cInput.value = '';
    setReply(null);
    syncInput();
  });

  function syncInput() {
    cPost.disabled = !cInput.value.trim() || !!cPost.dataset.busy;
    cInput.style.height = 'auto';
    cInput.style.height = `${Math.min(cInput.scrollHeight, 120)}px`;
  }
  cInput.addEventListener('input', () => {
    cError.hidden = true;
    syncInput();
  });
  cPost.addEventListener('click', postComment);

  async function postComment() {
    const text = cInput.value.trim();
    const t = thread;
    if (!text || !t || cPost.dataset.busy) return;
    const r = replyTo;
    cPost.dataset.busy = '';
    cInput.disabled = true;
    syncInput();
    const c = await addComment(t.pk, text, r && r.pk, t.token);
    delete cPost.dataset.busy;
    cInput.disabled = false;
    if (!c) {
      cError.textContent = 'Couldn\'t post your comment. Try again.';
      cError.hidden = false;
      syncInput();
      return;
    }
    cInput.value = '';
    setReply(null);
    syncInput();
    const it = list().find((i) => i.pk === t.pk);
    if (it) {
      it.comments++;
      syncEverywhere(it); // (counted beside the post in the list)
    }
    syncActions();
    const empty = t.list.querySelector('.sr-cstatus');
    if (empty && !empty.querySelector('*')) empty.remove();
    if (r) {
      const node = commentNode(c, r, t);
      r.box.append(node);
      node.scrollIntoView({ block: 'nearest' });
    } else {
      const node = commentNode(c, null, t);
      const cap = t.list.querySelector('.sr-cap');
      if (cap) cap.after(node);
      else t.list.prepend(node);
      t.top = 0;
      t.list.scrollTop = 0;
    }
  }

  // Links in the caption and comments close the player and open in place.
  panel.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || !plainClick(e)) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    closePlayer();
    go(href);
  });

  function setMuted(m) {
    surface.prefs.muted = m;
    // Unmuting at zero volume would still be silent.
    if (!m && surface.prefs.volume === 0) surface.prefs.volume = 0.5;
    save();
    syncSound();
  }

  function toggleMute() {
    setMuted(!surface.prefs.muted);
  }

  function setVolume(v) {
    v = Math.max(0, Math.min(1, v));
    surface.prefs.muted = v === 0;
    if (v > 0) surface.prefs.volume = v;
    save();
    syncSound();
  }

  // The caption (while comments are closed, where it shows instead) and a
  // video's seekbar, along the bottom of the stage.
  function syncFoot() {
    const it = list()[pi];
    caption.hidden = !it || !it.caption || !panel.hidden;
    foot.hidden = caption.hidden && seek.row.hidden;
  }

  function setSpeed(rate) {
    const unmute = surface.prefs.muted && Sinsta.settings.shouldUnmute(surface.prefs.speed, rate);
    surface.prefs.speed = rate;
    syncSpeed();
    if (unmute) setMuted(false);
    else save();
  }

  function syncSpeed() {
    if (video) setRate(video, surface.prefs.speed);
    speedBox.sync(surface.prefs.speed);
  }

  function syncSound() {
    for (const m of [video, song && song.audio]) {
      if (!m) continue;
      m.muted = surface.prefs.muted;
      m.volume = surface.prefs.volume;
    }
    muteBtn.replaceChildren(icon(surface.prefs.muted ? SOUND_OFF : SOUND_ON));
    // Writing the value during a press on the slider can cancel it in Firefox.
    const v = String(surface.prefs.muted ? 0 : surface.prefs.volume);
    if (slider.value !== v) slider.value = v;
  }

  function makeVideo(s) {
    const v = shadowVideo({ loop: true, playsInline: true, preload: 'auto', src: s.video }, 'contain');
    if (s.thumbs.length) v.poster = s.thumbs[0].url;
    return v;
  }

  // The stage takes the post's shape, as large as the window allows beside
  // the buttons and the panel.
  function sizeStage() {
    const it = list()[pi];
    if (!it) return;
    const s = it.slides[0];
    const ar = Math.min(1.91, Math.max(9 / 16, s.w / s.h));
    const maxH = window.innerHeight - 32;
    const maxW = window.innerWidth - 220 - (panel.hidden ? 0 : 376);
    const h = Math.max(120, Math.min(maxH, maxW / ar));
    stage.style.height = `${Math.round(h)}px`;
    stage.style.width = `${Math.round(h * ar)}px`;
    // The panel as tall as the post, unless that leaves it cramped.
    panel.style.height = `${Math.round(Math.max(h, Math.min(maxH, 480)))}px`;
  }

  // The current slide: its video (`handoff`: one already playing it, the
  // tile's hover preview, which carries on from where it is) or its photo.
  function showMedia(handoff) {
    const it = list()[pi];
    const s = it.slides[si];
    if (video) unload(video);
    video = null;
    fillCells(strack, it, si, bigPhoto);
    if (s.video) {
      video = handoff || (preload && preload.index === pi && si === 0 ? preload.video : makeVideo(s));
      if (preload && preload.video === video) preload = null;
      hostOf(video).className = 'sr-video';
      video.style.objectFit = 'contain';
      video.autoplay = false;
      syncSound();
      syncSpeed();
      strack.children[si].append(hostOf(video));
      const started = video.play();
      // Sound needs a recent click or key press; without one, play muted.
      if (started) started.catch(() => {
        if (!video || video.muted) return;
        surface.prefs.muted = true;
        syncSound();
        video.play().catch(() => {});
      });
    }
    seek.attach(video);
    seek.row.hidden = speedBox.box.hidden = !s.video;
    syncSong();
    syncFoot();
    const many = it.slides.length > 1;
    dots.hidden = !many;
    if (many) dots.replaceChildren(...it.slides.map((_, i) => el('i', { className: i === si ? 'sr-on' : '' })));
  }

  // Space, or a click on a post that isn't a carousel: pause or go on with
  // the video, else the song.
  function togglePause() {
    if (video) {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (song && song.audio) {
      song.held = !song.held;
      syncSong();
    }
  }

  // The post's song (`it` null: none), once it's known: it plays the part
  // its author chose, over and over, while a photo shows, as on Instagram.
  function loadSong(it) {
    if (song && song.audio) {
      song.audio.pause();
      song.audio.removeAttribute('src');
      song.audio.load();
    }
    song = it && it.song !== null ? { it, audio: null, held: false } : null;
    songLabel.hidden = true;
    if (!song) return;
    const mine = song;
    songFor(it).then((s) => {
      if (song !== mine || !s || !playerOpen) return;
      const a = el('audio', { preload: 'auto', src: s.url });
      // From the start of the part on, and back there at its end.
      const restart = () => {
        a.currentTime = s.start;
      };
      a.addEventListener('loadedmetadata', restart, { once: true });
      a.addEventListener('timeupdate', () => {
        if (s.end && a.currentTime >= s.end) restart();
      });
      a.addEventListener('ended', () => {
        restart();
        syncSong();
      });
      mine.audio = a;
      songLabel.textContent = s.title ? `♪ ${s.title}` : '♪';
      songLabel.title = s.title;
      songLabel.hidden = false;
      syncSound();
      syncSong();
    });
  }

  // The song plays while a photo of its post shows, unless paused.
  function syncSong() {
    const it = list()[pi];
    const s = it && it.slides[si];
    const a = song && song.audio;
    volumeBox.hidden = !(s && s.video) && !a;
    if (!a) return;
    if (s && !s.video && !song.held) {
      if (!a.paused) return;
      const started = a.play();
      // Sound needs a recent click or key press; without one, play muted.
      if (started) started.catch(() => {
        if (!song || song.audio !== a || a.muted) return;
        surface.prefs.muted = true;
        syncSound();
        a.play().catch(() => {});
      });
    } else {
      a.pause();
    }
  }

  // The post's photos in place of the last's. With `hold`, the last's stay
  // under them until the photo it opens on is in, or its video has a frame
  // (see letGo), rather than the stage showing black in between: the photo
  // comes in over them as it loads, blurry then sharp (Instagram's are
  // progressive JPEGs).
  let leaving = null;
  function stageTrack(it, hold) {
    cancelScrub();
    // Stepping on again before the last post's photo is in, the one still
    // held under stays.
    if (!hold) dropLeaving();
    const old = leaving ? null : strack;
    if (leaving && strack) strack.remove();
    const under = leaving || old;
    strack = trackOf(it, bigPhoto(it.slides[0]));
    strack.classList.add('sr-track');
    if (under) under.after(strack);
    else stage.prepend(strack);
    strack.scrollLeft = si * strack.clientWidth;
    if (!old) return;
    if (!hold) return old.remove();
    old.classList.add('sr-leaving');
    leaving = old;
  }

  function dropLeaving() {
    if (leaving) leaving.remove();
    leaving = null;
  }

  function letGo() {
    const old = leaving;
    const mine = strack;
    if (!old) return;
    const go = () => {
      if (leaving === old && strack === mine) dropLeaving();
    };
    const cell = strack.children[si];
    const img = cell && cell.querySelector('img.sr-photo');
    // Or once a stand-in shows the post (decoded at the stage's size).
    const sub = cell && cell.querySelector('img.sr-standin');
    if (!img || img.complete || (video && video.readyState >= 2)) return go();
    img.decode().catch(() => {}).then(go);
    if (sub) sub.decode().then(go, () => {});
    if (video) video.addEventListener('loadeddata', go, { once: true });
  }

  // Photo i of a post, at the size its tile or list post already has it,
  // under the full-size one until that is in (or `video` has a frame): the
  // stage shows the post at once, coming sharp as the rest arrives (as
  // putBehind does in the grid).
  function standIn(track, it, i, video) {
    const cell = track && track.children[i];
    const photo = cell && cell.querySelector('img.sr-photo');
    if (!photo || photo.complete || cell.querySelector('.sr-standin')) return;
    const tileCell = nodeOf(it.pk)?.querySelector('.sf-track')?.children[i];
    const small = tileCell && [...tileCell.querySelectorAll('img')].reverse().find((x) => x.complete && x.naturalWidth); // its photo, else what is behind it
    if (!small || !small.currentSrc) return;
    const sub = el('img', { className: 'sr-standin', alt: '', src: small.currentSrc });
    photo.before(sub);
    const clear = () => sub.remove();
    photo.addEventListener('load', clear, { once: true });
    photo.addEventListener('error', clear, { once: true });
    if (video) video.addEventListener('loadeddata', clear, { once: true });
  }

  function bigPhoto(sl) {
    const img = el('img', { className: 'sr-photo', alt: '', decoding: 'async' });
    if (sl.thumbs[0]) img.src = sl.thumbs[0].url;
    return img;
  }

  // `hold`: moving on from a post on screen (see stageTrack).
  function show(handoff, start = 0, hold = false) {
    Sinsta.settings.resetPlayback(surface.prefs, setMuted, setSpeed);
    const it = list()[pi];
    si = start;
    slideTarget = null;
    if (preload && (preload.index !== pi || preload.video.error)) {
      unload(preload.video);
      preload = null;
    }
    sizeStage();
    if (video) unload(video);
    video = null;
    stageTrack(it, hold);
    if (!song || song.it !== it) loadSong(it);
    showMedia(handoff);
    standIn(strack, it, si, video);
    letGo();

    stageAvatar.src = it.pic || '';
    userLink.textContent = it.username;
    userLink.href = `/${it.username}/`;
    userMore.replaceChildren(...others(it));
    linkBtn.href = link(it);
    cPic.src = it.pic || '';
    cUser.textContent = it.username;
    cUser.href = `/${it.username}/`;
    cMore.replaceChildren(...others(it, { all: true }));
    cTime.textContent = it.takenAt ? ago(it.takenAt) : '';
    caption.textContent = it.caption;
    syncFoot();
    syncActions();
    thread = null;
    if (!panel.hidden) loadComments();
    syncPlayerArrows();
    nav.at('player', link(it), { view: surface.cur, pk: it.pk, by: it.username, back: backOnClose }, replaceEntry ? 'replace' : undefined);
    setTitle('player', postTitle(it));
    replaceEntry = false;
    // Opening a post counts as seeing it, where that counts.
    const h = home();
    if (h && Sinsta.views.tracksSeen(surface.cur)) {
      h.setSeen(it.code, true);
      syncSeen(nodeOf(it.pk), it);
    }

    // A post that came without its videos' files or caption (a profile's
    // Reels, Reposts and Tagged tabs) shows its cover until the rest comes.
    if (it.partial) complete(it).then((ok) => {
      if (ok && playerOpen && list()[pi] === it) restage(it);
    });

    const next = list()[pi + 1];
    if (next && next.slides[0].video) preload = { index: pi + 1, video: makeVideo(next.slides[0]) };
    // The next few posts' photos, so moving on, even quickly, finds them in
    // (kept, so they aren't dropped half-loaded); once this post's is in,
    // so they don't take the link from it.
    const loadAhead = () => {
      if (!playerOpen || list()[pi] !== it) return;
      ahead = list().slice(pi + 1, pi + 1 + AHEAD).filter((p) => p.slides[0].thumbs.length).map((p) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = p.slides[0].thumbs[0].url;
        return img;
      });
    };
    const own = strack.children[si] && strack.children[si].querySelector('img.sr-photo');
    if (!own || own.complete) loadAhead();
    else own.decode().catch(() => {}).then(loadAhead);
    if (next && next.partial) complete(next, { background: true });
    else if (next && next.song === undefined) songFor(next, { background: true });
    if (list().length - pi < 6) {
      loadMore();
      grow();
    }
  }

  // The post on stage again, once the rest of it has come (see show).
  function restage(it) {
    if (video) unload(video);
    video = null;
    stageTrack(it, true);
    showMedia(false);
    standIn(strack, it, si, video);
    letGo();
    caption.textContent = it.caption;
    syncFoot();
    syncActions();
  }

  // The player goes on into posts that load while it's open.
  function grow() {
    if (!surface.cur) return;
    // What follows the one showing in the surface comes next, in its order
    // (one person at a time, a person's older posts come in among theirs);
    // the rest after, as it was; none goes.
    const shown = surface.shown;
    const at = shown.indexOf(playing[pi]);
    const done = new Set(playing.slice(0, pi + 1));
    const next = new Set([...(at < 0 ? [] : shown.slice(at + 1)), ...playing.slice(pi + 1), ...shown].filter((it) => !done.has(it)));
    playing = [...done, ...next];
    syncPlayerArrows();
  }

  // Scrolls the carousel there; it plays once it lands (see watchTracks).
  function slide(delta) {
    cancelScrub();
    const it = list()[pi];
    const n = (slideTarget == null ? si : slideTarget) + delta;
    if (!it || n < 0 || n >= it.slides.length) return false;
    slideTarget = n;
    fillCells(strack, it, n, bigPhoto);
    standIn(strack, it, n, null);
    strack.scrollTo({ left: n * strack.clientWidth, behavior: 'smooth' });
    return true;
  }

  function syncPlayerArrows() {
    if (!playerOpen) return;
    prevBtn.disabled = pi <= 0;
    nextBtn.disabled = pi >= list().length - 1;
  }

  function step(delta) {
    const n = pi + delta;
    if (n < 0 || n >= list().length) return;
    closeSaveTo();
    pi = n;
    show(null, 0, true);
  }

  // `comments`: open with the panel showing, whatever it was last time.
  // `replace`, `back`: see openLinkedPost.
  function openPlayer(index, opts = {}) {
    const it = surface.shown[index];
    if (!it) return;
    pendingPlayer = null;
    replaceEntry = !!opts.replace;
    backOnClose = !!opts.back;
    // It opens on the photo the tile or post shows, carrying on with the
    // video playing there.
    const tileNode = nodeOf(it.pk);
    const start = tileNode ? cellAt(tileNode.querySelector('.sf-track')) : 0;
    // (Not if scrubbing has just moved on and the video is still the last one's.)
    const same = tileNode && slideOf(tileNode) === start;
    const host = same && surface.previewTile === tileNode && tileNode.querySelector('.sr-preview');
    let preview = host && previews.get(host);
    // A smaller video than the player's, or one that failed, is left behind,
    // for stopPreview (or stopListVideo).
    if (preview && (preview.error || preview.getAttribute('src') !== it.slides[start].video)) preview = null;
    else if (host) host.remove();
    stopPreview();
    if (!preview && same && listVideos.has(tileNode) && !listVideos.get(tileNode).error) {
      preview = listVideos.get(tileNode);
      listVideos.delete(tileNode);
      hostOf(preview).remove();
      tileNode.classList.remove('sf-video');
    }
    for (const art of content.querySelectorAll('.sf-post')) stopListVideo(art);
    playing = surface.shown.slice();
    pi = index;
    playerOpen = true;
    thread = null;
    panel.hidden = !(surface.prefs.comments || opts.comments);
    player.classList.toggle('sr-with-comments', !panel.hidden);
    cover('player', () => closePlayer());
    onTop(player);
    show(preview || null, start);
    grow();
  }

  // `step`: closed by the person (see nav.done).
  function closePlayer(step = false) {
    cancelScrub();
    if (!playerOpen) return;
    Sinsta.settings.resetPlayback(surface.prefs, setMuted, setSpeed);
    playerOpen = false;
    const back = step && backOnClose && !!nav.data('player');
    // On a post's own page, opened afresh, there's nothing to go back to:
    // closing goes on to its author's profile (and Back returns to it).
    const author = step && !back && isPost(surface.cur) && list()[pi] ? list()[pi].username : null;
    backOnClose = false;
    closeSaveTo();
    closeNewCollection();
    nav.done('player', step && !back && !author);
    setTitle('player', null);
    if (video) unload(video);
    if (preload) unload(preload.video);
    ahead = [];
    video = null;
    dropLeaving();
    loadSong(null);
    seek.attach(null);
    preload = null;
    thread = null;
    threads.clear();
    setReply(null);
    player.remove();
    uncover('player');
    // Land the view on the post the player stopped at.
    const it = list()[pi];
    // (On saved posts, taken out meanwhile: the one after it, else before.)
    const near = Sinsta.views.isSaved(surface.cur) ? [...playing.slice(pi), ...playing.slice(0, pi).reverse()] : [it];
    playing = [];
    if (surface.land) surface.land(it);
    render();
    const land = it && root.isConnected && near.find((x) => nodeOf(x.pk));
    const n = land && nodeOf(land.pk);
    if (n) {
      n.scrollIntoView({ block: 'nearest' });
      n.focus({ preventScroll: true });
    }
    // (Posts on screen are judged afresh once nothing covers them: below.)
    if (back) nav.back();
    else if (author) go(`/${author}/`);
  }

  // The player or the story viewer over the surface: what plays in it stops.
  // Once neither is, posts on screen are judged afresh (seen, and their
  // videos play again).
  let locked = false;
  new MutationObserver(() => {
    const now = document.documentElement.classList.contains('sinsta-viewing');
    if (now === locked) return;
    locked = now;
    if (locked) {
      stopPreview();
      for (const art of content.querySelectorAll('.sf-post')) stopListVideo(art);
      return;
    }
    for (const art of content.querySelectorAll('.sf-post')) {
      surface.listWatch.unobserve(art);
      surface.listWatch.observe(art);
    }
    for (const a of content.querySelectorAll('.sf-tile')) {
      surface.gridWatch.unobserve(a);
      surface.gridWatch.observe(a);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  // Back or Forward to one of the player's entries: the post it showed,
  // once its view is showing (after Back from a page Instagram went on to,
  // it comes back first).
  function restorePlayer(d, later = true) {
    if (surface.cur !== d.view || !surface.active) {
      pendingPlayer = d;
      if (later) {
        pendingSince = performance.now();
        schedule();
      }
      return;
    }
    pendingPlayer = null;
    const n = (playerOpen ? playing : surface.shown).findIndex((it) => it.pk === d.pk);
    if (n < 0) return;
    if (!playerOpen) openPlayer(n, { back: d.back });
    else if (n !== pi) {
      pi = n;
      show(null, 0, true);
    }
  }
  // Closed (Escape) before it was back, its view still on its way: it
  // doesn't open, and the page goes where closing it would have.
  function closePending() {
    const { view, by, back } = pendingPlayer;
    const author = !back && isPost(view) && by;
    pendingPlayer = null;
    nav.done('player', !back && !author);
    if (back) nav.back();
    else if (author) go(`/${author}/`);
  }
  // (Not the ones go() sends, which follow links.)
  window.addEventListener('popstate', (e) => {
    if (e.isTrusted) surface.popped = true;
  }, true);

  nav.own('player', {
    restore: restorePlayer,
    leave() {
      pendingPlayer = null;
      closePlayer();
    },
    close() {
      if (playerOpen) closePlayer(true);
      else if (pendingPlayer) closePending();
    },
  });

  // Registered once, at document start, so it runs before Instagram's own
  // key handlers, which could otherwise swallow the keys.
  window.addEventListener('keydown', (e) => {
    if (playerOpen && !onSaveKey(e)) onPlayerKey(e);
    else if (!playerOpen && pendingPlayer && e.key === 'Escape' && performance.now() - pendingSince < PENDING_MS
      && !e.target.closest?.('input, textarea, [contenteditable]')) {
      e.preventDefault();
      e.stopPropagation();
      closePending();
    }
  }, true);

  function onPlayerKey(e) {
    if (e.target.matches?.('.sinsta-speed-slider') && /^(Arrow|Home|End|Page)/.test(e.key)) return e.stopPropagation();
    if (e.key === ' ' && e.target.closest?.('.sf-toast')) return; // (it presses the note's Undo)
    // Typing a comment: keep the keys from the player and from Instagram.
    if (panel.contains(e.target) && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        e.target.blur();
      } else if (e.target === cInput && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        postComment();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const it = list()[pi];
    const like = () => toggleLike(it, () => syncEverywhere(it));
    const keep = () => toggleSave(it, saveBtn);
    // Sideways keys go through a carousel's photos, else to the next post.
    const side = (d) => () => (it && it.slides.length > 1 ? slide(d) : step(d));
    const keys = {
      ArrowDown: () => step(1),
      ArrowRight: side(1),
      j: () => step(1),
      ArrowUp: () => step(-1),
      ArrowLeft: side(-1),
      k: () => step(-1),
      ' ': togglePause,
      m: toggleMute,
      M: toggleMute,
      l: like,
      L: like,
      c: toggleComments,
      C: toggleComments,
      s: keep,
      S: keep,
      t: flipTags,
      T: flipTags,
      '<': () => setSpeed(shiftSpeed(surface.prefs.speed, -1)),
      '>': () => setSpeed(shiftSpeed(surface.prefs.speed, 1)),
      Escape: () => closePlayer(true),
    };
    const act = keys[e.key];
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    act();
  }

  return {
    get open() {
      return playerOpen;
    },
    get pi() {
      return pi;
    },
    get pending() {
      return pendingPlayer;
    },
    set pending(v) {
      pendingPlayer = v;
    },
    openPlayer, closePlayer, list, syncActions, sizeStage, grow, restorePlayer,
  };
};
