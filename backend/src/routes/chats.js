import express, { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { imageType } from './admin.js';
import { requireAuth, requireRole } from './auth.js';

const MB = 1024 * 1024;
const LIMITS = { image: 5 * MB, video: 20 * MB };
export const CHAT_FILE_DAYS = 90;

/** The video type from the file's first bytes (MP4/MOV from phones, WebM), or null. */
export function videoType(b) {
  if (b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
  if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  return null;
}

const textBody = z.object({ text: z.string().trim().min(1, 'Write a message.').max(2000, 'Keep it under 2,000 characters.') });
const publicChat = (m) => ({
  id: m.id, sender: m.sender, text: m.text, createdAt: m.createdAt, read: Boolean(m.readAt),
  file: m.fileId ? { url: `/api/chat/files/${m.fileId}`, type: m.fileType } : m.fileType ? { expired: true, type: m.fileType } : null,
});

/**
 * One conversation per customer with the shop: text, photos and short videos. Text and files are sealed in the
 * database (see crypto/sealed.js). Each side gets one email when a new message waits, never with its content.
 */
export function chatsRouter(store, config, writes, { alertShop = () => {}, mailer, appUrl }) {
  const router = Router();
  const auth = requireAuth(config);
  const thread = (userId) => store.chats.filter((m) => m.userId === userId);

  const send = async (userId, sender, { text = '', file = null }) => {
    let fileId = null, fileType = null;
    if (file) {
      const type = imageType(file) ?? videoType(file);
      if (!type) throw new AppError(400, 'BAD_FILE', 'Send a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM).');
      const kind = type.split('/')[0];
      if (file.length > LIMITS[kind]) throw new AppError(413, 'TOO_BIG', kind === 'image' ? 'Photos can be up to 5 MB.' : 'Videos can be up to 20 MB (about 30 seconds).');
      fileId = `cf-${randomUUID()}`; fileType = type;
      await writes.saveChatFile(fileId, type, file);
    }
    // The other side hears about the first message they have not read yet, not about every one.
    const waiting = thread(userId).some((m) => m.sender === sender && !m.readAt);
    const m = { id: `cm-${randomUUID()}`, userId, sender, text, fileId, fileType, readAt: null, createdAt: new Date().toISOString() };
    await writes.insertChat(m);
    store.chats.push(m);
    if (!waiting) {
      const customer = store.users.find((u) => u.id === userId);
      if (sender === 'customer') alertShop('chat', { userId });
      else if (customer?.email && mailer) {
        mailer.sendEmail({ to: customer.email, name: customer.fullName, subject: `${store.storeInfo?.name || 'BettaHub'} replied to your message`,
          text: `You have a new message from ${store.storeInfo?.name || 'BettaHub'}.\n\nRead it here: ${appUrl}/account/messages` })
          .catch((err) => console.error(`[mail] chat reply notice not sent: ${err.message}`));
      }
    }
    return publicChat(m);
  };
  const markRead = async (userId, sender) => {
    const unread = thread(userId).filter((m) => m.sender === sender && !m.readAt);
    if (!unread.length) return;
    const at = new Date().toISOString();
    await writes.markChatRead(userId, sender, at);
    for (const m of unread) m.readAt = at;
  };
  const raw = express.raw({ type: () => true, limit: LIMITS.video });
  const fileFrom = (req) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new AppError(400, 'BAD_FILE', 'Choose a photo or video to send.');
    return req.body;
  };

  // Customer side
  router.get('/account/chat', auth, requireRole('customer'), async (req, res) => {
    await markRead(req.user.id, 'shop');
    res.json({ items: thread(req.user.id).map(publicChat), phone: store.storeInfo?.phone ?? null });
  });
  router.post('/account/chat', auth, requireRole('customer'), async (req, res) => {
    res.status(201).json({ message: await send(req.user.id, 'customer', parse(textBody, req.body)) });
  });
  router.post('/account/chat/files', auth, requireRole('customer'), raw, async (req, res) => {
    res.status(201).json({ message: await send(req.user.id, 'customer', { file: fileFrom(req) }) });
  });

  // Files: only the customer in the conversation and the shop may open them.
  router.get('/chat/files/:id', auth, async (req, res) => {
    const m = store.chats.find((x) => x.fileId === req.params.id);
    if (!m || (req.user.role !== 'admin' && m.userId !== req.user.id)) throw new AppError(404, 'NOT_FOUND', 'That file is not available.');
    const f = await writes.chatFile(m.fileId);
    if (!f) throw new AppError(404, 'NOT_FOUND', 'That file is not available any more.');
    res.set({ 'Content-Type': f.contentType, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(f.data);
  });

  // Shop side
  router.use('/admin/chats', auth, requireRole('admin'));
  router.get('/admin/chats', (_req, res) => {
    const byUser = new Map();
    for (const m of store.chats) byUser.set(m.userId, [...(byUser.get(m.userId) ?? []), m]);
    const items = [...byUser].map(([userId, list]) => {
      const u = store.users.find((x) => x.id === userId);
      const last = list.at(-1);
      return {
        userId, name: u?.fullName ?? 'Customer', email: u?.email ?? '',
        last: { sender: last.sender, text: last.text || (last.fileType?.startsWith('video') ? 'Video' : 'Photo'), createdAt: last.createdAt },
        unread: list.filter((m) => m.sender === 'customer' && !m.readAt).length,
      };
    }).sort((a, b) => b.last.createdAt.localeCompare(a.last.createdAt));
    res.json({ items });
  });
  // Every conversation in one file the owner keeps: readable in any browser, photos and videos included.
  // Customers cannot delete messages; this is the owner's own copy, outside the site.
  router.get('/admin/chats/backup', async (_req, res) => {
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const day = new Date().toISOString().slice(0, 10);
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="chats-backup-${day}.html"`, 'Cache-Control': 'no-store' });
    res.write(`<!doctype html><meta charset="utf-8"><title>Chats backup ${day}</title><style>body{font:15px system-ui;max-width:760px;margin:2rem auto;padding:0 1rem;background:#0b0b0c;color:#f5f5f0}h2{border-top:1px solid #2b2d33;padding-top:1.5rem;margin-top:2rem}.m{margin:.5rem 0;padding:.5rem .75rem;border-radius:8px;background:#1c1d21;max-width:80%}.shop{margin-left:auto;background:#d6b26e;color:#141414}small{display:block;opacity:.7}img,video{max-width:100%;border-radius:6px}</style><h1>Chats backup</h1><p>Saved ${esc(new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' }))}</p>`);
    const users = [...new Set(store.chats.map((m) => m.userId))];
    for (const userId of users) {
      const u = store.users.find((x) => x.id === userId);
      res.write(`<h2>${esc(u?.fullName ?? 'Customer')} <small>${esc(u?.email ?? '')}</small></h2>`);
      for (const m of thread(userId)) {
        let file = '';
        if (m.fileId) {
          const f = await writes.chatFile(m.fileId);
          const src = f && `data:${f.contentType};base64,${f.data.toString('base64')}`;
          file = !f ? '<p><i>File missing</i></p>' : f.contentType.startsWith('video') ? `<video controls src="${src}"></video>` : `<img alt="" src="${src}">`;
        } else if (m.fileType) file = '<p><i>File removed after 90 days</i></p>';
        res.write(`<div class="m ${m.sender}">${file}${m.text ? `<div>${esc(m.text).replace(/\n/g, '<br>')}</div>` : ''}<small>${m.sender === 'shop' ? 'Shop' : 'Customer'} · ${esc(new Date(m.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }))}</small></div>`);
      }
    }
    if (!users.length) res.write('<p>No chats yet.</p>');
    res.end();
  });
  const customer = (req) => {
    const u = store.users.find((x) => x.id === req.params.userId && x.role === 'customer');
    if (!u) throw new AppError(404, 'NOT_FOUND', 'We could not find that customer.');
    return u;
  };
  router.get('/admin/chats/:userId', async (req, res) => {
    const u = customer(req);
    await markRead(u.id, 'customer');
    res.json({ customer: { id: u.id, name: u.fullName, email: u.email }, items: thread(u.id).map(publicChat) });
  });
  router.post('/admin/chats/:userId', async (req, res) => {
    res.status(201).json({ message: await send(customer(req).id, 'shop', parse(textBody, req.body)) });
  });
  router.post('/admin/chats/:userId/files', raw, async (req, res) => {
    res.status(201).json({ message: await send(customer(req).id, 'shop', { file: fileFrom(req) }) });
  });

  return router;
}

/** Old photos and videos are deleted to keep the free database small; their messages say the file expired. */
export async function dropOldChatFiles(store, writes, now = Date.now()) {
  const gone = new Set(await writes.dropChatFiles(new Date(now - CHAT_FILE_DAYS * 864e5).toISOString()));
  for (const m of store.chats) if (gone.has(m.fileId)) m.fileId = null;
  return gone.size;
}
