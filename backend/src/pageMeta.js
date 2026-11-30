import { photoUrl } from './routes/catalog.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Title and link-preview tags for a page address. Facebook, Messenger and other link previews never
 * run the app's JavaScript, so a shared /shop/<slug> link gets that lot's name, price and photo here.
 */
export function pageMeta(store, pagePath, appUrl) {
  const shop = store.storeInfo?.name || 'BettaHub';
  const slug = pagePath.match(/^\/shop\/([\w-]+)\/?$/)?.[1];
  const p = slug && store.products.find((x) => x.slug === slug && x.status === 'active');
  let title = `${shop} — Live bettas, lot by lot`;
  let description = store.storeInfo?.tagline || 'Live bettas and the supplies to keep them, shipped across the Philippines.';
  let image = null;
  if (p) {
    const facts = [`₱${p.price.toLocaleString('en-PH')}`, p.fish && cap(p.fish.tail), p.fish && cap(p.fish.sex), p.stock > 0 ? null : 'Sold out'].filter(Boolean);
    title = `${p.name} · Lot ${String(p.lot).padStart(3, '0')} · ${shop}`;
    description = clip(`${facts.join(' · ')}. ${p.description}`, 200);
    const photo = photoUrl(store, p.id);
    image = photo && `${appUrl}${photo}`;
  }
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<meta property="og:site_name" content="${esc(shop)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(appUrl + pagePath)}" />`,
    ...(image ? [`<meta property="og:image" content="${esc(image)}" />`, '<meta name="twitter:card" content="summary_large_image" />'] : []),
  ];
  return tags.join('\n    ');
}

const PUBLIC_PAGES = ['/', '/shop', '/about', '/contact', '/appointments', '/policies/shipping', '/policies/returns', '/policies/privacy', '/policies/terms'];

/** Every public page and every lot on sale, so search engines can find lots nobody has linked to yet. */
export function sitemapXml(store, appUrl) {
  const lots = store.products.filter((p) => p.status === 'active').sort((a, b) => a.lot - b.lot).map((p) => `/shop/${p.slug}`);
  const urls = [...PUBLIC_PAGES, ...lots].map((u) => `  <url><loc>${esc(appUrl + u)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Keeps crawlers out of accounts, checkout, payment and admin pages, and points them at the sitemap. */
export const robotsTxt = (appUrl) => ['User-agent: *', ...['/api/', '/admin', '/account', '/cart', '/checkout', '/pay/', '/login', '/signup', '/forgot-password'].map((p) => `Disallow: ${p}`), '', `Sitemap: ${appUrl}/sitemap.xml`, ''].join('\n');

/** index.html with its <title> and description replaced by the page's own tags. */
export function withPageMeta(html, meta) {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="description"[^>]*>\s*/i, '')
    .replace('</head>', `    ${meta}\n  </head>`);
}
