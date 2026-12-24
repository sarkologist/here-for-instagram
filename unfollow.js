// A new follow can notify the other person. Keep Undo entirely local.
(() => {
  'use strict';
  const { el } = Sinsta;

  let confirmBox = null;
  function confirmUnfollow(c, host, commit) {
    const yes = el('button', { type: 'button', className: 'sinsta-confirm-yes' }, c.requested ? 'Withdraw request' : 'Unfollow');
    const no = el('button', { type: 'button', className: 'sinsta-confirm-no' }, 'Cancel');
    const box = el('div', { className: 'sinsta-confirm-box', role: 'dialog' },
      el('img', { className: 'sinsta-confirm-pic', src: c.pic, alt: '' }),
      el('div', { className: 'sinsta-confirm-text' },
        c.requested ? `Withdraw your request to follow @${c.username}?` : `Unfollow @${c.username}?`),
      yes, no);
    const node = el('div', { className: 'sinsta-confirm' }, box);
    confirmBox = node;
    host.append(node);
    if (node.showPopover) {
      node.popover = 'manual';
      node.showPopover();
    }
    yes.focus();
    yes.addEventListener('click', () => {
      closeConfirm();
      commit();
    });
    no.addEventListener('click', closeConfirm);
    node.addEventListener('click', (e) => {
      if (e.target === node) closeConfirm();
    });
  }
  function closeConfirm() {
    if (!confirmBox) return;
    confirmBox.remove();
    confirmBox = null;
  }
  // Escape closes it, before the player (which would close) hears the key.
  window.addEventListener('keydown', (e) => {
    if (e.key === ' ' && e.target.closest?.('.sinsta-unfollows')) e.stopImmediatePropagation();
    if (!confirmBox) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeConfirm();
    } else {
      // Keys press its buttons, not the player's behind it.
      e.stopImmediatePropagation();
    }
  }, true);

  Sinsta.closeConfirm = closeConfirm;

  Sinsta.unfollow = (c, host, commit, cancel) => {
    closeConfirm();
    if (c.private !== false || c.requested) return confirmUnfollow(c, host, commit);

    if (c.busy) return;
    c.busy = true;
    let stack = host.querySelector(':scope > .sinsta-unfollows');
    if (!stack) {
      stack = el('div', { className: 'sinsta-unfollows', popover: 'manual' });
      host.append(stack);
    } else {
      stack.hidePopover();
    }
    stack.showPopover();
    const undo = el('button', { type: 'button', ariaLabel: `Undo unfollow of @${c.username}` }, 'Undo');
    const row = el('div', { role: 'status' }, `Unfollowing @${c.username}`, undo);
    stack.append(row);

    // A later player or story goes above the notice in the top layer.
    function keepVisible(e) {
      if (e.newState !== 'open' || e.target === stack || !stack.isConnected) return;
      if (e.target.matches('dialog:modal') && !e.target.contains(stack)) {
        // A notice outside a modal is inert, even in the top layer.
        stop();
      } else if (row === stack.firstElementChild && e.target.matches(':popover-open')) {
        stack.hidePopover();
        stack.showPopover();
      }
    }

    function finish(action) {
      if (!row.parentNode) return;
      clearTimeout(timer);
      window.removeEventListener('pagehide', stop);
      host.removeEventListener('close', stop);
      row.remove();
      document.removeEventListener('toggle', keepVisible, true);
      if (!stack.childElementCount) stack.remove();
      c.busy = false;
      action();
    }
    const stop = () => finish(cancel);
    undo.onclick = stop;
    document.addEventListener('toggle', keepVisible, true);
    window.addEventListener('pagehide', stop);
    host.addEventListener('close', stop);
    const timer = setTimeout(() => finish(stack.isConnected && !stack.closest('dialog:not([open])') ? commit : cancel), 5000);
  };
})();
