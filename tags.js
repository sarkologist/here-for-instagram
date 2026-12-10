// The people tagged in a post's photos, as on Instagram: a person button
// beside the post's other buttons, shown when any of its photos has tags,
// puts a name bubble at each tagged spot, linking to the profile; clicking
// it again takes them away. As a bubble's spot can be off (or cropped out of
// the cell), the names are listed as well, in the photo's top left corner.
// The list and the player use these on their tracks (feed.js trackOf), one
// layer of bubbles and names per tagged photo.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon } = Sinsta;

  const PERSON = ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'];

  const tagged = (it) => !!it && it.slides.some((s) => s.tags && s.tags.length);

  // The button for post `it`, with class `cls`, or nothing when no photo of
  // it has tags. `act`: its data-act, for the list, where T does nothing.
  function tagButton(it, cls, act) {
    const b = el('button', { className: `${cls} st-btn`, type: 'button', title: act ? 'Tagged people' : 'Tagged people (T)' }, icon(PERSON));
    if (act) b.dataset.act = act;
    b.hidden = !tagged(it);
    return b;
  }

  // A photo's bubbles, on a box the photo's own shape, sized as the photo is
  // fitted to its cell (`fit`: 'cover' or 'contain', as its object-fit), and
  // the list of its names.
  function layer(slide, fit) {
    const shape = el('div', { className: `st-shape st-${fit}` },
      ...slide.tags.map((t) => {
        const a = el('a', { className: 'st-tag', href: `/${t.username}/` }, t.username);
        a.style.left = `${Math.min(1, Math.max(0, t.x)) * 100}%`;
        a.style.top = `${Math.min(1, Math.max(0, t.y)) * 100}%`;
        return a;
      }));
    shape.style.setProperty('--r', String(slide.w / slide.h));
    const names = [...new Set(slide.tags.map((t) => t.username))];
    const list = el('div', { className: 'st-list' },
      ...names.map((u) => el('a', { className: 'st-name', href: `/${u}/` }, icon(PERSON), el('span', {}, u))));
    return el('div', { className: 'st-layer' }, shape, list);
  }

  // Shows (`on`, else flips) the tags of post `it` on its track `t`.
  // Returns whether they show.
  function toggleTags(t, it, fit, on) {
    if (!t || !tagged(it)) return false;
    const show = on === undefined ? !t.hasAttribute('data-tags') : !!on;
    if (show) {
      [...t.children].forEach((c, i) => {
        const s = it.slides[i];
        if (s && s.tags && s.tags.length && !c.querySelector(':scope > .st-layer')) c.append(layer(s, fit));
      });
    }
    t.toggleAttribute('data-tags', show);
    return show;
  }

  return { tagged, tagButton, toggleTags };
})());
