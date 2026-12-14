import { next } from '@vercel/functions/middleware';

const COOKIE_NAME = 'case_access';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
const TOKEN_MESSAGE = 'heloisa-portfolio-case-access-v1';

export const CASE_SLUGS = Object.freeze([
  'amway',
  'aviprep',
  'barkrz',
  'ezlogbook',
  'jomalone',
  'lamer',
  'mac',
  'popeyes',
  'popeyes-turkeys',
  'rivet',
]);

export const PROTECTED_IMAGES = Object.freeze([
  '/images/covers/rivet-cover.png',
  '/images/case-rivet/rivet-button.png',
  '/images/case-rivet/rivet-foundations.png',
  '/images/case-rivet/rivet-icon.png',
  '/images/case-rivet/rivet-logo-dark.png',
  '/images/case-rivet/rivet-logo-light.png',
  '/images/case-rivet/rivet-modal.png',
  '/images/case-popeyes/rec-color.png',
  '/images/case-popeyes/rec-delivery.png',
  '/images/case-popeyes/rec-item.png',
  '/images/case-popeyes/rec-pickup.png',
  '/images/case-popeyes/rec-rewards.png',
  '/images/case-popeyes/rec-signup.png',
  '/images/case-popeyes-turkeys/before.webp',
  '/images/case-popeyes-turkeys/faq.webp',
  '/images/case-popeyes-turkeys/footer.webp',
  '/images/case-popeyes-turkeys/gobble.webp',
  '/images/case-popeyes-turkeys/hero.webp',
  '/images/case-popeyes-turkeys/map.webp',
  '/images/case-popeyes-turkeys/phone-gobble.webp',
  '/images/case-popeyes-turkeys/phone-reviews.webp',
  '/images/case-popeyes-turkeys/phone-video.webp',
  '/images/case-popeyes-turkeys/reviews.webp',
  '/images/case-popeyes-turkeys/thawing.webp',
  '/images/case-popeyes-turkeys/video.webp',
]);

const PROTECTED_IMAGE_SET = new Set(PROTECTED_IMAGES);

// Literal matcher so Vercel can read it at build time. Keep it in sync with
// CASE_SLUGS and PROTECTED_IMAGES (middleware.test.mjs checks that).
export const config = {
  matcher: [
    '/case-amway',
    '/case-amway/:path*',
    '/case-aviprep',
    '/case-aviprep/:path*',
    '/case-barkrz',
    '/case-barkrz/:path*',
    '/case-ezlogbook',
    '/case-ezlogbook/:path*',
    '/case-jomalone',
    '/case-jomalone/:path*',
    '/case-lamer',
    '/case-lamer/:path*',
    '/case-mac',
    '/case-mac/:path*',
    '/case-rivet',
    '/case-rivet/:path*',
    '/case-popeyes',
    '/case-popeyes/:path*',
    '/case-popeyes-turkeys',
    '/case-popeyes-turkeys/:path*',
    '/images/covers/rivet-cover.png',
    '/images/case-rivet/rivet-button.png',
    '/images/case-rivet/rivet-foundations.png',
    '/images/case-rivet/rivet-icon.png',
    '/images/case-rivet/rivet-logo-dark.png',
    '/images/case-rivet/rivet-logo-light.png',
    '/images/case-rivet/rivet-modal.png',
    '/images/case-popeyes/rec-color.png',
    '/images/case-popeyes/rec-delivery.png',
    '/images/case-popeyes/rec-item.png',
    '/images/case-popeyes/rec-pickup.png',
    '/images/case-popeyes/rec-rewards.png',
    '/images/case-popeyes/rec-signup.png',
    '/images/case-popeyes-turkeys/:path*',
  ],
};

export function sitePassword() {
  const value = process.env.SITE_PASSWORD;
  if (typeof value !== 'string') return '';
  return value.trim();
}

export function normalizePathname(pathname) {
  if (typeof pathname !== 'string' || pathname.includes('\\') || pathname.includes('\0')) return '';
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return '';
  }
  if (!path.startsWith('/') || path.startsWith('//')) return '';
  const parts = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') return '';
    parts.push(part);
  }
  return `/${parts.join('/')}`;
}

export function isProtectedPath(pathname) {
  const path = normalizePathname(pathname);
  if (!path) return false;
  if (PROTECTED_IMAGE_SET.has(path)) return true;
  const match = path.match(/^\/case-([a-z0-9-]+)(?:\/(.*))?$/);
  if (!match) return false;
  return CASE_SLUGS.includes(match[1]);
}

export async function gateToken(password) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(TOKEN_MESSAGE),
  );
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  const length = Math.max(left.length, right.length);
  let mismatch = left.length === right.length ? 0 : 1;
  for (let i = 0; i < length; i += 1) {
    mismatch |= (left[i] || 0) ^ (right[i] || 0);
  }
  return mismatch === 0;
}

function readCookie(header, name) {
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

function requestIsHttps(request) {
  if (process.env.VERCEL) return true;
  if (new URL(request.url).protocol === 'https:') return true;
  return request.headers.get('x-forwarded-proto') === 'https';
}

function cookieHeader(token, request) {
  const parts = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    `Max-Age=${COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (requestIsHttps(request)) parts.push('Secure');
  return parts.join('; ');
}

export function safeNext(raw, fallbackPath) {
  if (typeof raw !== 'string') return fallbackPath;
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000\r\n]/.test(value)) {
    return fallbackPath;
  }
  let url;
  try {
    url = new URL(value, 'https://gate.invalid');
  } catch {
    return fallbackPath;
  }
  if (url.origin !== 'https://gate.invalid') return fallbackPath;
  if (!isProtectedPath(url.pathname)) return fallbackPath;
  return `${url.pathname}${url.search}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wantsHtml(request) {
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/html');
}

function isProtectedImage(pathname) {
  return PROTECTED_IMAGE_SET.has(normalizePathname(pathname));
}

function isTraversal(pathname) {
  const lower = String(pathname).toLowerCase();
  return lower.includes('..')
    || lower.includes('%2e%2e')
    || lower.includes('\\')
    || lower.includes('%5c')
    || lower.includes('\0')
    || lower.includes('%00');
}

function passwordPage({ error, action, nextPath }) {
  const errorHtml = error
    ? '<p class="gate-error" role="alert">That password doesn&#39;t match. Try again.</p>'
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>Protected case study | Heloisa Romao</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..600&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/tokens.css">
<link rel="stylesheet" href="/css/contact.css">
<style>
  .gate { padding: clamp(72px, 12vw, 140px) 0 clamp(80px, 14vw, 160px); }
  .gate .lede { margin-top: 16px; }
  .gate-form { max-width: 420px; margin-top: 28px; }
  .gate-error { color: var(--clay-deep); font-size: 0.95rem; margin: 0 0 12px; max-width: none; }
</style>
</head>
<body>
<nav class="site-nav">
  <div class="wrap">
    <a href="/" class="nav-mark">Heloisa Romao<span>.</span></a>
    <div class="nav-links">
      <a href="/#work">Work</a>
      <a href="/about/">About</a>
      <a href="/contact/">Contact</a>
    </div>
  </div>
</nav>
<main class="gate">
  <div class="wrap">
    <p class="label">Case study</p>
    <p class="lede">This case study is protected. Enter the password to view.</p>
    <form class="contact-form gate-form" method="post" action="${escapeHtml(action)}">
      ${errorHtml}
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required autofocus>
      <input type="hidden" name="next" value="${escapeHtml(nextPath)}">
      <button type="submit" class="btn primary" style="margin-top:18px;">View case study <span class="arrow">→</span></button>
    </form>
  </div>
</main>
</body>
</html>`;
}

function htmlHeaders() {
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  };
}

function lockedPage(request, error, nextOverride) {
  const url = new URL(request.url);
  const fallback = `${url.pathname}${url.search}`;
  const nextPath = safeNext(nextOverride || fallback, fallback);
  const body = passwordPage({
    error,
    action: url.pathname,
    nextPath,
  });
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 401,
    headers: htmlHeaders(),
  });
}

function lockedAsset() {
  return new Response('This file is protected.', {
    status: 401,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function hasValidCookie(request, password) {
  if (!password) return false;
  const presented = readCookie(request.headers.get('cookie'), COOKIE_NAME);
  if (!presented) return false;
  const expected = await gateToken(password);
  return timingSafeEqual(presented, expected);
}

async function handlePost(request, password) {
  const url = new URL(request.url);
  let submitted = '';
  let nextValue = '';
  try {
    const form = await request.formData();
    submitted = String(form.get('password') ?? '');
    nextValue = String(form.get('next') ?? '');
  } catch {
    submitted = '';
  }
  if (!password || submitted.length === 0 || submitted.length > 500) {
    return lockedPage(request, true, nextValue);
  }
  const actual = await gateToken(submitted);
  const expected = await gateToken(password);
  if (!timingSafeEqual(actual, expected)) {
    return lockedPage(request, true, nextValue);
  }
  const target = safeNext(nextValue, `${url.pathname}${url.search}`);
  return new Response(null, {
    status: 303,
    headers: {
      Location: target,
      'Set-Cookie': cookieHeader(expected, request),
      'Cache-Control': 'no-store',
    },
  });
}

function deny(request) {
  const url = new URL(request.url);
  if (isProtectedImage(url.pathname) && !wantsHtml(request)) return lockedAsset();
  return lockedPage(request, false);
}

export async function middleware(request) {
  const url = new URL(request.url);
  if (!isProtectedPath(url.pathname)) {
    const normalized = normalizePathname(url.pathname);
    const mentionsGate = /case-|rivet-cover|\/images\/case-rivet\//i.test(url.pathname);
    if (isTraversal(url.pathname) || (mentionsGate && !normalized)) return lockedAsset();
    return next();
  }

  const password = sitePassword();
  if (request.method === 'POST') return handlePost(request, password);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', {
      status: 405,
      headers: { 'Cache-Control': 'no-store', Allow: 'GET, HEAD, POST' },
    });
  }
  if (password && await hasValidCookie(request, password)) {
    return next({
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  }
  return deny(request);
}

export default middleware;
