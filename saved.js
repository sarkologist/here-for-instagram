// Saved in the main menu. Instagram tucks Saved under "More". Add it as a
// top-level item under Profile, built from a copy of the Profile item so it
// matches the menu's look in both its wide and icon-only layouts.
// Sinsta.savedItem(changed) gives the function that puts it in (content.js
// calls it on every sweep); `changed` is called when Profile's item changes.
Sinsta.savedItem = (changed) => {
  'use strict';

  const { go, nav, mark, icon } = Sinsta;
  const BOOKMARK = ['M19 21l-7-5-7 5V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1z'];
  let savedItem = null;
  let savedSig = '';
  let watchedProfile = null;
  const profileWatch = new MutationObserver(() => changed());

  function ensureSavedItem() {
    const home = document.querySelector('svg[aria-label="Home"]');
    let item = home && home.closest('a');
    while (item && item.parentElement && item.parentElement.childElementCount < 6) item = item.parentElement;
    const menu = item && item.parentElement;
    if (!menu || menu === document.body) return;
    const profile = [...menu.children].find((c) => c !== savedItem && c.querySelector('a[href] img'));
    const link = profile && profile.querySelector('a[href]');
    const user = link && (link.getAttribute('href').match(/^\/([^/]+)\/$/) || [])[1];
    if (!user) return;
    Sinsta.menuUsername = user.toLowerCase();
    const href = `/${user}/saved/`;
    // The copy keeps the classes Profile had when it was made, but Instagram
    // changes them, for instance when the sidebar widens on hover and shows
    // its labels. So copy again whenever they change.
    const sig = [...profile.querySelectorAll('*')].map((e) => e.getAttribute('class') || '').join('|');
    if (watchedProfile !== profile) {
      profileWatch.disconnect();
      profileWatch.observe(profile, { attributes: true, attributeFilter: ['class', 'style'], subtree: true });
      watchedProfile = profile;
    }
    if (savedItem && savedItem.isConnected && savedItem.previousElementSibling === profile && savedSig === sig) {
      savedItem.querySelector('a').setAttribute('aria-current', String(nav.here().pathname === href));
      syncSavedLabel(profile);
      return;
    }
    savedSig = sig;
    if (savedItem) savedItem.remove();
    savedItem = mark(profile.cloneNode(true));
    savedItem.dataset.sinstaSaved = '';
    const a = savedItem.querySelector('a[href]');
    a.setAttribute('href', href);
    a.setAttribute('aria-label', 'Saved');
    const img = savedItem.querySelector('img');
    const svg = icon(BOOKMARK);
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('aria-label', 'Saved');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.style.color = 'rgb(var(--ig-primary-text))';
    if (img) img.replaceWith(svg);
    // The avatar's frame has a grey placeholder background; drop it.
    for (let e = svg.parentElement; e && e !== a; e = e.parentElement) e.style.background = 'none';
    const walker = document.createTreeWalker(savedItem, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode()); ) if (n.nodeValue.trim() === 'Profile') n.nodeValue = 'Saved';
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      go(href);
    });
    profile.after(savedItem);
    syncSavedLabel(profile);
  }

  // Instagram fades the menu's labels in and out (display, opacity and a
  // slide, as inline styles it animates) when the sidebar widens and
  // narrows. A copy keeps the styles of the moment it was made, often
  // mid-fade, so mirror them from Profile's label onto Saved's: the boxes
  // between the label's text and the first one that also holds the picture.
  function syncSavedLabel(profile) {
    const label = [...profile.querySelectorAll('span')].find((n) => n.childElementCount === 0 && n.textContent.trim() === 'Profile');
    for (let e = label; e && e !== profile && !e.querySelector('img, svg'); e = e.parentElement) {
      let copy = savedItem;
      const path = [];
      for (let n = e; n !== profile; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
      for (const i of path) copy = copy && copy.children[i];
      if (!copy) return;
      const style = e.getAttribute('style');
      if (copy.getAttribute('style') === style) continue;
      if (style === null) copy.removeAttribute('style');
      else copy.setAttribute('style', style);
    }
  }

  return ensureSavedItem;
};
