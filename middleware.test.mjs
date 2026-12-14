import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolveRedirect } from './redirects.mjs';
import {
  CASE_SLUGS,
  PROTECTED_IMAGES,
  config,
  gateToken,
  isProtectedPath,
  middleware,
  safeNext,
  sitePassword,
} from './middleware.js';

const PASSWORD = 'test-password-not-real';

function restoreEnv(value) {
  if (value === undefined) delete process.env.SITE_PASSWORD;
  else process.env.SITE_PASSWORD = value;
}

test.afterEach(() => {
  delete process.env.SITE_PASSWORD;
  delete process.env.VERCEL;
});

function patternMatches(pattern, pathname) {
  const wildcard = pattern.endsWith('/:path*') ? '/:path*' : null;
  if (wildcard) {
    const base = pattern.slice(0, -wildcard.length);
    return pathname === base || pathname.startsWith(`${base}/`);
  }
  return pattern === pathname;
}

function matchedByConfig(pathname) {
  return config.matcher.some((pattern) => patternMatches(pattern, pathname));
}

test('matcher covers every case study and case-only image, and not public files', () => {
  for (const slug of CASE_SLUGS) {
    for (const path of [`/case-${slug}`, `/case-${slug}/`, `/case-${slug}/index.html`]) {
      assert.equal(isProtectedPath(path), true, path);
      assert.equal(matchedByConfig(path), true, path);
    }
  }
  for (const image of PROTECTED_IMAGES) {
    assert.equal(isProtectedPath(image), true, image);
    assert.equal(matchedByConfig(image), true, image);
  }

  const popeyesProjects = [
    '/popeyes/app-audit',
    '/popeyes/app-audit/',
    '/popeyes/app-audit/index.html',
    '/popeyes/turkeys',
    '/popeyes/turkeys/',
    '/popeyes/future-project/',
    '/images/popeyes/turkeys/hero.webp',
    '/images/popeyes/future/shot.webp',
  ];
  for (const path of popeyesProjects) {
    assert.equal(isProtectedPath(path), true, path);
    assert.equal(matchedByConfig(path), true, path);
  }

  const publicPaths = [
    '/',
    '/index.html',
    '/about/',
    '/about/index.html',
    '/contact/',
    '/contact/index.html',
    '/css/tokens.css',
    '/css/home.css',
    '/css/case.css',
    '/css/about.css',
    '/css/contact.css',
    '/js/motion.js',
    '/images/covers/aviprep-cover.png',
    '/images/covers/amway-cover.png',
    '/images/covers/barkrz-cover.png',
    '/images/covers/ezlogbook-cover.png',
    '/images/covers/jomalone-cover-cropped.png',
    '/images/covers/lamer-cover.png',
    '/images/covers/mac-cover.png',
    '/images/case-rivet/rivet-thumb.png',
    '/images/covers/popeyes-cover.png',
    '/images/covers/popeyes-turkeys-cover.webp',
    '/images/covers/popeyes-account.webp',
    '/case-popeyes/',
    '/case-popeyes-turkeys/',
  ];
  for (const path of publicPaths) {
    assert.equal(isProtectedPath(path), false, path);
    assert.equal(matchedByConfig(path), false, path);
  }

  for (const path of ['/popeyes', '/popeyes/', '/popeyes/index.html']) {
    assert.equal(isProtectedPath(path), false, path);
  }
});

test('case study copy no longer says online ordering', () => {
  const about = readFileSync(new URL('./about/index.html', import.meta.url), 'utf8');
  const home = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.match(about, /<dt>Company<\/dt><dd>Popeyes<\/dd>/);
  assert.match(about, /<dt>Scope<\/dt><dd>B2B Digital Experience<\/dd>/);
  assert.match(about, /Designing Popeyes' B2B digital experience as a Senior Product Designer through INSPYR Solutions\./);
  assert.match(about, /designing Popeyes' B2B digital experience\./);
  assert.doesNotMatch(about, /online ordering/);
  assert.match(about, /Senior Product Designer at INSPYR Solutions/);
  assert.match(home, /Popeyes · B2B Digital Experience · Jun 2026 – Present/);
  assert.doesNotMatch(home, /online ordering/);
  assert.match(home, /Senior product designer at INSPYR Solutions/);
  assert.match(home, /href="\/case-aviprep\/"/);
});

test('cookie is an HMAC, not the password', async () => {
  const token = await gateToken(PASSWORD);
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(token.includes(PASSWORD), false);
  assert.notEqual(await gateToken('other-password'), token);
});

test('GET case study without a cookie returns the password page and not the study', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const response = await middleware(new Request('https://www.heloisaromao.com/case-aviprep/', {
    headers: { accept: 'text/html' },
  }));
  const body = await response.text();
  assert.equal(response.status, 401);
  assert.match(body, /This case study is protected\. Enter the password to view\./);
  assert.match(body, /name="password"/);
  assert.match(body, /href="\/css\/tokens\.css"/);
  assert.equal(body.includes('AviPrep needed a product'), false);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('wrong password shows a gentle error and does not set a cookie', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const response = await middleware(new Request('https://www.heloisaromao.com/case-mac/', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html' },
    body: new URLSearchParams({ password: 'nope', next: '/case-mac/' }),
  }));
  const body = await response.text();
  assert.equal(response.status, 401);
  assert.match(body, /That password doesn&#39;t match\. Try again\./);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('correct password sets an HttpOnly cookie and redirects back', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const response = await middleware(new Request('https://www.heloisaromao.com/case-lamer/?ref=home', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: PASSWORD, next: '/case-lamer/?ref=home' }),
  }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/case-lamer/?ref=home');
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, new RegExp(`^case_access=${await gateToken(PASSWORD)};`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, new RegExp(`Max-Age=${60 * 60 * 24 * 30}`));
  assert.equal(cookie.includes(PASSWORD), false);

  const allowed = await middleware(new Request('https://www.heloisaromao.com/case-lamer/?ref=home', {
    headers: { cookie: `case_access=${await gateToken(PASSWORD)}`, accept: 'text/html' },
  }));
  assert.equal(allowed.headers.get('x-middleware-next'), '1');
  assert.equal(allowed.headers.get('cache-control'), 'private, no-store');
});

test('a plaintext password cookie is rejected', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const response = await middleware(new Request('https://www.heloisaromao.com/case-rivet/', {
    headers: { cookie: `case_access=${PASSWORD}`, accept: 'text/html' },
  }));
  assert.equal(response.status, 401);
});

test('missing SITE_PASSWORD stays locked even with a guessed cookie', async () => {
  const token = await gateToken(PASSWORD);
  const response = await middleware(new Request('https://www.heloisaromao.com/case-barkrz/', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'text/html',
      cookie: `case_access=${token}`,
    },
    body: new URLSearchParams({ password: PASSWORD, next: '/case-barkrz/' }),
  }));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(sitePassword(), '');
});

test('blank SITE_PASSWORD stays locked', async () => {
  process.env.SITE_PASSWORD = '   ';
  const response = await middleware(new Request('http://127.0.0.1/case-ezlogbook/', {
    headers: { accept: 'text/html' },
  }));
  assert.equal(response.status, 401);
});

test('open redirects are ignored', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  for (const next of ['https://evil.example/case-mac/', '//evil.example/case-mac/', '/index.html', '/\\evil']) {
    const response = await middleware(new Request('https://www.heloisaromao.com/case-mac/', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: PASSWORD, next }),
    }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/case-mac/', next);
  }
  assert.equal(safeNext('/case-jomalone/', '/case-mac/'), '/case-jomalone/');
});

test('case-only images are locked and the homepage thumbnail is not', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const image = await middleware(new Request('https://www.heloisaromao.com/images/case-rivet/rivet-button.png', {
    headers: { accept: 'image/png' },
  }));
  assert.equal(image.status, 401);
  assert.equal(await image.text(), 'This file is protected.');

  const thumb = await middleware(new Request('https://www.heloisaromao.com/images/case-rivet/rivet-thumb.png', {
    headers: { accept: 'image/png' },
  }));
  assert.equal(thumb.headers.get('x-middleware-next'), '1');

  const cover = await middleware(new Request('https://www.heloisaromao.com/images/covers/aviprep-cover.png'));
  assert.equal(cover.headers.get('x-middleware-next'), '1');
});

test('public pages pass through with no password configured', async () => {
  for (const path of ['/', '/about/', '/contact/', '/css/tokens.css', '/js/motion.js']) {
    const response = await middleware(new Request(`https://www.heloisaromao.com${path}`));
    assert.equal(response.headers.get('x-middleware-next'), '1', path);
  }
});

test('paths that resolve to a case study stay locked', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  for (const path of [
    '/css/../case-amway/index.html',
    '/case-amway/%2e%2e/case-amway/index.html',
    '/case-amway/./index.html',
  ]) {
    const response = await middleware(new Request(`https://www.heloisaromao.com${path}`, {
      headers: { accept: 'text/html' },
    }));
    assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('x-middleware-next'), null, path);
  }
});

test('homepage links to the Popeyes hub and the other case studies', () => {
  const home = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const hub = readFileSync(new URL('./popeyes/index.html', import.meta.url), 'utf8');
  assert.match(home, /href="\/popeyes\/"/);
  assert.doesNotMatch(home, /href="\/case-popeyes/);
  assert.match(home, /B2B Digital Experience · 3 projects/);
  for (const slug of CASE_SLUGS) {
    assert.match(home, new RegExp(`href="/case-${slug}/"`));
  }
  assert.match(hub, /href="\/popeyes\/app-audit\/"/);
  assert.match(hub, /href="\/popeyes\/turkeys\/"/);
  assert.match(hub, /href="\/popeyes\/item-unavailable\/"/);
  assert.match(hub, /3 projects/);
  const item = readFileSync(new URL('./popeyes/item-unavailable/index.html', import.meta.url), 'utf8');
  assert.match(item, /Prototype \+ unmoderated usability &amp; preference testing \(UserTesting\)\./);
  assert.doesNotMatch(item, /figma\.com|usertesting\.com\/|\/P[0-9]|participant P/i);
  assert.equal(isProtectedPath('/popeyes/item-unavailable/'), true);
  assert.equal(isProtectedPath('/images/popeyes/item-unavailable/variant-a.webp'), true);
  assert.equal(isProtectedPath('/images/covers/popeyes-item-unavailable.webp'), false);
  assert.match(hub, /Senior Product Designer on Popeyes' B2B Digital Experience through INSPYR Solutions, Jun 2026 – Present\./);
  assert.match(hub, /href="\/#work"/);
});

test('old Popeyes URLs redirect to the hub projects', () => {
  const redirects = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')).redirects;
  assert.equal(resolveRedirect('/case-popeyes', redirects).location, '/popeyes/app-audit/');
  assert.equal(resolveRedirect('/case-popeyes/', redirects).location, '/popeyes/app-audit/');
  assert.equal(resolveRedirect('/case-popeyes/index.html', redirects).location, '/popeyes/app-audit/index.html');
  assert.equal(resolveRedirect('/case-popeyes-turkeys/', redirects).location, '/popeyes/turkeys/');
  assert.equal(resolveRedirect('/case-popeyes-turkeys', redirects).location, '/popeyes/turkeys/');
  assert.equal(
    resolveRedirect('/images/case-popeyes/rec-item.png', redirects).location,
    '/images/popeyes/app-audit/rec-item.png',
  );
  assert.equal(
    resolveRedirect('/images/case-popeyes-turkeys/hero.webp', redirects).location,
    '/images/popeyes/turkeys/hero.webp',
  );
  assert.equal(resolveRedirect('/case-aviprep/', redirects), null);
  assert.equal(resolveRedirect('/popeyes/', redirects), null);
});

test('the Popeyes hub is public and a project page is locked', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const hub = await middleware(new Request('https://www.heloisaromao.com/popeyes/', {
    headers: { accept: 'text/html' },
  }));
  assert.equal(hub.headers.get('x-middleware-next'), '1');

  const project = await middleware(new Request('https://www.heloisaromao.com/popeyes/turkeys/', {
    headers: { accept: 'text/html' },
  }));
  assert.equal(project.status, 401);
  const body = await project.text();
  assert.match(body, /This case study is protected\. Enter the password to view\./);

  const signedIn = await middleware(new Request('https://www.heloisaromao.com/popeyes/app-audit/', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: PASSWORD, next: '/popeyes/app-audit/' }),
  }));
  assert.equal(signedIn.status, 303);
  assert.equal(signedIn.headers.get('location'), '/popeyes/app-audit/');
  const cookie = signedIn.headers.get('set-cookie');
  const opened = await middleware(new Request('https://www.heloisaromao.com/popeyes/turkeys/', {
    headers: { cookie, accept: 'text/html' },
  }));
  assert.equal(opened.headers.get('x-middleware-next'), '1');
});

test('http requests omit the Secure flag so local preview can store the cookie', async () => {
  process.env.SITE_PASSWORD = PASSWORD;
  const response = await middleware(new Request('http://127.0.0.1:8090/case-aviprep/', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ password: PASSWORD, next: '/case-aviprep/' }),
  }));
  const cookie = response.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.equal(cookie.includes('Secure'), false);
  restoreEnv(undefined);
});
