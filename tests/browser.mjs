import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const folder = fileURLToPath(new URL('../', import.meta.url));
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder],
});
const base = 'https://acme.slack.com/archives/C01234567/p1782570000111222';
const target =
  'https://app.slack.com/client/T01234567/C01234567/p1782570000111222?thread_ts=1782570000.123456&cid=C01234567&test=x%2By#abc';
const panel = '<main data-qa="ssb_redirect_loading_page">';
const anchor = (url, txt = 'このリンクをブラウザで開く') => '<a href="' + url + '">' + txt + '</a>';
// Observe the cancellation before our final fail-safe cancels the URL.
const launch = `<script>
navigation.addEventListener('navigate', event => {
  if (event.destination.url.startsWith('slack:')) {
    console.log(event.defaultPrevented ? 'BLOCKED' : 'LAUNCH');
    event.preventDefault();
  }
});
location.href = 'slack://open?team=TTEST';
</script>`;
const cases = [
  ['JP', base, panel + anchor(target) + launch, target],
  ['before markup', base, launch + panel + anchor(target), target],
  [
    'delayed',
    base,
    '<div></div><script>setTimeout(()=>document.querySelector("div").innerHTML=' +
      JSON.stringify(anchor(target, 'Open this link in your browser')) +
      ',20)</script>',
    target,
  ],
  ['skip_today', base, panel + anchor('?skip_today=1', 'Autre') + launch, base + '?skip_today=1'],
  ['ssb', 'https://acme.slack.com/ssb/redirect?foo=1', panel + anchor(target) + launch, target],
  [
    'app redirect',
    'https://slack.com/app_redirect?channel=C001',
    panel + anchor(target) + launch,
    target,
  ],
  ['workspace', base.replace('acme', 'different'), panel + anchor(target) + launch, target],
  ['client excluded', target, panel + anchor(target + 'more')],
  ['wrong domain', 'https://acme.slack.com.example.com/archives/C01', panel + anchor(target)],
  ['login', 'https://acme.slack.com/signin', panel + anchor(target)],
  [
    'invalid links',
    base,
    panel +
      [
        'slack://launch',
        'javascript:void(0)',
        'http://app.slack.com/client/T',
        'https://app.slack.com@example.test/client/T?skip_today=1',
        'https://other.slack.com/client/T?skip_today=1',
        'https://app.slack.com.evil.test/client/T',
        'https://app.slack.com:8443/client/T',
        'https://app.slack.com/signout',
        'https://acme.slack.com/logout',
      ]
        .map((url) => anchor(url))
        .join(''),
  ],
  ['same url', base, panel + anchor(base + '#heading')],
  ['loop', base + '?skip_today=1', panel + anchor('?skip_today=2')],
  ['unrelated', base, anchor(target, 'Go to Slack') + anchor('?skip_today=1', 'Another link')],
  [
    'slow href',
    base,
    panel +
      '<a>このリンクをブラウザで開く</a><script>setTimeout(()=>document.querySelector("a").href=' +
      JSON.stringify(target) +
      ',30)</script>',
    target,
  ],
];
let failed = 0;
try {
  for (const [name, src, html, dst] of cases) {
    const p = await ctx.newPage(),
      logs = [],
      requests = [];
    p.on('console', (m) => logs.push(m.text()));
    p.on('pageerror', (e) => logs.push('Error: ' + e));
    await p.route('**/*', (route) => {
      const u = route.request().url();
      requests.push(u);
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body:
          '<!doctype html><body>' +
          (u === src.split('#')[0] ? html : '<h1>landed</h1>') +
          '</body>',
      });
    });
    try {
      await p.goto(src, { waitUntil: 'commit', timeout: 4000 });
      if (dst) await p.waitForFunction((url) => location.href === url, dst, { timeout: 1900 });
      else await p.waitForTimeout(140);
      assert.equal(p.url(), dst || src);
      if (html.includes(launch)) assert(logs.includes('BLOCKED'));
      assert(!logs.includes('LAUNCH'));
      assert(!logs.some((l) => l.startsWith('Error:')));
      assert.equal(requests.length, dst ? 2 : 1);
      console.log('PASS', name);
    } catch (e) {
      failed++;
      console.log('FAIL', name, e.message, requests, logs);
    }
    await p.close();
  }
} finally {
  await ctx.close();
}
process.exitCode = failed ? 1 : 0;
