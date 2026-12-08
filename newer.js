// Posts newer than any on a view's stored page, once its feed comes again
// (feed.js's loadMore): each is marked new until the view next loads, and
// those out of sight above the reader's place (more than half of them above
// the view) are counted by a pill at its top, which takes the reader there
// and goes once none is.
Sinsta.newer = (surface) => {
  'use strict';

  const { root, content, inline, viewBox, nodeOf } = surface;

  let pks = new Set(); // the pill's
  const pill = document.createElement('div');
  pill.className = 'sf-newer';
  const button = pill.appendChild(document.createElement('button'));
  button.type = 'button';
  button.addEventListener('click', () => {
    pill.remove();
    if (inline()) root.scrollIntoView({ block: 'start' });
    else root.scrollTo({ top: 0 });
  });

  function reached() {
    if (!pill.isConnected) return;
    const top = viewBox().top;
    let n = 0;
    for (const pk of pks) {
      const node = nodeOf(pk);
      const r = node && node.getBoundingClientRect();
      if (r && (r.top + r.bottom) / 2 < top) n++;
    }
    if (n) button.textContent = `${n} newer ↑`;
    else pill.remove();
  }

  return {
    // A post's mark, if it's new.
    mark(on) {
      if (!on) return [];
      const span = document.createElement('span');
      span.className = 'sf-new';
      span.setAttribute('role', 'img');
      span.setAttribute('aria-label', 'New');
      return [span];
    },
    show(newer) {
      pks = newer;
      root.insertBefore(pill, content);
      reached();
    },
    hide: () => pill.remove(),
    reached,
  };
};
