import { useState } from 'react';
import { Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { btn, Field } from './ui.jsx';

/** Shown only to customers who received this product and haven't reviewed it yet. */
export default function ReviewForm({ product, onPosted }) {
  const { user } = useAuth();
  const mine = useApi(user?.role === 'customer' ? '/account/reviews' : null);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState('');
  const [state, setState] = useState({ busy: false, error: null, fields: {}, done: false });

  const canReview = mine.data?.reviewable.some((p) => p.productId === product.id);
  if (state.done) return <p role="status" className="mt-6 rounded-tag border border-ok/40 p-4 font-semibold text-ok">Thanks! Your review is live.</p>;
  if (!canReview) return null;

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, fields: {}, done: false });
    try {
      await api.post(`/products/${product.slug}/reviews`, { rating, body });
      setState({ busy: false, error: null, fields: {}, done: true });
      onPosted();
    } catch (err) {
      setState({ busy: false, error: errorMessage(err), fields: fieldErrors(err), done: false });
    }
  };

  const shown = hover || rating;
  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-xl space-y-4 rounded-tag border border-line p-5">
      <h3 className="font-condensed text-xl font-extrabold uppercase text-tag">Review your {product.name}</h3>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-tag">Rating</legend>
        <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" />
              <Star aria-hidden="true" className={`size-8 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-glass ${n <= shown ? 'fill-warn text-warn' : 'text-line'}`} />
              <span className="sr-only">{n} star{n > 1 ? 's' : ''}</span>
            </label>
          ))}
        </div>
        {state.fields.rating && <p className="mt-1.5 text-sm text-bid-text">{state.fields.rating}</p>}
      </fieldset>
      <Field as="textarea" rows={3} label="Your review" value={body} onChange={(e) => setBody(e.target.value)} error={state.fields.body} maxLength={1000}
        hint="How did it arrive? How is it settling in? Shown with your first name and last initial." />
      {state.error && !Object.keys(state.fields).length && <p role="alert" className="text-sm text-bid-text">{state.error}</p>}
      <button type="submit" disabled={state.busy} className={btn.tag}>{state.busy ? 'Posting…' : 'Post review'}</button>
    </form>
  );
}
