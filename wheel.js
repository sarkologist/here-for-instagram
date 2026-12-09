// With the cursor over a carousel's photos in Instagram's own feed,
// scrolling steps through its slides (down or right = next) by pressing
// Instagram's own arrow buttons. Past the last slide (or before the first)
// the feed scrolls as usual. A trackpad (or Magic Mouse) is left alone: the
// carousel scrolls natively under it, continuously and with momentum, and up
// and down moves the feed. Sideways swipes past a carousel's ends don't
// trigger the browser's swipe-back gesture. Posts content.js hides
// (sinsta-hide) are left alone.
(() => {
  'use strict';

  const WHEEL_STEP = 30; // px of scrolling per slide
  const WHEEL_MIN_GAP = 300; // ms between slides
  const WHEEL_IDLE = 180; // ms without scroll events that ends a gesture
  let wheelSum = 0;
  let wheelActed = 0;
  let wheelLast = 0;

  function carouselAt(target) {
    const article = target.closest && target.closest('article');
    if (!article || article.closest('.sinsta-hide')) return null;
    const button = article.querySelector('button[aria-label="Next"], button[aria-label="Go back"]');
    const list = article.querySelector('ul');
    if (!button || !list) return null;
    let area = button.parentElement;
    while (area && area !== article && !area.contains(list)) area = area.parentElement;
    return area && area !== article && area.contains(target) ? area : null;
  }

  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || Sinsta.zoomed()) return; // zoom and similar; zoomed in, it pans
    const area = carouselAt(e.target);
    if (!area) return;
    // Firefox reports a mouse wheel in lines and a trackpad in pixels, but only
    // to a listener that reads deltaMode before the deltas: read it first
    // (only here, so Instagram's own listeners elsewhere still get pixels).
    if (e.deltaMode === 0) {
      // Past either end, keep a sideways swipe from going back a page.
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (sideways && !area.querySelector(e.deltaX > 0 ? 'button[aria-label="Next"]' : 'button[aria-label="Go back"]')) e.preventDefault();
      return;
    }
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dx = e.deltaX * scale;
    const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * scale;
    const sideways = Math.abs(dx) > Math.abs(dy) || (e.shiftKey && !e.deltaX);
    const delta = sideways ? dx || e.deltaY * scale : dy;
    const now = Date.now();
    const gap = now - wheelLast;
    wheelLast = now;
    // One gesture (including a trackpad's momentum tail) moves one slide.
    const locked = now - wheelActed < WHEEL_MIN_GAP || (wheelActed && gap < WHEEL_IDLE);
    if (!locked) wheelActed = 0;
    const next = area.querySelector('button[aria-label="Next"]');
    const prev = area.querySelector('button[aria-label="Go back"]');
    const button = delta > 0 ? next : prev;
    if (!locked && !button) {
      wheelSum = 0;
      if (!sideways) return; // at the end: let the feed scroll
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (locked) return;
    if (gap > WHEEL_IDLE || Math.sign(delta) !== Math.sign(wheelSum)) wheelSum = 0;
    wheelSum += delta;
    if (Math.abs(wheelSum) < WHEEL_STEP) return;
    wheelSum = 0;
    wheelActed = now;
    button.click();
  }, { capture: true, passive: false });
})();
