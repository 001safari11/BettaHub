import { useId, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../lib/api.js';

/** "Notify me": leave an email, get one email when the next fish is listed. `compact` is one small row (the homepage showcase card). */
export default function NotifyForm({ className = '', compact = false }) {
  const id = useId();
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
    return <p role="status" className={`flex items-center gap-2 font-semibold text-gold ${compact ? 'text-xs' : 'text-sm'} ${className}`}><Check className="size-4" aria-hidden="true" />Done! We'll email you once when new fish arrive.</p>;
  }
  const note = 'One email only, then we delete your address.';
  return (
    <form onSubmit={submit} className={className} noValidate>
      <label htmlFor={id} className={compact ? 'sr-only' : 'flex items-center gap-2 text-sm font-semibold text-tag'}>
        {!compact && <BellRing className="size-4 text-gold" aria-hidden="true" />}Tell me when new fish arrive
      </label>
      <div className={`flex gap-2 ${compact ? 'gap-1.5' : 'mt-2'}`}>
        <input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
          aria-invalid={Boolean(state.error)} aria-describedby={`${id}-note`}
          className={`min-w-0 flex-1 rounded-full border border-gold/30 bg-ink/60 text-tag placeholder:text-mute focus:border-gold focus:outline-none ${compact ? 'px-3 py-1 text-xs lg:py-1.5' : 'px-4 py-2 text-sm'}`} />
        <button type="submit" disabled={state.busy} className={`shrink-0 rounded-full bg-gradient-to-r from-gold to-gold-2/80 font-bold text-tag-ink disabled:opacity-60 ${compact ? 'px-3 py-1 text-xs lg:py-1.5' : 'px-4 py-2 text-sm'}`}>
          {state.busy ? 'Saving…' : 'Notify me'}
        </button>
      </div>
      <p id={`${id}-note`} className={`${compact ? (state.error ? 'mt-1 text-[10px]' : 'sr-only') : 'mt-1.5 text-xs'} ${state.error ? 'text-bid-text' : 'text-mute'}`}>{state.error ?? note}</p>
    </form>
  );
}
