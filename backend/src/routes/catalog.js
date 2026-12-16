import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';

const SORTS = {
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  'price-asc': (a, b) => a.price - b.price || a.lot - b.lot,
  'price-desc': (a, b) => b.price - a.price || a.lot - b.lot,
  'best-selling': (a, b) => b.soldCount - a.soldCount,
  lot: (a, b) => a.lot - b.lot,
};

const flag = z.enum(['true', 'false']).transform((v) => v === 'true').optional();

const listQuery = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.string().max(400).optional(), // one slug, or several separated by commas (the shop's Betta Care tab)
  type: z.enum(['fish', 'supply']).optional(),
  tail: z.string().max(30).optional(),
  sex: z.enum(['male', 'female', 'pair']).optional(),
  inStock: flag,
  featured: flag,
  bestSeller: flag,
  sort: z.enum(Object.keys(SORTS)).default('lot'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});

export function ratingFor(store, productId) {
  const ratings = store.reviews.filter((r) => r.productId === productId && r.status === 'approved').map((r) => r.rating);
  if (!ratings.length) return { average: null, count: 0 };
  return { average: Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10, count: ratings.length };
}

/** URLs of the product's photos, main photo first. ?v= changes with each upload, so browsers may cache a URL forever.
 * &gif marks an animated photo, which already moves on its own. */
export const photoPath = (productId, p) => `/api/products/${productId}/photos/${p.slot}?v=${Date.parse(p.at)}${p.contentType === 'image/gif' ? '&gif' : ''}`;
export function photoUrls(store, productId) {
  return (store.productPhotos.get(productId) ?? []).map((p) => photoPath(productId, p));
}

/** The main photo's URL (the lowest filled slot), or null. */
export const photoUrl = (store, productId) => photoUrls(store, productId)[0] ?? null;

/** Admin view: all four slots, empty ones as null, so the form can show which are free. */
export const photoSlots = (store, productId) => [0, 1, 2, 3].map((slot) => {
  const p = store.productPhotos.get(productId)?.find((x) => x.slot === slot);
  return p ? photoPath(productId, p) : null;
});

function toPublic(store, p) {
  const category = store.categories.find((c) => c.id === p.categoryId);
  return {
    id: p.id, lot: p.lot, slug: p.slug, sku: p.sku, name: p.name, type: p.type,
    price: p.price, stock: p.stock, inStock: p.stock > 0,
    featured: p.featured, bestSeller: p.bestSeller, description: p.description,
    fish: p.fish ?? null, supply: p.supply ?? null, art: p.art ?? null, photo: photoUrl(store, p.id), photos: photoUrls(store, p.id),
    category: category && { id: category.id, slug: category.slug, name: category.name },
    rating: ratingFor(store, p.id),
  };
}

export function catalogRouter(store) {
  const router = Router();
  const active = () => store.products.filter((p) => p.status === 'active');

  router.get('/products/:id/photos/:slot', (req, res) => {
    const photo = store.productPhotos.get(req.params.id)?.find((p) => String(p.slot) === req.params.slot);
    if (!photo) throw new AppError(404, 'NOT_FOUND', 'This product has no photo there.');
    res.set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.type(photo.contentType).send(photo.data);
  });

  router.get('/categories', (_req, res) => {
    const items = store.categories.map((c) => ({
      ...c,
      productCount: active().filter((p) => p.categoryId === c.id).length,
    }));
    res.json({ items });
  });

  router.get('/products', (req, res) => {
    const q = parse(listQuery, req.query);
    const wanted = q.category?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
    const categoryIds = new Set(store.categories.filter((c) => wanted.includes(c.slug)).map((c) => c.id));
    const term = q.search?.toLowerCase();

    let items = active().filter((p) =>
      (!wanted.length || categoryIds.has(p.categoryId)) &&
      (!q.type || p.type === q.type) &&
      (!q.tail || p.fish?.tail === q.tail) &&
      (!q.sex || p.fish?.sex === q.sex) &&
      (q.inStock === undefined || (p.stock > 0) === q.inStock) &&
      (q.featured === undefined || p.featured === q.featured) &&
      (q.bestSeller === undefined || p.bestSeller === q.bestSeller) &&
      (!term || [p.name, p.description, p.fish?.color, p.sku].some((f) => f?.toLowerCase().includes(term))),
    );
    // Sold-out lots go last whatever the sort, so buyers see what they can buy first.
    items = items.sort((a, b) => (a.stock > 0 ? 0 : 1) - (b.stock > 0 ? 0 : 1) || SORTS[q.sort](a, b));

    const tails = [...new Set(active().map((p) => p.fish?.tail).filter(Boolean))].sort();
    const start = (q.page - 1) * q.limit;
    res.json({
      items: items.slice(start, start + q.limit).map((p) => toPublic(store, p)),
      total: items.length,
      page: q.page,
      limit: q.limit,
      facets: { tails },
    });
  });

  router.get('/products/:slug', (req, res) => {
    const product = active().find((p) => p.slug === req.params.slug);
    if (!product) throw new AppError(404, 'NOT_FOUND', 'We could not find that product. It may have sold out or been removed.');
    const reviews = store.reviews
      .filter((r) => r.productId === product.id && r.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ id, authorName, rating, body, createdAt, sample }) => ({ id, authorName, rating, body, createdAt, sample: Boolean(sample) }));
    const related = active()
      .filter((p) => p.id !== product.id && p.categoryId === product.categoryId && p.stock > 0)
      .slice(0, 4)
      .map((p) => toPublic(store, p));
    res.json({ product: toPublic(store, product), reviews, related });
  });

  return router;
}
