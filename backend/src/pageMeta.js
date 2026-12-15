import { photoUrl } from './routes/catalog.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Title and link-preview tags for a page address. Facebook, Messenger and other link previews never
 * run the app's JavaScript, so a shared /shop/<slug> link gets that lot's name, price and photo here.
 */
// Search and link-preview text for the main pages: what a buyer in the Philippines would type into Google.
const PAGE_TEXT = {
  '/': ['Live betta fish for sale in the Philippines', 'Buy live betta fish online: halfmoon, plakat, crowntail, giant and more. Every betta is its own lot with real photos. Pay by GCash, QR Ph or cash on delivery, shipped nationwide by J&T, LBC or Lalamove.'],
  '/shop': ['Shop live bettas and supplies', 'Every betta for sale, each its own lot with photo, tail type, sex, age and size, plus starter kits and supplies. Shipped nationwide; GCash, QR Ph or cash on delivery.'],
  '/about': ['About us', 'Who we are, how we raise and pack our bettas, and the live arrival guarantee behind every lot.'],
  '/contact': ['Contact us', 'Questions about a betta or an order? Reach BettaHub by phone, email or Facebook.'],
  '/appointments': ['Book a visit', 'Book a pickup or a betta care consultation at a time that suits you.'],
  '/policies/shipping': ['Shipping information', 'How we pack and ship live bettas by Lalamove, J&T Express and LBC: fees, areas and delivery times.'],
  '/policies/returns': ['Return & refund policy', 'Our live arrival guarantee: how to ask for a refund or replacement if a betta arrives dead.'],
  '/policies/privacy': ['Privacy policy', 'What BettaHub keeps about you, why, and how to ask for it to be deleted.'],
  '/policies/terms': ['Terms & conditions', 'The terms for ordering live bettas and supplies from BettaHub.'],
};

export function pageMeta(store, pagePath, appUrl) {
  const shop = store.storeInfo?.name || 'BettaHub';
  const slug = pagePath.match(/^\/shop\/([\w-]+)\/?$/)?.[1];
  const p = slug && store.products.find((x) => x.slug === slug && x.status === 'active');
  const page = PAGE_TEXT[pagePath.replace(/(.)\/$/, '$1')];
  let title = page ? (pagePath === '/' ? `${shop} — ${page[0]}` : `${page[0]} · ${shop}`) : `${shop} — Live bettas, lot by lot`;
  let description = page?.[1] || store.storeInfo?.tagline || 'Live bettas and the supplies to keep them, shipped across the Philippines.';
  let image = null;
  let product = null;
  if (p) {
    const facts = [`₱${p.price.toLocaleString('en-PH')}`, p.fish && cap(p.fish.tail), p.fish && cap(p.fish.sex), p.stock > 0 ? null : 'Sold out'].filter(Boolean);
    title = `${p.name} · Lot ${String(p.lot).padStart(3, '0')} · ${shop}`;
    description = clip(`${facts.join(' · ')}. ${p.description}${p.fish ? ' Live betta, shipped nationwide.' : ''}`, 200);
    const photo = photoUrl(store, p.id);
    image = photo && `${appUrl}${photo}`;
    product = productData(store, p, appUrl + pagePath, image);
  }
  // Any other page (the home page, the shop) shares with a photo of a fish that is for sale.
  if (!p) {
    const forSale = store.products.find((x) => x.status === 'active' && x.stock > 0 && photoUrl(store, x.id));
    image = forSale ? `${appUrl}${photoUrl(store, forSale.id)}` : null;
  }
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<meta property="og:site_name" content="${esc(shop)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(appUrl + pagePath)}" />`,
    // One address per page for search engines, whatever filters or tracking were added to the link.
    ...(page || p ? [`<link rel="canonical" href="${esc(appUrl + pagePath)}" />`] : []),
    ...(image ? [`<meta property="og:image" content="${esc(image)}" />`, '<meta name="twitter:card" content="summary_large_image" />'] : []),
    // "<" is escaped so nothing typed into a product can close the script tag.
    ...(product ? [`<script type="application/ld+json">${JSON.stringify(product).replace(/</g, '\\u003c')}</script>`] : []),
  ];
  return tags.join('\n    ');
}

/**
 * schema.org Product data, so search results can show the price and whether the lot is in stock.
 * Ratings count real buyers' reviews only: Google's rules forbid sample or made-up reviews here.
 */
function productData(store, p, url, image) {
  const ratings = store.reviews.filter((r) => r.productId === p.id && r.status === 'approved' && !r.sample).map((r) => r.rating);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description,
    sku: p.sku,
    ...(image && { image }),
    offers: {
      '@type': 'Offer', url, price: p.price, priceCurrency: 'PHP',
      availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
    ...(ratings.length && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10, reviewCount: ratings.length },
    }),
  };
}

const PUBLIC_PAGES = ['/', '/shop', '/about', '/contact', '/appointments', '/policies/shipping', '/policies/returns', '/policies/privacy', '/policies/terms'];

/** Every public page and every lot on sale, so search engines can find lots nobody has linked to yet. */
export function sitemapXml(store, appUrl) {
  const lots = store.products.filter((p) => p.status === 'active').sort((a, b) => a.lot - b.lot).map((p) => `/shop/${p.slug}`);
  const urls = [...PUBLIC_PAGES, ...lots].map((u) => `  <url><loc>${esc(appUrl + u)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Keeps crawlers out of accounts, checkout, payment and admin pages, and points them at the sitemap. */
export const robotsTxt = (appUrl) => ['User-agent: *', ...['/api/', '/admin', '/account', '/cart', '/checkout', '/pay/', '/ride/', '/login', '/signup', '/forgot-password'].map((p) => `Disallow: ${p}`), '', `Sitemap: ${appUrl}/sitemap.xml`, ''].join('\n');

/** index.html with its <title> and description replaced by the page's own tags. */
export function withPageMeta(html, meta) {
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="description"[^>]*>\s*/i, '')
    .replace('</head>', () => `    ${meta}\n  </head>`); // a function: "$'" or "$&" in product text must stay literal
}
