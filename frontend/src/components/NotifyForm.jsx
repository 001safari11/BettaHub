import { useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../lib/api.js';

/** "Notify me": leave an email, get one email when the next fish is listed. */
export default function NotifyForm({ className = '' }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ busy: false, error: null, done: false });

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, done: false });
    try {
      await api.post('/new-fish-alerts', { email });
      setState({ busy: false, error: null, done: true });
    } catch (err) {
      setState({ busy: false, error: fieldErrors(err).email ?? errorMessage(err), done: false });
    }
  };

  if (state.done) {
    return <p role="status" className={`flex items-center gap-2 text-sm font-semibold text-gold ${className}`}><Check className="size-4" aria-hidden="true" />Done! We'll email you once when new fish arrive.</p>;
  }
  return (
    <form onSubmit={submit} className={className} noValidate>
      <label htmlFor="notify-email" className="flex items-center gap-2 text-sm font-semibold text-tag"><BellRing className="size-4 text-gold" aria-hidden="true" />Tell me when new fish arrive</label>
      <div className="mt-2 flex gap-2">
        <input id="notify-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
          aria-invalid={Boolean(state.error)} aria-describedby="notify-note"
          className="min-w-0 flex-1 rounded-full border border-gold/30 bg-ink/60 px-4 py-2 text-sm text-tag placeholder:text-mute focus:border-gold focus:outline-none" />
        <button type="submit" disabled={state.busy} className="shrink-0 rounded-full bg-gradient-to-r from-gold to-gold-2/80 px-4 py-2 text-sm font-bold text-tag-ink disabled:opacity-60">
          {state.busy ? 'Saving…' : 'Notify me'}
        </button>
      </div>
      <p id="notify-note" className={`mt-1.5 text-xs ${state.error ? 'text-bid-text' : 'text-mute'}`}>{state.error ?? 'One email only, then we delete your address.'}</p>
    </form>
  );
}
