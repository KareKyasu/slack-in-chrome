(() => {
  'use strict';

  const here = new URL(location.href);
  if (here.port || here.searchParams.has('skip_today')) return;

  // Only intervene on Slack's handoff routes, never in the web client.
  const panel = '[data-qa="ssb_redirect_loading_page"]';
  const browserLabel = /このリンクをブラウザ(?:ー)?で開く|open (?:this |the )?link in (?:your |a |the )?browser/i;

  function browserDestination(link) {
    const url = URL.parse(link.href);
    if (!url || url.protocol !== 'https:' || url.port || url.username || url.password) return;
    if (url.origin + url.pathname + url.search === here.origin + here.pathname + here.search) return;

    const webClient = url.hostname === 'app.slack.com' && url.pathname.startsWith('/client/');
    const sameSite = url.origin === here.origin || ['slack.com', 'app.slack.com'].includes(url.hostname);
    if (!webClient && !(sameSite && url.searchParams.has('skip_today'))) return;

    const inPanel = link.closest(panel);
    const labeled = browserLabel.test(link.textContent.trim().replace(/\s+/g, ' '));
    if (inPanel || labeled) return url;
  }

  let leaving = false;
  function check() {
    if (leaving) return;
    for (const link of document.querySelectorAll('a[href]')) {
      const destination = browserDestination(link);
      if (!destination) continue;
      leaving = true;
      observer.disconnect();
      // Stop any remaining loading. Retain Slack's entire URL,
      // including the message or thread and any encoded query parameters.
      window.stop();
      location.replace(destination.href);
      return;
    }
  }

  // Catch cancelable attempts even if Slack starts navigating before the
  // browser link has been parsed. Leave ordinary HTTPS and login flows alone.
  window.navigation?.addEventListener('navigate', event => {
    if (event.cancelable && /^slack(?:beta)?:/i.test(event.destination.url)) {
      event.preventDefault();
      queueMicrotask(check);
    }
  });

  const observer = new MutationObserver(check);
  observer.observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-qa']
  });
  check();
  window.addEventListener('load', () => setTimeout(() => observer.disconnect(), 8000), { once: true });
})();
