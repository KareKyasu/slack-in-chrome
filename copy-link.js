(() => {
  'use strict';

  const row = '[data-qa="message_content"], .c-message_kit__gutter__right';
  const sender = '[data-qa="message_sender"], .c-message__sender';
  const timestamp = 'a.c-timestamp[href]';
  const buttonClass = 'slack-in-chrome-copy';
  const messageUrl = /^https:\/\/[a-z0-9-]+\.slack\.com\/archives\/[CDG][A-Z0-9]+\/p\d{16}\/?(?:[?#]|$)/;
  const icons = {
    link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07L11.75 5.2 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.73',
    success: 'M4 12l5 5L20 6',
    error: 'M6 6l12 12M18 6L6 18',
  };

  function permalink(link) {
    if (link?.matches(timestamp) && messageUrl.test(link.href)) return link.href;
  }

  function createButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = buttonClass;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    svg.append(path);
    button.append(svg);

    function show(state, label) {
      path.setAttribute('d', icons[state]);
      button.dataset.state = state;
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    const reset = () => show('link', 'リンクをコピー');
    reset();
    let timer;
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted) return;
      // Slack can reuse the same row for another message while scrolling.
      const href = permalink(button.nextElementSibling);
      clearTimeout(timer);
      try {
        if (!href) throw new Error('Missing permalink');
        await navigator.clipboard.writeText(href);
        show('success', 'リンクをコピーしました');
      } catch {
        show('error', 'コピーできませんでした。Slackのメニューからコピーしてください');
      }
      timer = setTimeout(reset, 1500);
    });
    return button;
  }

  function update(container) {
    const link = container.querySelector(':scope > ' + timestamp);
    const button = container.querySelector(':scope > .' + buttonClass);
    const before = link?.previousElementSibling;
    const author = button && before === button ? button.previousElementSibling : before;
    if (!author?.matches(sender) || !permalink(link)) {
      button?.remove();
      return;
    }
    if (!button || button !== before) link.before(button || createButton());
  }

  // Only inspect new subtrees and headers that changed, including thread panes.
  const observer = new MutationObserver((records) => {
    const pending = new Set();
    for (const { target, type, addedNodes } of records) {
      const container = type === 'attributes' ? target.parentElement : target;
      if (container?.matches(row)) pending.add(container);
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE || node.classList.contains(buttonClass)) continue;
        if (node.matches(row)) pending.add(node);
        node.querySelectorAll(row).forEach((item) => pending.add(item));
      }
    }
    for (const item of pending) if (item.isConnected) update(item);
  });
  document.querySelectorAll(row).forEach(update);
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['href'] });
})();
