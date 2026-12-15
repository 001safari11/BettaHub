import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// Data at rest (chat messages, chat photos and videos, payment references) is sealed with AES-256-GCM, so a
// copy of the database or a backup file is unreadable without the server's key. The key is derived from
// OTP_SECRET: changing that secret makes everything sealed before it unreadable.
let key = randomBytes(32); // dev and tests without a secret: readable only while this process runs
export function useDataKey(secret) {
  key = Buffer.from(hkdfSync('sha256', secret, 'bettahub', 'data-at-rest-v1', 32));
}

const PREFIX = 'enc1:';
/** iv (12) + tag (16) + ciphertext */
export function sealBytes(plain) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function openBytes(sealed) {
  const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
  d.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([d.update(sealed.subarray(28)), d.final()]);
}
export const seal = (text) => (text == null ? null : PREFIX + sealBytes(Buffer.from(text, 'utf8')).toString('base64'));
/** Text written before sealing existed is returned as it is. */
export const open = (text) => (typeof text === 'string' && text.startsWith(PREFIX) ? openBytes(Buffer.from(text.slice(PREFIX.length), 'base64')).toString('utf8') : text);
