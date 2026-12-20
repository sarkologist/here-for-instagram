// What feed.js says under a view: loading (and how many seen posts it
// skipped), a page that failed, waiting for a scroll, caught up, or the end
// of the feed, with what can be done about it. feed.js makes this once,
// giving it what it uses (`surface`), and decides when (syncStatus).
Sinsta.feedStatus = (surface) => {
  'use strict';

  const { el, go, views: { isSaved, isProfile } } = Sinsta;
  const { status, home } = surface;

  // At the end of the feed (which the query reports for sure) there is no
  // further back to look.
  // Where Algo stops, Explore goes on: Instagram picks its posts separately
  // (none in common with Algo's, measured). Say so, and offer it.
  const EXPLORE_WHY = "Explore has more from accounts you don't follow: popular posts, often from big accounts, and it keeps going.";
  function exploreButton() {
    const b = el('button', { type: 'button', className: 'sr-retry' }, 'More in Explore');
    b.addEventListener('click', () => {
      surface.setExploreMode('grid');
      go('/explore/');
    });
    return b;
  }

  function caughtUpButtons(f) {
    const cur = surface.cur();
    const row = el('div', { className: 'sf-actions-row' });
    if (cur === 'algo') row.append(exploreButton());
    if (!f.ended) {
      // Algo isn't in time order: there's no "back".
      const further = el('button', { type: 'button', className: 'sr-retry' }, cur === 'algo' ? 'Look further' : 'Look further back');
      further.addEventListener('click', () => {
        f.runLimit = surface.seenRun(cur) + surface.RUN_LIMIT;
        surface.syncStatus();
        surface.fill();
      });
      row.append(further);
    }
    const all = el('button', { type: 'button', className: 'sr-retry' }, "Show posts you've seen");
    all.addEventListener('click', () => {
      const h = home();
      if (h) h.showSeen();
    });
    row.append(all);
    return row;
  }

  function say(f, run, hidden, waiting) {
    const cur = surface.cur();
    status.replaceChildren();
    if (f.loading) {
      if (run && cur === 'algo') {
        status.append(el('p', {}, surface.hidingSeen(cur) ? `Looking for suggestions you haven't seen… (skipped ${run})`
          : `Skipping posts from accounts you follow… (${run})`));
      }
      else if (run) status.append(el('p', {}, `Looking for posts you haven't seen… (skipped ${run})`));
      status.append(el('span', { className: 'sr-spinner' }));
    } else if (f.failed) {
      const retry = el('button', { type: 'button', className: 'sr-retry' }, 'Try again');
      retry.addEventListener('click', () => surface.loadMore());
      status.append(el('p', {}, cur === 'reels' ? "Couldn't load reels." : "Couldn't load more posts."), retry);
    } else if (waiting) {
      status.append(el('p', {}, run ? `Scroll for more (skipped ${run} you've seen)` : 'Scroll for more'));
    } else if (run >= f.runLimit && cur === 'algo' && hidden) {
      status.append(el('p', { className: 'sf-strong' }, `No new suggestions in the last ${run} posts.`), el('p', {}, EXPLORE_WHY), caughtUpButtons(f));
    } else if (run >= f.runLimit && cur === 'algo') {
      const further = el('button', { type: 'button', className: 'sr-retry' }, 'Look further');
      further.addEventListener('click', () => {
        f.runLimit = surface.seenRun(cur) + surface.RUN_LIMIT;
        surface.syncStatus();
        surface.fill();
      });
      status.append(el('p', { className: 'sf-strong' }, `No suggestions in the last ${run} posts.`), el('p', {}, EXPLORE_WHY),
        el('div', { className: 'sf-actions-row' }, exploreButton(), further));
    } else if (run >= f.runLimit) {
      status.append(el('p', { className: 'sf-strong' }, `You're caught up: the last ${run} posts were ones you've seen.`), caughtUpButtons(f));
    } else if (f.ended) {
      if (hidden) {
        status.append(el('p', { className: 'sf-strong' }, surface.isSearch(cur) ? "You're caught up: you've seen the rest of the results."
          : isProfile(cur) ? "You're caught up: you've seen the rest of their posts."
            // Algo isn't in time order, and asking again from the top brings
            // the same suggestions: there's no further back, just no more.
            : cur === 'algo' ? "You're caught up: you've seen the rest of Instagram's suggestions for now."
              : "You're caught up: that's as far back as this feed goes."), ...(cur === 'algo' ? [el('p', {}, EXPLORE_WHY)] : []), caughtUpButtons(f));
      }
      else if (cur === 'algo') {
        status.append(el('p', {}, "That's all Instagram suggests for now."), el('p', {}, EXPLORE_WHY),
          el('div', { className: 'sf-actions-row' }, exploreButton()));
      }
      else if (!surface.isPost(cur)) status.append(el('p', {}, cur === 'reels' || cur === 'explore' || surface.isSearch(cur) ? "That's all Instagram has for now."
        : isSaved(cur) ? "That's everything saved here."
        : isProfile(cur) ? "That's all of their posts." : "That's as far back as this feed goes."));
    }
    // While Algo skips posts to find a suggestion (loading, between pages,
    // or waiting for a scroll), Explore has more at once.
    if (cur === 'algo' && run && run < f.runLimit && !f.ended && !f.failed) {
      status.append(el('p', {}, EXPLORE_WHY), el('div', { className: 'sf-actions-row' }, exploreButton()));
    }
  }

  return { say, caughtUpButtons };
};
