import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const output = fileURLToPath(new URL('../dist/pilikapilika-frontend/browser/', import.meta.url));
const origin = 'https://pilikapilika.com';
const publicPaths = ['/blog/', '/', '/search/', '/how-it-works/', '/about-us/', '/contact-us/', '/china-to-tanzania-cargo/'];
const rewrites = [];
for (const path of publicPaths) {
  const html = await readFile(join(output, path.slice(1), 'index.html'), 'utf8');
  if (!html.includes('content="index, follow"') || !html.includes('<h1')) {
    throw new Error(`Public page ${path} was not rendered with indexable content.`);
  }
}
const agentRoot = join(output, 'agent');
let agentEntries = [];
try {
  agentEntries = await readdir(agentRoot, { withFileTypes: true });
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

for (const entry of agentEntries) {
  if (!entry.isDirectory() || !/^[a-zA-Z0-9-]+$/.test(entry.name)) continue;
  const html = await readFile(join(agentRoot, entry.name, 'index.html'), 'utf8');
  // Failed profile requests must never enter the sitemap.
  if (!html.includes('content="index, follow"')) continue;
  const path = `/agent/${entry.name}`;
  publicPaths.push(`${path}/`);
  // Match public profiles before the app fallback, using the canonical
  // directory URL to avoid Workers redirecting an index.html rewrite.
  rewrites.push(`${path} ${path}/ 301`, `${path}/ ${path}/ 200`);
}

// Cloudflare Pages allows 2,000 static and 100 dynamic rules.
if (rewrites.length > 1900) throw new Error('Too many agent rewrites for Pages. Move agent routes to a Worker before publishing this build.');

// Explicit app routes keep deep links working without turning unknown URLs into 200 pages.
const appRoutes = [
  '/sign-up', '/sign-in', '/choose-role', '/two-factor', '/forgot-password', '/home', '/profile-management',
  '/staff/*', '/account/*', '/agency/*', '/admin', '/admin/*', '/messages', '/qr-generator',
  '/blog/*', '/package-generator', '/scan-qr', '/verify-email/*', '/reset-password/*',
  '/track-shipping/*', '/qr/*', '/package/*', '/book-shipment/*', '/agent/*',
];

// Parcel invite links are shared in WhatsApp/SMS. Link previews never run JavaScript, so
// they get their own copy of the app shell with a clean preview. It says nothing about the
// parcel or the customer: the link carries a private token and previews can be forwarded.
const invite = {
  title: 'Your parcel is ready to track | Pilikapilika',
  description: 'Your logistics agent registered a parcel for you on Pilikapilika. Open the link to see its status and follow it until delivery.',
  image: `${origin}/assets/social/parcel-invite.jpg`,
  imageAlt: 'Cargo by air and sea with Pilikapilika',
};
const escapeAttribute = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const previewTags = [
  `<title>${escapeAttribute(invite.title)}</title>`,
  `<meta name="description" content="${escapeAttribute(invite.description)}">`,
  '<meta name="robots" content="noindex, nofollow">',
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="Pilikapilika">',
  `<meta property="og:title" content="${escapeAttribute(invite.title)}">`,
  `<meta property="og:description" content="${escapeAttribute(invite.description)}">`,
  `<meta property="og:image" content="${invite.image}">`,
  `<meta property="og:image:secure_url" content="${invite.image}">`,
  '<meta property="og:image:type" content="image/jpeg">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  `<meta property="og:image:alt" content="${escapeAttribute(invite.imageAlt)}">`,
  '<meta name="twitter:card" content="summary_large_image">',
  `<meta name="twitter:title" content="${escapeAttribute(invite.title)}">`,
  `<meta name="twitter:description" content="${escapeAttribute(invite.description)}">`,
  `<meta name="twitter:image" content="${invite.image}">`,
  `<meta name="twitter:image:alt" content="${escapeAttribute(invite.imageAlt)}">`,
].map(tag => `  ${tag}`).join('\n');
const appShell = await readFile(join(output, 'index.csr.html'), 'utf8'); // Fail if Angular's app shell is missing.
// Drop the shell's generic preview so each tag appears once, then add the invite preview.
const managedTag = /[ \t]*(<title>[^<]*<\/title>|<meta (name|property)="(description|robots|og:[^"]+|twitter:[^"]+)" content="[^"]*">)[ \t]*\r?\n?/g;
const shellWithoutPreview = appShell.replace(managedTag, '');
// After <meta charset>, which browsers need within the first 1024 bytes.
const anchor = [/<meta charset="[^"]*">/i, /<head[^>]*>/].find(pattern => pattern.test(shellWithoutPreview));
const inviteShell = anchor
  ? shellWithoutPreview.replace(anchor, tag => `${tag}\n${previewTags}`)
  : `${previewTags}\n${shellWithoutPreview}`;
await writeFile(join(output, 'invite-shell.html'), inviteShell);
// Canonical asset URL (no .html), as for /index.csr below.
rewrites.push('/invite/* /invite-shell 200');

for (const path of appRoutes) {
  // Use the canonical asset URL so Workers does not redirect the browser
  // from the requested app route to /index.csr when normalizing .html URLs.
  rewrites.push(`${path} /index.csr 200`);
  if (!path.includes('*')) rewrites.push(`${path}/ /index.csr 200`);
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${publicPaths.sort().map(path => `  <url><loc>${origin}${path}</loc></url>`).join('\n')}\n</urlset>\n`;
await writeFile(join(output, 'sitemap.xml'), sitemap);
await writeFile(join(output, '_redirects'), `${rewrites.join('\n')}\n`);

// Apply noindex before JavaScript runs on private/auth/tool routes.
// Agent fallbacks inherit noindex from index.csr.html until the next prerender build.
const privateRoutes = [...appRoutes.filter(path => path !== '/agent/*' && path !== '/blog/*'), '/invite/*'];
await writeFile(join(output, '_headers'), `${privateRoutes.map(path => `${path}\n  X-Robots-Tag: noindex, follow\n${!path.includes('*') ? `${path}/\n  X-Robots-Tag: noindex, follow\n` : ''}`).join('\n')}\n/index.csr\n  X-Robots-Tag: noindex, follow\n/index.csr.html\n  X-Robots-Tag: noindex, follow\n/invite-shell\n  X-Robots-Tag: noindex, follow\n/invite-shell.html\n  X-Robots-Tag: noindex, follow\n`);
console.log(`Prepared Cloudflare static output: ${publicPaths.length} public URLs in sitemap.xml.`);
