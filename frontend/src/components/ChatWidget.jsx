import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { OPEN_CHAT_EVENT } from '../lib/chat.js';
import { btn, Field } from './ui.jsx';


function Handoff({ question, onSent }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: user?.fullName ?? '', email: user?.email ?? '', message: question });
  const [state, setState] = useState({ busy: false, error: null, fields: {} });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {} });
    try {
      const res = await api.post('/contact', { ...form, subject: 'From the chat' });
      onSent(res.data.message);
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };
  return (
    <form noValidate onSubmit={submit} className="space-y-3 rounded-tag border border-line p-3" aria-label="Leave a message for our team">
      <p className="text-sm font-semibold text-tag">Leave a message for our team</p>
      {state.error && <p role="alert" className="text-sm text-bid-text">{state.error}</p>}
      <Field label="Name" autoComplete="name" value={form.name} onChange={set('name')} error={state.fields.name} />
      <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={state.fields.email} />
      <Field as="textarea" rows={3} label="Message" value={form.message} onChange={set('message')} error={state.fields.message} />
      <button type="submit" disabled={state.busy} className={`${btn.tag} w-full py-2.5`}>{state.busy ? 'Sending…' : 'Send to the team'}</button>
    </form>
  );
}

function Bubble({ m, onLink }) {
  if (m.from === 'me') {
    return <li className="ml-8 self-end rounded-tag bg-tag px-3 py-2 text-tag-ink">{m.text}</li>;
  }
  return (
    <li className="mr-6 space-y-2 rounded-tag border border-line bg-shelf px-3 py-2 text-tag">
      <p className="whitespace-pre-line">{m.text}</p>
      {m.links?.length > 0 && (
        <p className="flex flex-wrap gap-2">
          {m.links.map((l) => <Link key={l.href} to={l.href} onClick={onLink} className={btn.link}>{l.label}</Link>)}
        </p>
      )}
      {m.sources?.some((s) => s.type === 'faq') && (
        <p className="text-xs text-mute">From our FAQ: {m.sources.filter((s) => s.type === 'faq').map((s) => s.title).join(' · ')}</p>
      )}
    </li>
  );
}

/** A floating chat panel answered by the shop's demo assistant (/api/chat). */
export default function ChatWidget() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [handoff, setHandoff] = useState(null); // the question to pass to staff
  const launcher = useRef(null);
  const field = useRef(null);
  const end = useRef(null);
  const started = useRef(false);

  const ask = async (text, { silent = false } = {}) => {
    const message = text.trim();
    if (!message || busy) return;
    if (!silent) setMessages((m) => [...m, { from: 'me', text: message }]);
    setInput('');
    setBusy(true);
    try {
      const { data } = await api.post('/chat', { message });
      setMessages((m) => [...m, { from: 'bot', text: data.reply, links: data.links, sources: data.sources }]);
      setSuggestions(data.suggestions ?? []);
      setHandoff(data.handoff && !silent ? message : null);
    } catch (err) {
      setMessages((m) => [...m, { from: 'bot', text: errorMessage(err) }]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    field.current?.focus();
    if (!started.current) {
      started.current = true;
      ask('hello', { silent: true }); // the greeting brings the first suggestions
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages, handoff]);

  // Back to the Chat button after closing: it only exists again once the panel is gone.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open && wasOpen.current) launcher.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = () => setOpen(false);

  // The admin area sits inside the shop layout; the customer chat has no place there.
  if (pathname.startsWith('/admin')) return null;

  return (
    <>
      {!open && (
        <button ref={launcher} type="button" onClick={() => setOpen(true)} className={`${btn.tag} fixed bottom-4 right-4 z-40 rounded-full px-4 py-3 max-sm:bottom-3 max-sm:right-3 max-sm:gap-1.5 max-sm:px-3.5 max-sm:py-2 max-sm:text-sm`}>
          <MessageCircle className="size-4 sm:size-5" aria-hidden="true" />Chat
        </button>
      )}
      {open && (
        <section role="dialog" aria-labelledby="chat-title" onKeyDown={(e) => e.key === 'Escape' && close()}
          className="fixed inset-x-2 bottom-2 z-50 flex max-h-[min(36rem,85dvh)] flex-col rounded-tag border border-line bg-ink shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96">
          <header className="flex items-start gap-3 border-b border-line p-4">
            <div className="flex-1">
              <h2 id="chat-title" className="font-condensed text-xl font-extrabold uppercase text-tag">Ask BettaHub</h2>
              <p className="text-xs text-mute">Answers come from our FAQ and shop details. To talk to a person, send photos or videos, <Link to="/account/messages" onClick={() => setOpen(false)} className={btn.link}>message the shop</Link>.</p>
            </div>
            <button type="button" onClick={close} className="inline-flex size-9 items-center justify-center rounded-tag text-tag hover:bg-shelf-2">
              <X className="size-5" aria-hidden="true" /><span className="sr-only">Close chat</span>
            </button>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            <ul role="log" aria-live="polite" aria-label="Conversation" className="flex flex-col gap-3">
              {messages.map((m, i) => <Bubble key={i} m={m} onLink={() => setOpen(false)} />)}
              {busy && <li className="mr-6 text-sm text-mute">Typing…</li>}
            </ul>
            {handoff && (
              <Handoff question={handoff} onSent={(text) => { setHandoff(null); setMessages((m) => [...m, { from: 'bot', text }]); }} />
            )}
            {suggestions.length > 0 && !busy && (
              <div className="flex flex-wrap gap-2" aria-label="Suggested questions">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line px-3 py-1.5 text-left text-sm text-glass hover:border-glass/50">{s}</button>
                ))}
              </div>
            )}
            <div ref={end} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex gap-2 border-t border-line p-3">
            <label htmlFor="chat-input" className="sr-only">Your question</label>
            <input id="chat-input" ref={field} value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} autoComplete="off"
              placeholder="Ask about shipping, payment, pickup…" className="min-w-0 flex-1 rounded-tag border border-line bg-shelf px-3 py-2.5 text-tag placeholder:text-mute/80 focus:outline-none focus-visible:border-glass" />
            <button type="submit" disabled={busy || !input.trim()} className={`${btn.tag} px-3.5`}>
              <Send className="size-4" aria-hidden="true" /><span className="sr-only">Send</span>
            </button>
          </form>
        </section>
      )}
    </>
  );
}
