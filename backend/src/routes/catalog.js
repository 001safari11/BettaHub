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
  category: z.string().max(60).optional(),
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

/** The product's photo URL, or null. ?v= changes with each upload, so browsers may cache a URL forever. */
export function photoUrl(store, productId) {
  const photo = store.productPhotos.get(productId);
  return photo ? `/api/products/${productId}/photo?v=${Date.parse(photo.at)}` : null;
}

function toPublic(store, p) {
  const category = store.categories.find((c) => c.id === p.categoryId);
  return {
    id: p.id, lot: p.lot, slug: p.slug, sku: p.sku, name: p.name, type: p.type,
    price: p.price, stock: p.stock, inStock: p.stock > 0,
    featured: p.featured, bestSeller: p.bestSeller, description: p.description,
    fish: p.fish ?? null, supply: p.supply ?? null, art: p.art ?? null, photo: photoUrl(store, p.id),
    category: category && { id: category.id, slug: category.slug, name: category.name },
    rating: ratingFor(store, p.id),
  };
}

export function catalogRouter(store) {
  const router = Router();
  const active = () => store.products.filter((p) => p.status === 'active');

  router.get('/products/:id/photo', (req, res) => {
    const photo = store.productPhotos.get(req.params.id);
    if (!photo) throw new AppError(404, 'NOT_FOUND', 'This product has no photo.');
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
    const category = q.category && store.categories.find((c) => c.slug === q.category);
    const term = q.search?.toLowerCase();

    let items = active().filter((p) =>
      (!q.category || p.categoryId === category?.id) &&
      (!q.type || p.type === q.type) &&
      (!q.tail || p.fish?.tail === q.tail) &&
      (!q.sex || p.fish?.sex === q.sex) &&
      (!q.inStock || p.stock > 0) &&
      (q.featured === undefined || p.featured === q.featured) &&
      (q.bestSeller === undefined || p.bestSeller === q.bestSeller) &&
      (!term || [p.name, p.description, p.fish?.color, p.sku].some((f) => f?.toLowerCase().includes(term))),
    );
    items = items.sort(SORTS[q.sort]);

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
