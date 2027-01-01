export function resolveRedirect(pathname, redirects) {
  for (const rule of redirects) {
    const location = matchRule(rule.source, rule.destination, pathname);
    if (location) return { location, status: rule.permanent ? 308 : 307 };
  }
  return null;
}

function matchRule(source, destination, pathname) {
  const token = ':path*';
  const star = source.indexOf(token);
  if (star === -1) return pathname === source ? destination : null;
  if (!destination.includes(token)) return null;
  const prefix = source.slice(0, star);
  let rest = null;
  if (pathname.startsWith(prefix)) rest = pathname.slice(prefix.length);
  else if (prefix.endsWith('/') && pathname === prefix.slice(0, -1)) rest = '';
  else return null;
  if (rest.includes('..') || rest.includes('\\') || rest.includes('\0')) return null;
  return destination.replace(token, rest);
}
