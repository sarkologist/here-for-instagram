// The tab bar's Feedback button: a plain link to a form on Tally, opened in a
// new tab. The address carries nothing, not even the extension's version, so
// that the extension collects no data, as its manifest says: the form has an
// optional field for the version, which the button's tooltip shows. noreferrer
// keeps Instagram's address from the form.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon } = Sinsta;
  const FORM = 'https://tally.so/r/rD6k1o';
  const BUBBLE = ['M4 5.5h16v11h-8.5L7 20.5v-4H4z', 'M8 9.5h8M8 12.5h5'];

  const runtime = typeof browser === 'object' && browser.runtime;
  const version = runtime && runtime.getManifest ? runtime.getManifest().version : '';

  const feedbackLink = el('a', {
    className: 'sinsta-feedback',
    href: FORM,
    target: '_blank',
    rel: 'noopener noreferrer',
    title: `Feedback on Here for Instagram${version && ` ${version}`}: report a problem or suggest something (opens a form in a new tab)`,
  }, icon(BUBBLE));
  feedbackLink.setAttribute('aria-label', 'Feedback');
  // The bar takes clicks on its links to go there in place: not this one.
  feedbackLink.addEventListener('click', (e) => e.stopPropagation());

  return { feedbackLink };
})());
