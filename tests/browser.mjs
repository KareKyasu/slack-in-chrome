import { test, after } from 'node:test';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const folder = fileURLToPath(new URL('../', import.meta.url));
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  serviceWorkers: 'block',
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
        '/help?skip_today=1',
        '/signout?skip_today=1',
        '/archives/COTHER?skip_today=1',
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
after(() => ctx.close());
const home = 'https://app.slack.com/client/T01234567';
const label = 'このリンクをブラウザで開く';
const ssb = 'https://acme.slack.com/ssb/redirect?example=1';
cases.push(
  ['messages', base.replace('/archives/', '/messages/'), panel + anchor(target), target],
  ['home first', base, panel + anchor(home, 'Home') + anchor(target), target],
  ['hidden first', base, panel + '<div hidden>' + anchor(home) + '</div>' + anchor(target), target],
  ['ignore help', base, panel + anchor('/help?skip_today=1', 'Help') + anchor(target), target],
  [
    'matching post first',
    base,
    panel + anchor(target) + anchor(target.replace('p178', 'p179')),
    target,
  ],
  [
    'matching post last',
    base,
    panel + anchor(target.replace('p178', 'p179')) + anchor(target),
    target,
  ],
  [
    'timestamp form',
    base,
    panel +
      anchor(target.replace('p178', 'p179')) +
      anchor(target.replace('p1782570000111222', '1782570000.111222')),
    target.replace('p1782570000111222', '1782570000.111222'),
  ],
  [
    'matching channel',
    base,
    panel + anchor(target.replace('C01234567', 'COTHER')) + anchor(target.replace('p178', 'p179')),
    target.replace('p178', 'p179'),
  ],
  [
    'same priority picks first',
    ssb,
    panel + anchor(target) + anchor(target.replace('p178', 'p179')),
    target,
  ],
  [
    'same priority reversed',
    ssb,
    panel + anchor(target.replace('p178', 'p179')) + anchor(target),
    target.replace('p178', 'p179'),
  ],
  [
    'same path skip',
    base,
    panel + anchor(home) + anchor('?skip_today=1', 'Autre'),
    base + '?skip_today=1',
  ],
  [
    'hidden exact post ignored',
    base,
    panel + '<div hidden>' + anchor(target) + '</div>' + anchor(target.replace('p178', 'p179')),
    target.replace('p178', 'p179'),
  ],

  ['duplicate destination', base, panel + anchor(target) + anchor(target), target],
  ['partial label', base, anchor(target, 'ヘルプ：' + label + '方法')],
  ['unrelated home', base, panel + anchor(home, 'Home')],
  [
    'text changed',
    base,
    anchor(target, 'pending') +
      '<script>setTimeout(()=>document.querySelector("a").firstChild.data="' +
      label +
      '",20)</script>',
    target,
  ],
  ['localized panel', base, panel + anchor(target, 'Im Browser öffnen'), target],
  ['hidden link', base, panel + '<div style="display:none">' + anchor(target) + '</div>'],
  ['prefix is not a route', 'https://slack.com/app_redirect_other', panel + anchor(target)],
);

// Every request is fulfilled locally. The page's navigation listener is a
// final safety net, so a regression never opens an installed desktop app.
async function fixture(t, src, html, landing = '<h1>landed</h1>') {
  const page = await ctx.newPage();
  t.after(() => page.close());
  const launches = [],
    errors = [],
    documents = [];
  page.on('console', (m) => {
    if (['BLOCKED', 'LAUNCH'].includes(m.text())) launches.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(3500);
  await page.route('**/*', (route) => {
    const request = route.request();
    if (!request.isNavigationRequest()) return route.fulfill({ status: 204 });
    const u = request.url();
    documents.push(u);
    const body =
      documents.length > 5 ? '<h1>cutoff</h1>' : u === src.split('#')[0] ? html : landing;
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><body>' + body + '<div id="ready"></div></body>',
    });
  });
  await page.goto(src, { waitUntil: 'commit' });
  return { page, launches, errors, documents };
}

async function settled(page) {
  await page.waitForLoadState('load');
  await page.locator('#ready').waitFor({ state: 'attached' });
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

for (const [name, src, html, dst] of cases) {
  test(name, async (t) => {
    const { page, launches, errors, documents } = await fixture(t, src, html);
    if (dst) await page.waitForFunction((url) => location.href === url, dst);
    await settled(page);
    assert.equal(page.url(), dst || src);
    assert.deepEqual(launches, html.includes(launch) ? ['BLOCKED'] : []);
    assert.deepEqual(errors, []);
    assert.deepEqual(
      documents,
      [src, ...(dst ? [dst] : [])].map((u) => u.split('#')[0]),
    );
  });
}

const guard = launch.slice(0, launch.indexOf('location.href')) + '</script>';
test('explicit desktop link', async (t) => {
  const { page, launches } = await fixture(
    t,
    base,
    guard + anchor('slack://open?team=TTEST', 'Open Slack'),
  );
  await page.locator('a').click();
  await settled(page);
  assert.deepEqual(launches, ['LAUNCH']);
});
for (const auth of ['slack://TTEST/magic-login/placeholder', 'slack://signin?team=TTEST']) {
  test('preserve ' + auth, async (t) => {
    const { page, launches } = await fixture(
      t,
      ssb,
      launch.replace('slack://open?team=TTEST', auth),
    );
    await settled(page);
    assert.deepEqual(launches, ['LAUNCH']);
  });
}
test('web client returns to the same handoff', async (t) => {
  const { page, documents, launches } = await fixture(
    t,
    base,
    panel + anchor(target) + launch,
    '<script>location.replace(' + JSON.stringify(base) + ')</script>',
  );
  await page.waitForFunction(
    () =>
      location.pathname.startsWith('/archives/') &&
      document.querySelector('#ready') &&
      performance.getEntriesByType('navigation')[0].type === 'navigate' &&
      document.referrer.includes('app.slack.com'),
  );
  await settled(page);
  assert.equal(page.url(), base);
  assert.equal(documents.length, 3);
  assert(!launches.includes('LAUNCH'));
});
test('late browser choice and automatic launch after timeout', async (t) => {
  const late = await fixture(t, base, '<div></div>');
  const empty = await fixture(t, base, launch);
  await Promise.all([settled(late.page), settled(empty.page)]);
  await new Promise((resolve) => setTimeout(resolve, 8500));
  await late.page.evaluate(
    (html) => (document.querySelector('div').innerHTML = html),
    panel + anchor(target),
  );
  await late.page.waitForURL(target);
  await new Promise((resolve) => setTimeout(resolve, 7000));
  assert.deepEqual(empty.launches, ['BLOCKED']); // Never replay a canceled URL.
  await empty.page.evaluate(() => {
    location.href = 'slack://open?team=TTEST';
  });
  await settled(empty.page);
  assert.deepEqual(empty.launches, ['BLOCKED', 'LAUNCH']);
});

test('two distinct posts in the same tab', async (t) => {
  const second = base.replace('p178', 'p179');
  const nextTarget = target.replace('p178', 'p179');
  const { page } = await fixture(t, base, panel + anchor(target));
  await page.waitForURL(target);
  await page.route(second, (r) =>
    r.fulfill({ contentType: 'text/html; charset=utf-8', body: panel + anchor(nextTarget) }),
  );
  await page.goto(second, { waitUntil: 'commit' });
  await page.waitForURL(nextTarget);
});
test('explicit JS-driven button', async (t) => {
  const { page, launches } = await fixture(
    t,
    base,
    guard + `<button onclick="location.href='slack://open?team=TTEST'">Open Slack</button>`,
  );
  await page.locator('button').click();
  await settled(page);
  assert.deepEqual(launches, ['LAUNCH']);
});

test('guard stores only a digest and timestamp, and reload can retry', async (t) => {
  const { page, documents } = await fixture(
    t,
    base,
    panel + anchor(target),
    '<script>location.replace(' + JSON.stringify(base) + ')</script>',
  );
  await page.waitForFunction(
    () => document.referrer.includes('app.slack.com') && !!document.querySelector('#ready'),
  );
  await settled(page);
  const stored = await page.evaluate(() => Object.values(sessionStorage));
  assert.equal(stored.length, 1);
  assert.match(stored[0], /^[A-Za-z0-9+/]{43}=:\d{13}$/);
  await page.route(target.split('#')[0], (r) =>
    r.fulfill({ contentType: 'text/html', body: '<h1>Success</h1>' }),
  );
  await page.reload({ waitUntil: 'commit' });
  await page.waitForURL(target);
  assert.equal(documents.filter((url) => url === base).length, 3);
});

test('redirect with document cookies disabled', async (t) => {
  const page = await ctx.newPage();
  t.after(() => page.close());
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setDocumentCookieDisabled', { disabled: true });
  await page.route('**/*', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: route.request().url() === base ? panel + anchor(target) : 'landed',
    }),
  );
  await page.goto(base, { waitUntil: 'commit' });
  await page.waitForURL(target);
});

test('nested frames do not control the top-level browser choice', async (t) => {
  const { page } = await fixture(
    t,
    base,
    '<iframe srcdoc="' + (panel + anchor(target)).replaceAll('"', '&quot;') + '"></iframe>',
  );
  await settled(page);
  assert.equal(page.url(), base);
  assert.equal(page.frames()[1].url(), 'about:srcdoc');
});

test('localized Slack browser handoff', async (t) => {
  const dest = 'https://slack.com/ssb/redirect?skip_today=1&example=test';
  const { page } = await fixture(t, base, panel + anchor(dest, 'Ouvrir dans le navigateur'));
  await page.waitForURL(dest);
});

const reply = base.replace('p178', 'p179') + '?thread_ts=1782570000.111222&cid=C01234567';
const sender = '<span data-qa="message_sender"><button>Alex</button></span>';
const time = (url) => '<a class="c-link c-timestamp" href="' + url + '">昨日 18:32</a>';
const message = (url) => '<div data-qa="message_content">' + sender + ' ' + time(url) + '<br>text</div>';
const copy = 'button.slack-in-chrome-copy';

test('always visible between name and timestamp, copies only the selected permalink', async (t) => {
  const { page, errors } = await fixture(t, home, message(base) + message(reply));
  await settled(page);
  const buttons = page.locator(copy);
  assert.equal(await buttons.count(), 2);
  assert.equal(await page.locator('[data-qa="message_sender"] + ' + copy + ' + a.c-timestamp').count(), 2);
  assert(await buttons.first().isVisible());
  await page.evaluate(() => {
    document.body.addEventListener('click', () => document.body.dataset.clicked = 'yes');
  });
  await buttons.first().click();
  await page.getByRole('button', { name: 'リンクをコピーしました' }).waitFor();
  // Exercise the click with normal Chrome permissions before enabling test readback.
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
  t.after(() => ctx.clearPermissions());
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), base);
  await buttons.last().press('Enter');
  await page.locator(copy + '[data-state="success"]').nth(1).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), reply);
  assert.equal(await page.locator('body').getAttribute('data-clicked'), null);
  assert.equal(page.url(), home);
  await page.locator(copy + '[data-state="success"]').first().waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'リンクをコピー', exact: true }).count(), 2);
  assert.deepEqual(errors, []);
});

test('late, re-rendered and recycled Slack rows keep one up-to-date button', async (t) => {
  const { page } = await fixture(t, home, '<main></main>');
  await settled(page);
  await page.locator('main').evaluate((el, html) => el.innerHTML = html, '<div>' + message(base) + '</div>');
  const button = page.locator(copy);
  await button.waitFor();
  const link = page.locator('a.c-timestamp');
  await link.evaluate((a, url) => a.href = url, reply);
  await button.click();
  await page.locator(copy + '[data-state="success"]').waitFor();
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: home });
  t.after(() => ctx.clearPermissions());
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), reply);
  await link.evaluate((a) => a.removeAttribute('href'));
  await button.waitFor({ state: 'detached' });
  await link.evaluate((a, url) => a.href = url, base);
  await button.waitFor();
  await page.locator('[data-qa="message_content"]').evaluate((el, html) => el.innerHTML = html, sender + time(reply));
  await button.waitFor();
  assert.equal(await button.count(), 1);
  await page.locator('[data-qa="message_sender"]').evaluate((el) => el.remove());
  await button.waitFor({ state: 'detached' });
});

test('skip body links, compact timestamps without names and non-message URLs', async (t) => {
  const { page } = await fixture(t, home,
    '<div data-qa="message_content">' + sender + anchor(base) + '</div>' +
    '<div class="c-message_kit__gutter__left">' + time(reply) + '</div>' +
    '<div data-qa="message_content">' + time(base) + '</div>' +
    message(base.replace('.com/', '.com.example.org/')) + message(home) +
    message(base.replace('https:', 'http:')) + message('javascript:void(0)') +
    message(base.split('/p')[0]) + message(base)
  );
  await settled(page);
  assert.equal(await page.locator(copy).count(), 1);
  assert.equal(await page.locator(copy + ' + a').getAttribute('href'), base);
});

test('copy buttons are limited to the web client', async (t) => {
  for (const url of [base, home.replace('app.slack.com', 'example.org')]) {
    const { page } = await fixture(t, url, message(base));
    await settled(page);
    assert.equal(await page.locator(copy).count(), 0);
  }
});

test('denied clipboard access shows an error and restores the button', async (t) => {
  const { page } = await fixture(t, home, message(base));
  await settled(page);
  // With only read permission granted, Chromium denies writes.
  await ctx.grantPermissions(['clipboard-read'], { origin: home });
  t.after(() => ctx.clearPermissions());
  await page.locator(copy).click();
  await page.getByRole('button', { name: /コピーできませんでした/ }).waitFor();
  await page.getByRole('button', { name: 'リンクをコピー', exact: true }).waitFor();
  assert.equal(page.url(), home);
});
