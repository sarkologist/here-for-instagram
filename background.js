// Only request categories and the signed-in account id cross this boundary.
// URLs, request bodies and Instagram responses stay in their tab.
const schedule = SinstaPacing.scheduler(browser.storage.local);
browser.runtime.onMessage.addListener(message => {
  if (message?.type === 'sinsta-pace' && /^\d*$/.test(message.account)) return schedule(message);
});

// One port per critical section. Firefox closes the port when its tab leaves,
// so a scan cannot strand the other tabs behind a disappeared owner.
const locks = new Map();
browser.runtime.onConnect.addListener(port => {
  const name = port.name;
  if (!/^sinsta-(favourites-by-account|(?:discovery|badge)-\d+)$/.test(name)) return;
  const queue = locks.get(name) || [];
  if (queue.length && name !== 'sinsta-favourites-by-account') {
    port.postMessage(false); // another tab is already checking this account
    return;
  }
  locks.set(name, queue);
  queue.push(port);
  port.onDisconnect.addListener(() => {
    const index = queue.indexOf(port);
    if (index < 0) return;
    queue.splice(index, 1);
    if (!queue.length) locks.delete(name);
    else if (index === 0) queue[0].postMessage(true);
  });
  if (queue.length === 1) port.postMessage(true);
});
