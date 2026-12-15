import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Lock, Send } from 'lucide-react';
import { api, errorMessage } from '../lib/api.js';
import { btn, ErrorBlock, LoadingBlock } from './ui.jsx';

const MB = 1024 * 1024;
const when = (iso) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

/** A chat photo or video: fetched with the login token (files are private), then shown from a blob. */
function Attachment({ file }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!file?.url) return undefined;
    let url = null, live = true;
    api.get(file.url.replace(/^\/api/, ''), { responseType: 'blob', timeout: 120000 })
      .then((res) => { url = URL.createObjectURL(res.data); if (live) setSrc(url); }, () => live && setFailed(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [file?.url]);
  if (file.expired) return <p className="text-sm italic opacity-80">{file.type.startsWith('video') ? 'Video' : 'Photo'} removed after 90 days</p>;
  if (failed) return <p className="text-sm italic opacity-80">Could not load this file.</p>;
  if (!src) return <div className="grid h-40 w-56 max-w-full place-items-center rounded-lg bg-black/20 text-sm">Loading…</div>;
  return file.type.startsWith('video')
    ? <video src={src} controls playsInline className="max-h-80 w-full max-w-xs rounded-lg bg-black" />
    : <a href={src} target="_blank" rel="noreferrer"><img src={src} alt="Photo sent in the chat" className="max-h-80 w-auto max-w-full rounded-lg" /></a>;
}

/**
 * One conversation, newest at the bottom; checks for new messages every 8 seconds while open.
 * `me` is the side this screen writes as ('customer' or 'shop').
 */
export function ChatThread({ path, me, onLoaded }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState(null);
  const end = useRef(null);
  const fileInput = useRef(null);
  const count = useRef(0);

  useEffect(() => {
    let live = true;
    const load = () => api.get(path).then((res) => {
      if (!live) return;
      setItems(res.data.items); setError(null); onLoaded?.(res.data);
    }, (err) => live && setError(errorMessage(err)));
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 8000);
    return () => { live = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  useEffect(() => {
    if (items && items.length !== count.current) { count.current = items.length; end.current?.scrollIntoView({ block: 'nearest' }); }
  }, [items]);

  const add = (m) => setItems((list) => [...(list ?? []), m]);
  const sendText = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setSendError(null);
    try { add((await api.post(path, { text })).data.message); setText(''); } catch (err) { setSendError(errorMessage(err)); } finally { setBusy(false); }
  };
  const sendFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const video = f.type.startsWith('video');
    if (!video && !f.type.startsWith('image')) return setSendError('Send a photo or a video.');
    if (f.size > (video ? 20 : 5) * MB) return setSendError(video ? 'Videos can be up to 20 MB (about 30 seconds).' : 'Photos can be up to 5 MB.');
    setBusy(true); setSendError(null);
    try {
      add((await api.post(`${path}/files`, f, { headers: { 'Content-Type': f.type || 'application/octet-stream' }, timeout: 180000 })).data.message);
    } catch (err) { setSendError(errorMessage(err)); } finally { setBusy(false); }
  };

  if (error && !items) return <ErrorBlock message={error} onRetry={() => window.location.reload()} />;
  if (!items) return <LoadingBlock label="Loading messages" />;
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-shelf-2/40">
      <p className="flex items-center gap-1.5 border-b border-line px-4 py-2 text-xs text-mute"><Lock className="size-3.5" aria-hidden="true" />Messages, photos and videos are stored encrypted.</p>
      <ol className="flex max-h-[60vh] min-h-60 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {items.length === 0 && <li className="m-auto text-center text-mute">No messages yet. Say hello!</li>}
        {items.map((m) => {
          const mine = m.sender === me;
          return (
            <li key={m.id} className={`max-w-[85%] ${mine ? 'self-end' : 'self-start'}`}>
              <div className={`space-y-2 rounded-tag px-3 py-2 ${mine ? 'bg-tag text-tag-ink' : 'border border-line bg-shelf text-tag'}`}>
                {m.file && <Attachment file={m.file} />}
                {m.text && <p className="whitespace-pre-line break-words">{m.text}</p>}
              </div>
              <p className={`mt-1 text-xs text-mute ${mine ? 'text-right' : ''}`}>{when(m.createdAt)}{mine && m.read ? ' · Seen' : ''}</p>
            </li>
          );
        })}
        <li ref={end} aria-hidden="true" />
      </ol>
      <form onSubmit={sendText} className="flex items-end gap-2 border-t border-line p-3">
        <input ref={fileInput} type="file" accept="image/*,video/*" className="sr-only" onChange={sendFile} tabIndex={-1} />
        <button type="button" className={`${btn.ghost} px-3`} disabled={busy} onClick={() => fileInput.current?.click()} aria-label="Send a photo or video"><ImagePlus className="size-5" aria-hidden="true" /></button>
        <label className="sr-only" htmlFor="chat-text">Message</label>
        <textarea id="chat-text" rows={1} value={text} maxLength={2000} placeholder="Write a message…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) sendText(e); }}
          className="max-h-32 min-h-11 flex-1 resize-y rounded-tag border border-line bg-ink px-3 py-2.5 text-tag placeholder:text-mute focus:border-glass focus:outline-none" />
        <button type="submit" className={`${btn.tag} px-4`} disabled={busy || !text.trim()} aria-label="Send"><Send className="size-5" aria-hidden="true" /></button>
      </form>
      {(busy || sendError) && <p role={sendError ? 'alert' : 'status'} className={`px-4 pb-3 text-sm ${sendError ? 'text-bid-text' : 'text-mute'}`}>{sendError ?? 'Sending…'}</p>}
    </div>
  );
}
