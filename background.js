// Only request categories and the signed-in account id cross this boundary.
// URLs, request bodies and Instagram responses stay in their tab.
const schedule = SinstaPacing.scheduler(browser.storage.local);
browser.runtime.onMessage.addListener(message => {
  if (message?.type === 'sinsta-pace' && /^\d*$/.test(message.account)) return schedule(message);
});
