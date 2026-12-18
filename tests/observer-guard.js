// Mutation callbacks run before the next task. A callback can wake itself
// or another observer forever while the test's timers and frames never run.
// Check inside the callbacks. One delivery can contain thousands of records.
(() => {
  const limit = 256;
  const channel = new MessageChannel();
  const sites = new Map();
  let rounds = 0, delivering = false, failed = false;
  channel.port1.onmessage = () => {
    rounds = 0;
    sites.clear();
  };

  globalThis.MutationObserver = class MutationObserver extends window.MutationObserver {
    constructor(callback) {
      const stack = new Error().stack.split('\n').slice(1, 5).join('\n');
      const site = (callback.name || 'anonymous') + ' at ' + stack;
      super(function (records, observer) {
        if (failed) return;
        // Firefox can notify many observers at once. Count that as one
        // round. Queue the boundary before the callback can cause more work.
        if (!delivering) {
          delivering = true;
          queueMicrotask(() => { delivering = false; });
          if (!rounds) channel.port2.postMessage(null);
          rounds++;
        }
        // Stop all callbacks in this document once it has failed. The
        // observer crossing the limit may only be watching the real loop.
        if (rounds > limit) {
          failed = true;
          const traces = [...sites].sort((a, b) => b[1] - a[1]).slice(0, 10)
            .map(([where, n]) => n + ' calls to ' + where);
          const detail = ['MutationObserver loop: over ' + limit + ' delivery rounds before the next message task', ...traces].join('\n');
          // The installed extension runs in an isolated world. Relay a
          // string to the test page, whose exceptions Playwright sees.
          window.dispatchEvent(new CustomEvent('test-observer-loop', { detail }));
          return;
        }
        sites.set(site, (sites.get(site) || 0) + 1);
        return callback.call(this, records, observer);
      });
    }
  };
})();
