/* eslint-disable react-refresh/only-export-components */
import { useId, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, LoaderCircle, Minus, PackageOpen, Plus, RotateCw, Star } from 'lucide-react';

const base = 'inline-flex items-center justify-center gap-2 rounded-tag font-semibold transition-[background-color,color,box-shadow,transform] duration-200 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45';
export const btn = {
  bid: `${base} bg-bid px-5 py-3 text-white hover:bg-bid-hover`,
  tag: `${base} bg-tag px-5 py-3 text-tag-ink shadow-tag hover:bg-tag-2`,
  ghost: `${base} border border-line px-4 py-2.5 text-glass hover:border-glass/50 hover:bg-shelf-2`,
  link: 'font-semibold text-glass underline decoration-glass/40 hover:decoration-glass',
};

export function Spinner({ label = 'Loading' }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-mute">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {label}…
    </span>
  );
}

export function LoadingBlock({ label }) {
  return <div className="flex min-h-48 items-center justify-center"><Spinner label={label} /></div>;
}

/** Gold-tinted placeholder cards while lots load, so the grid keeps its shape instead of a lone spinner. */
export function LotSkeletons({ count = 6, className = '', label = 'Loading lots' }) {
  return (
    <div role="status" aria-label={label} className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="animate-pulse rounded-xl border border-gold/15 bg-shelf-2/60 p-1.5 sm:p-2">
          <div className="aspect-square rounded-lg bg-gradient-to-br from-gold/15 to-shelf" />
          <div className="mx-auto mt-2 h-2 w-1/2 rounded bg-gold/25" />
          <div className="mx-auto mt-1.5 h-2.5 w-3/4 rounded bg-glass/10" />
          <div className="mx-auto mt-2 h-3 w-1/3 rounded bg-glass/10" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-tag border border-bid/50 bg-bid/10 p-5">
      <p className="flex items-center gap-2 font-semibold text-tag"><AlertTriangle className="size-5 text-bid-text" aria-hidden="true" />{message}</p>
      {onRetry && <button type="button" className={btn.ghost} onClick={onRetry}><RotateCw className="size-4" aria-hidden="true" />Try again</button>}
    </div>
  );
}

export function EmptyBlock({ title, titleAs: Title = 'p', children }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-tag border border-dashed border-line px-6 py-14 text-center">
      <PackageOpen className="size-8 text-mute" aria-hidden="true" />
      <Title className="text-lg font-semibold text-tag">{title}</Title>
      {children && <div className="max-w-md text-mute">{children}</div>}
    </div>
  );
}

/** Says out loud that the content is sample data, wherever a visitor could mistake it for real. */
export function SampleNote({ children = 'Sample listing' }) {
  return <span className="rounded-full border border-warn/40 px-2 py-0.5 text-xs font-semibold text-warn">{children}</span>;
}

export function Field({ label, error, hint, as = 'input', className = '', ...props }) {
  const id = useId();
  const Tag = as;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-tag">{label}</label>
      <Tag
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={`w-full rounded-tag border bg-shelf px-3.5 py-2.5 text-tag placeholder:text-mute/80 focus:outline-none focus-visible:border-glass ${error ? 'border-bid-text' : 'border-line'}`}
        {...props}
      />
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">{hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1.5 text-sm text-bid-text">{error}</p>}
    </div>
  );
}

export function PasswordField(props) {
  const [show, setShow] = useState(false);
  const id = useId();
  const { label, error, hint, ...rest } = props;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-tag">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={`w-full rounded-tag border bg-shelf py-2.5 pl-3.5 pr-12 text-tag focus:outline-none focus-visible:border-glass ${error ? 'border-bid-text' : 'border-line'}`}
          {...rest}
        />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-mute hover:text-tag">
          {show ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-sm text-mute">{hint}</p>}
      {error && <p id={`${id}-err`} className="mt-1.5 text-sm text-bid-text">{error}</p>}
    </div>
  );
}

export function QuantityStepper({ value, max, onChange, label, size = 'md' }) {
  const pad = size === 'sm' ? 'size-8' : 'size-10';
  return (
    <div className="inline-flex items-center rounded-tag border border-current/25" role="group" aria-label={label}>
      <button type="button" className={`${pad} flex items-center justify-center disabled:opacity-35`} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Decrease quantity"><Minus className="size-4" aria-hidden="true" /></button>
      <span className="min-w-8 text-center font-semibold tabular" aria-live="polite">{value}</span>
      <button type="button" className={`${pad} flex items-center justify-center disabled:opacity-35`} onClick={() => onChange(value + 1)} disabled={max !== undefined && value >= max} aria-label="Increase quantity"><Plus className="size-4" aria-hidden="true" /></button>
    </div>
  );
}

export function PageTitle({ children, sub }) {
  return (
    <header className="mb-6 mt-6 sm:mb-8 sm:mt-14">
      <h1 className="font-condensed text-3xl font-extrabold uppercase leading-[0.92] text-tag sm:text-6xl">{children}</h1>
      {sub && <p className="mt-2 max-w-2xl text-sm text-mute sm:mt-3 sm:text-lg">{sub}</p>}
    </header>
  );
}

export function Stars({ value, label }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} aria-hidden="true" className={`size-4 ${i <= Math.round(value) ? 'fill-warn text-warn' : 'text-line'}`} />)}
    </span>
  );
}

/** A numbered step heading (cart, checkout); a legend inside a fieldset, a heading elsewhere. */
export function StepTitle({ n, as: Tag = 'h2', children }) {
  return (
    <Tag className="mb-4 flex items-center gap-2.5 font-condensed text-lg font-extrabold uppercase text-tag sm:text-xl">
      <span className="flex size-6 items-center justify-center rounded-full bg-[#d6b26e] font-sans text-xs font-bold text-tag-ink">{n}</span>{children}
    </Tag>
  );
}

/** The panel each step sits in. */
export const stepPanel = 'rounded-2xl border border-line bg-shelf-2/40 p-4 sm:p-6';
