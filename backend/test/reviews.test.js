import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}
const review = (ctx, slug, body, token = ctx.customer) => request(ctx.app).post(`/api/products/${slug}/reviews`).set(auth(token))
  .send({ rating: 5, body: 'Healthy, active and the color is even better in person.', ...body });

describe('product reviews', () => {
  it('lets a customer review a product from a delivered order and shows it on the product', async () => {
    const ctx = await setup();
    const res = await review(ctx, 'starter-tank-kit-5l', { rating: 4 });
    expect(res.status).toBe(201);
    expect(res.body.review).toMatchObject({ rating: 4, status: 'approved', authorName: 'Demo C.' });
    const page = await request(ctx.app).get('/api/products/starter-tank-kit-5l');
    expect(page.body.reviews[0]).toMatchObject({ rating: 4, sample: false, authorName: 'Demo C.' });
    expect(page.body.product.rating).toEqual({ average: 4, count: 1 });
  });

  it('marks the seeded reviews as samples', async () => {
    const ctx = await setup();
    const page = await request(ctx.app).get('/api/products/blue-rim-halfmoon-male');
    expect(page.body.reviews.every((r) => r.sample)).toBe(true);
  });

  it('only allows reviews of products the customer received, once each', async () => {
    const ctx = await setup();
    const notReceived = await review(ctx, 'avatar-gold-plakat-male');
    expect(notReceived.status).toBe(403);
    expect(notReceived.body.error.code).toBe('NOT_PURCHASED');
    const shippedOnly = await review(ctx, 'blue-rim-halfmoon-male');
    expect(shippedOnly.body.error.code).toBe('NOT_PURCHASED');
    await review(ctx, 'super-red-veiltail-male');
    const twice = await review(ctx, 'super-red-veiltail-male');
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('ALREADY_REVIEWED');
  });

  it('validates the rating and text', async () => {
    const ctx = await setup();
    const res = await review(ctx, 'super-red-veiltail-male', { rating: 6, body: 'ok' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['body', 'rating']);
  });

  it('requires a customer login', async () => {
    const ctx = await setup();
    expect((await request(ctx.app).post('/api/products/super-red-veiltail-male/reviews').send({ rating: 5, body: 'Great fish, very active.' })).status).toBe(401);
    expect((await review(ctx, 'super-red-veiltail-male', {}, ctx.admin)).status).toBe(403);
  });

  it('lists my reviews and what I can still review', async () => {
    const ctx = await setup();
    await review(ctx, 'super-red-veiltail-male');
    const res = await request(ctx.app).get('/api/account/reviews').set(auth(ctx.customer));
    expect(res.body.items.map((r) => r.productName)).toEqual(['Super Red Veiltail']);
    expect(res.body.reviewable.map((p) => p.slug)).toEqual(['starter-tank-kit-5l']);
  });

  it('home page testimonials do not link to a hidden lot', async () => {
    const ctx = await setup();
    await review(ctx, 'super-red-veiltail-male');
    await request(ctx.app).patch('/api/admin/products/prd-006').set(auth(ctx.admin)).send({ status: 'inactive' });
    const [t] = (await request(ctx.app).get('/api/testimonials')).body.items;
    expect(t).toMatchObject({ role: 'Verified buyer', productSlug: null });
  });

  it('home page testimonials: samples until a real good review exists, then real ones only', async () => {
    const ctx = await setup();
    const before = (await request(ctx.app).get('/api/testimonials')).body;
    expect(before.sample).toBe(true);
    await review(ctx, 'starter-tank-kit-5l', { rating: 3 }); // too low to feature
    expect((await request(ctx.app).get('/api/testimonials')).body.sample).toBe(true);
    const { review: good } = (await review(ctx, 'super-red-veiltail-male')).body;
    const after = (await request(ctx.app).get('/api/testimonials')).body;
    expect(after.sample).toBe(false);
    expect(after.items).toEqual([expect.objectContaining({ id: good.id, name: 'Demo C.', role: 'Bought Super Red Veiltail', productSlug: 'super-red-veiltail-male' })]);
    // Hiding it in moderation takes it off the home page too.
    await request(ctx.app).patch(`/api/admin/reviews/${good.id}`).set(auth(ctx.admin)).send({ status: 'hidden', note: 'test' });
    expect((await request(ctx.app).get('/api/testimonials')).body.sample).toBe(true);
  });

  it('lets admins hide and restore a review', async () => {
    const ctx = await setup();
    const { review: r } = (await review(ctx, 'super-red-veiltail-male')).body;
    const hidden = await request(ctx.app).patch(`/api/admin/reviews/${r.id}`).set(auth(ctx.admin)).send({ status: 'hidden', note: 'Contains a phone number' });
    expect(hidden.body.review).toMatchObject({ status: 'hidden', moderationNote: 'Contains a phone number' });
    const page = await request(ctx.app).get('/api/products/super-red-veiltail-male');
    expect(page.body.reviews.find((x) => x.id === r.id)).toBeUndefined();
    await request(ctx.app).patch(`/api/admin/reviews/${r.id}`).set(auth(ctx.admin)).send({ status: 'approved' });
    expect((await request(ctx.app).get('/api/products/super-red-veiltail-male')).body.reviews.some((x) => x.id === r.id)).toBe(true);
  });

  it('lists reviews for moderation, filterable by status', async () => {
    const ctx = await setup();
    const res = await request(ctx.app).get('/api/admin/reviews?status=hidden').set(auth(ctx.admin));
    expect(res.body.items.map((r) => r.id)).toEqual(['rev-006']);
    expect(res.body.items[0]).toMatchObject({ productName: 'Black Samurai Plakat' });
    expect((await request(ctx.app).get('/api/admin/reviews').set(auth(ctx.customer))).status).toBe(403);
  });
});

describe('contact inbox', () => {
  it('shows contact messages to admins and lets them mark one handled', async () => {
    const ctx = await setup();
    await request(ctx.app).post('/api/contact').send({ name: 'Ana', email: 'ana@mail.com', subject: 'Bulk order', message: 'Do you sell 10 pairs at once?' });
    const list = await request(ctx.app).get('/api/admin/messages?status=new').set(auth(ctx.admin));
    expect(list.body.items).toEqual([expect.objectContaining({ name: 'Ana', subject: 'Bulk order', status: 'new' })]);
    const id = list.body.items[0].id;
    const done = await request(ctx.app).patch(`/api/admin/messages/${id}`).set(auth(ctx.admin)).send({ status: 'handled' });
    expect(done.body.message.status).toBe('handled');
    expect((await request(ctx.app).get('/api/admin/messages?status=new').set(auth(ctx.admin))).body.items).toHaveLength(0);
    const summary = await request(ctx.app).get('/api/admin/summary').set(auth(ctx.admin));
    expect(summary.body.newMessages).toBe(0);
    expect((await request(ctx.app).get('/api/admin/messages').set(auth(ctx.customer))).status).toBe(403);
  });
});
