(() => {
  'use strict';

  const here = new URL(location.href);
  const route = /^\/(?:archives\/|messages\/|(?:ssb\/redirect|app_redirect)(?:\/|$))/;
  if (here.port || !route.test(here.pathname) || here.searchParams.has('skip_today')) return;

  const panel = '[data-qa="ssb_redirect_loading_page"]';
  const label =
    /^(?:このリンクをブラウザー?で開く|open (?:this |the )?link in (?:your |a |the )?browser)$/i;
  const channel = /^\/(?:archives|messages)\/([CDG][A-Z0-9]+)(?:\/|$)/.exec(here.pathname)?.[1];

  // Keep at most one digest and timestamp per tab and origin. Comparing the
  // source avoids suppressing a second, different permalink in a quick sequence.
  const stamp = 'slack-in-chrome:last-handoff';
  let fingerprint;
  let finished = false;
  async function prepareGuard() {
    try {
      const bytes = new TextEncoder().encode(here.pathname + here.search);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      fingerprint = btoa(String.fromCharCode(...new Uint8Array(hash)));
      const [prior, time] = (sessionStorage.getItem(stamp) || '').split(':');
      const age = Date.now() - Number(time);
      if (
        prior === fingerprint &&
        age >= 0 &&
        age < 4000 &&
        performance.getEntriesByType('navigation')[0]?.type !== 'reload'
      ) {
        finished = true;
        observer.disconnect();
      }
    } catch {
      // Browsing with site storage disabled still supports the normal handoff.
      fingerprint = null;
    }
    check();
  }

  function candidate(link) {
    let url;
    try {
      url = new URL(link.href);
    } catch {
      return;
    }
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
    const skip = url.searchParams.has('skip_today');
    const web = url.hostname === 'app.slack.com' && url.pathname.startsWith('/client/');
    const samePath = url.origin === here.origin && url.pathname === here.pathname;
    const handoff =
      (url.origin === here.origin || url.hostname === 'slack.com') &&
      /^\/ssb\/redirect\/?$/.test(url.pathname);
    if (!web && !(skip && (samePath || handoff))) return;

    const named = label.test(link.textContent.trim().replace(/\s+/g, ' '));
    const inPanel = link.closest(panel);
    // Unknown languages need Slack's panel AND a destination-specific signal.
    const matchesChannel = web && channel && url.pathname.split('/').includes(channel);
    if (!named && !(inPanel && (skip || matchesChannel))) return;
    if (
      link.closest('[hidden], [aria-hidden="true"], [inert]') ||
      !link.getClientRects().length ||
      getComputedStyle(link).visibility !== 'visible'
    )
      return;
    return { href: url.href, priority: named ? (inPanel ? 3 : 2) : 1 };
  }

  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const observer = new MutationObserver(check);
  const timeout = setTimeout(stop, 15000);
  function stop() {
    observer.disconnect();
    clearTimeout(timeout);
    lifetime.abort();
  }

  function check() {
    if (
      finished ||
      fingerprint === undefined ||
      lifetime.signal.aborted ||
      document.readyState === 'loading'
    )
      return;
    let best = 0;
    const choices = new Set();
    for (const link of document.querySelectorAll('a[href]')) {
      const result = candidate(link);
      if (!result || result.priority < best) continue;
      if (result.priority > best) choices.clear();
      best = result.priority;
      choices.add(result.href);
    }
    if (choices.size !== 1) return;
    finished = true;
    try {
      if (fingerprint) sessionStorage.setItem(stamp, fingerprint + ':' + Date.now());
    } catch {
      // The browser may deny site storage.
    }
    observer.disconnect();
    location.replace(choices.values().next().value);
  }

  function onNavigate(event) {
    if (!event.cancelable || !/^slack(?:beta)?:/i.test(event.destination.url)) return;
    const target = new URL(event.destination.url);
    const auth = /(?:^|\/)(?:magic-login|login|sign-in|signin|sso|oauth|auth)(?:\/|$)/i;
    if (event.userInitiated || auth.test(target.hostname + target.pathname)) {
      stop();
      return;
    }
    event.preventDefault();
  }

  window.navigation?.addEventListener('navigate', onNavigate, options);
  // Do not override an explicit user choice, including JS-driven buttons.
  document.addEventListener(
    'click',
    (event) => {
      if (event.isTrusted && event.target.closest?.('a,button,[role="button"]')) stop();
    },
    { ...options, capture: true },
  );
  window.addEventListener('pagehide', stop, options);
  document.addEventListener('DOMContentLoaded', check, options);
  window.addEventListener('load', check, options);
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['href', 'data-qa', 'hidden', 'aria-hidden', 'inert', 'class', 'style'],
  });
  prepareGuard();
})();
