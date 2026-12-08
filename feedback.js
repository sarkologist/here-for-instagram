// The tab bar's Feedback button: a plain link to a form on Tally, opened in a
// new tab. The address carries the extension's version, for the form's hidden
// field, and nothing about the user or the page; the extension itself sends
// nothing, and noreferrer keeps Instagram's address from the form.
Object.assign(Sinsta, (() => {
  'use strict';

  const { el, icon } = Sinsta;
  const FORM = 'https://tally.so/r/rD6k1o';
  const BUBBLE = ['M4 5.5h16v11h-8.5L7 20.5v-4H4z', 'M8 9.5h8M8 12.5h5'];

  const runtime = typeof browser === 'object' && browser.runtime;
  const version = runtime && runtime.getManifest ? runtime.getManifest().version : '';

  const feedbackLink = el('a', {
    className: 'sinsta-feedback',
    href: FORM + (version ? `?version=${encodeURIComponent(version)}` : ''),
    target: '_blank',
    rel: 'noopener noreferrer',
    title: 'Feedback on Here for Instagram: report a problem or suggest something (opens a form in a new tab)',
  }, icon(BUBBLE));
  feedbackLink.setAttribute('aria-label', 'Feedback');
  // The bar takes clicks on its links to go there in place: not this one.
  feedbackLink.addEventListener('click', (e) => e.stopPropagation());

  return { feedbackLink };
})());
