import { api } from './api.js';

// A random id this browser keeps, so a visitor is counted once a day. Nothing else about the device is sent.
const KEY = 'bettahub.visitor';
const visitorId = () => {
  let id = localStorage.getItem(KEY);
  if (!id) { id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem(KEY, id); }
  return id;
};
export const sendVisit = (path, beat = false) => {
  try { api.post('/visit', { visitorId: visitorId(), path, beat }).catch(() => {}); } catch { /* storage blocked: not counted */ }
};
