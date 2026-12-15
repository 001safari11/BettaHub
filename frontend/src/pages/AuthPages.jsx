import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Fish, Info, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors, refreshSession } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { btn, ErrorBlock, Field, LoadingBlock, PasswordField, Stars } from '../components/ui.jsx';
import SocialIcon from '../components/art/SocialIcon.jsx';
import BettaArt from '../components/art/BettaArt.jsx';
import { useDemo } from '../lib/useDemo.js';

const LABEL = { facebook: 'Facebook', google: 'Google' };
const socialProblem = (name, reason) => ({
  cancelled: `${LABEL[name]} login was cancelled. You can try again or use your email.`,
  expired: `That ${LABEL[name]} login took too long or was opened in another browser. Please try again.`,
  'no-email': `Your ${LABEL[name]} account has no confirmed email address, so we cannot make your account. Please sign up with your email instead.`,
  staff: `Shop staff log in with their username and password, not ${LABEL[name]}.`,
  failed: `${LABEL[name]} did not answer. Please try again, or use your email.`,
})[reason];

/** Google's four-colour "G". */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** "Continue with Google / Facebook", each shown only once the shop has set up its keys. */
function SocialLogin({ next, glass = false }) {
  const ready = useApi('/auth/providers').data ?? {};
  const [search] = useSearchParams();
  const problem = ['google', 'facebook'].map((n) => search.get(n) && socialProblem(n, search.get(n))).find(Boolean);
  if (!ready.google && !ready.facebook && !problem) return null;
  const href = (name) => `/api/auth/${name}?next=${encodeURIComponent(next)}`;
  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
  if (glass) {
    const glassBtn = `flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-tag transition-colors duration-300 hover:border-gold/50 hover:bg-white/[0.08] ${focus}`;
    return (
      <div className="mt-7">
        {problem && <div className="mb-4"><ErrorBlock message={problem} /></div>}
        {(ready.google || ready.facebook) && (
          <>
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.12em] text-mute before:h-px before:flex-1 before:bg-white/10 after:h-px after:flex-1 after:bg-white/10">or continue with</p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              {ready.facebook && <a href={href('facebook')} className={glassBtn}><SocialIcon platform="facebook" className="size-5 text-[#4d8ff7]" />Facebook</a>}
              {ready.google && <a href={href('google')} className={glassBtn}><GoogleMark />Google</a>}
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="mb-6 space-y-3">
      {problem && <ErrorBlock message={problem} />}
      {ready.facebook && (
        <a href={href('facebook')} className={`flex w-full items-center justify-center gap-2 rounded-tag bg-[#1877F2] px-4 py-3 font-semibold text-white hover:bg-[#166fe5] ${focus}`}>
          <SocialIcon platform="facebook" className="size-5" />Continue with Facebook
        </a>
      )}
      {ready.google && (
        <a href={href('google')} className={`flex w-full items-center justify-center gap-2.5 rounded-tag bg-white px-4 py-3 font-semibold text-[#1f1f1f] hover:bg-[#f1f3f4] ${focus}`}>
          <GoogleMark />Continue with Google
        </a>
      )}
      {(ready.google || ready.facebook) && (
        <p className="flex items-center gap-3 pt-1 text-sm text-mute before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or with your email</p>
      )}
    </div>
  );
}

/** Google or Facebook sends the buyer back here with a session cookie: swap it for a login, then go on. */
export function SocialDonePage({ provider }) {
  const { acceptSession } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  useEffect(() => {
    const next = search.get('next') ?? '';
    refreshSession() // shared, so a refresh the page starts at the same time cannot end this session
      .then((data) => {
        acceptSession(data);
        navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
      })
      .catch(() => navigate(`/login?${provider}=failed`, { replace: true }));
  }, [acceptSession, navigate, search, provider]);
  return <div className="mx-auto max-w-md px-4 py-20"><LoadingBlock label={`Logging you in with ${LABEL[provider]}`} /></div>;
}

/**
 * Log in (or sign up) with a 6-digit code sent to the email: no password to remember, and one email is
 * one account. A new email is asked for a name along with the code. Calls onDone with the login answer.
 */
function EmailCodeForm({ onDone, formClass = 'space-y-5', submitClass = btn.tag, submitLabel = 'Send code' }) {
  const [step, setStep] = useState('email'); // email → code
  const [form, setForm] = useState({ email: '', code: '', fullName: '' });
  const [sent, setSent] = useState(null); // { message, isNew, demo? }
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const run = async (local, call) => {
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true); setError(null);
    try { await call(); } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
    } finally { setBusy(false); }
  };

  const sendCode = (e) => {
    e.preventDefault();
    run(/^\S+@\S+\.\S+$/.test(form.email.trim()) ? {} : { email: 'Enter a valid email address.' }, async () => {
      setSent((await api.post('/auth/email/start', { email: form.email })).data);
      setForm((f) => ({ ...f, code: '' }));
      setStep('code');
    });
  };

  const logIn = (e) => {
    e.preventDefault();
    const local = {};
    if (!/^\d{6}$/.test(form.code.trim())) local.code = 'Enter the 6-digit code.';
    if (sent.isNew && !form.fullName.trim()) local.fullName = 'Enter your full name.';
    run(local, async () => {
      const body = { email: form.email, code: form.code, ...(sent.isNew && { fullName: form.fullName }) };
      onDone((await api.post('/auth/email/verify', body)).data);
    });
  };

  if (step === 'email') {
    return (
      <form noValidate onSubmit={sendCode} className={formClass}>
        {error && <ErrorBlock message={error} />}
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@gmail.com" value={form.email} onChange={set('email')} error={errors.email} hint="We'll email you a 6-digit code. No password needed." />
        <button type="submit" disabled={busy} className={submitClass}>{busy ? 'Sending code…' : submitLabel}</button>
      </form>
    );
  }
  return (
    <form noValidate onSubmit={logIn} className={formClass}>
      <p role="status" className="text-tag">We sent a 6-digit code to <strong className="break-all">{form.email.trim()}</strong>. Check your inbox (and Spam). It expires in 10 minutes.</p>
      {sent.demo && (
        <div role="note" className="flex gap-3 rounded-tag border border-warn/40 p-4 text-sm text-mute">
          <Info className="size-5 shrink-0 text-warn" aria-hidden="true" />
          <p>Demo mode: email is not connected yet, so here is your code instead: <strong className="font-mono text-tag">{sent.demo.code}</strong></p>
        </div>
      )}
      {error && <ErrorBlock message={error} />}
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code} onChange={set('code')} error={errors.code} />
      {sent.isNew && <Field label="Full name" name="fullName" autoComplete="name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} hint="New to BettaHub: this makes your account." />}
      <button type="submit" disabled={busy} className={submitClass}>{busy ? 'Checking…' : sent.isNew ? 'Create account' : 'Log in'}</button>
      <button type="button" className={`${btn.link} block text-sm`} onClick={() => { setStep('email'); setError(null); setErrors({}); }}>Use a different email or send a new code</button>
    </form>
  );
}

function AuthShell({ title, sub, eyebrow, children, footer, aside }) {
  const form = (
    <div className="mx-auto w-full max-w-md">
      {eyebrow && <p className="mb-4 font-condensed text-sm font-bold uppercase tracking-[0.1em] text-mute">{eyebrow}</p>}
      <h1 className="font-condensed text-3xl font-extrabold uppercase leading-[0.92] text-tag sm:text-5xl">{title}</h1>
      {sub && <p className="mt-3 text-mute">{sub}</p>}
      <div className="mt-8">{children}</div>
      {footer && <p className="mt-8 border-t border-line pt-6 text-mute">{footer}</p>}
    </div>
  );
  if (!aside) return <div className="px-4 py-14">{form}</div>;
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
      <div className="grid overflow-hidden rounded-tag border border-line lg:grid-cols-[1.1fr_1fr]">
        <div className="flex items-center px-6 py-12 sm:px-12 lg:order-2 lg:py-16">{form}</div>
        {aside}
      </div>
    </div>
  );
}

const PROMISES = [
  [ShieldCheck, 'Live arrival guarantee', 'Arrives dead? Send an unboxing video and we refund or replace it.'],
  [Fish, 'Every fish its own lot', 'The betta in the photo is the betta you receive.'],
  [Truck, 'Packed to travel', 'Oxygenated bag in an insulated box, by Lalamove, J&T or LBC.'],
  [Wallet, 'Pay your way', 'GCash, bank transfer, QR Ph or cash on delivery.'],
];

const STUDIO_LIGHT = { background: 'radial-gradient(ellipse 60% 45% at 50% 22%, rgb(221 231 234 / 0.16), rgb(221 231 234 / 0.04) 55%, transparent 80%)' };

/** Why buy here: the shop's own promises and one real buyer review (never the owner's samples). */
function TrustPanel() {
  const { data } = useApi('/testimonials');
  const review = data && !data.sample ? data.items[0] : null;
  return (
    <aside aria-label="Why buyers trust BettaHub" className="relative flex flex-col border-t border-line bg-shelf px-6 py-12 sm:px-12 lg:order-1 lg:border-r lg:border-t-0 lg:py-16" style={STUDIO_LIGHT}>
      <BettaArt art={{ body: '#c0392b', fin: '#2f5fd0', edge: '#1b2a4a' }} tail="halfmoon" className="mx-auto w-56 drop-shadow-[0_0_40px_rgb(221_231_234_/_0.15)]" />
      <p className="mt-8 font-condensed text-sm font-bold uppercase tracking-[0.1em] text-mute">Why buyers come back</p>
      <h2 className="mt-3 font-condensed text-2xl sm:text-4xl font-extrabold uppercase leading-none text-tag">Bred with care.<br />Shipped with a guarantee.</h2>
      <ul className="mt-10 grid gap-px overflow-hidden rounded-tag border border-line bg-line sm:grid-cols-2">
        {PROMISES.map(([Icon, title, text]) => (
          <li key={title} className="bg-shelf p-5">
            <Icon className="size-5 text-glass" aria-hidden="true" />
            <span className="mt-3 block font-semibold text-tag">{title}</span>
            <span className="mt-1 block text-sm text-mute">{text}</span>
          </li>
        ))}
      </ul>
      {review && (
        <figure className="mt-10">
          <Stars value={review.rating} label={`${review.rating} out of 5`} />
          <blockquote className="mt-3 text-base leading-snug sm:text-xl text-tag">“{review.quote}”</blockquote>
          <figcaption className="mt-3 text-sm text-mute">{review.name} · {review.role} · Verified buyer</figcaption>
        </figure>
      )}
    </aside>
  );
}

const glassInputs = '[&_input]:rounded-xl [&_input]:bg-white/[0.04] [&_input]:py-3';
const goldButton = 'group flex w-full items-center justify-center gap-2 rounded-xl bg-gold px-5 py-3.5 font-condensed text-lg font-extrabold uppercase tracking-[0.04em] text-tag-ink shadow-[0_12px_28px_-12px_rgb(214_178_110/0.7)] transition-colors duration-300 hover:bg-gold-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-70';

export function LoginPage() {
  const demo = useDemo();
  const { login, acceptSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [withPassword, setWithPassword] = useState(false);
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Back to the page that asked for a login, if this role may open it.
  const goOn = (redirectTo) => {
    const from = location.state?.from;
    const allowed = from && (redirectTo === '/admin' ? from.startsWith('/admin') : !from.startsWith('/admin'));
    navigate(allowed ? from : redirectTo, { replace: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!form.identifier.trim()) local.identifier = 'Enter your username or email.';
    if (!form.password) local.password = 'Enter your password.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true); setError(null);
    try {
      goOn(await login(form.identifier, form.password));
    } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
      setForm((f) => ({ ...f, password: '' }));
    } finally { setBusy(false); }
  };

  const next = location.state?.from && !location.state.from.startsWith('/admin') ? location.state.from : '/';
  return (
    <section className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden px-4 py-14 sm:py-20">
      <GoldRibbons />
      <div className="relative w-full max-w-md">
        {/* Frosted glass, lit at the top edge like the shop's photo frames; gold brackets at two corners. */}
        <div className="relative rounded-3xl border border-white/12 bg-[rgb(20_20_22/0.42)] p-7 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.85),inset_0_1px_0_rgb(255_255_255/0.12)] backdrop-blur-2xl backdrop-saturate-150 sm:p-10">
          <span aria-hidden="true" className="pointer-events-none absolute -left-px -top-px size-10 rounded-tl-3xl border-l-2 border-t-2 border-gold/70" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-px -right-px size-10 rounded-br-3xl border-b-2 border-r-2 border-gold/70" />
          <h1 className="font-condensed text-4xl font-extrabold uppercase leading-[0.92] text-tag sm:text-5xl">Welcome <span className="text-gold">back</span></h1>
          <p className="mt-3 text-mute">Log in to track your orders, saved addresses and bookings.</p>
          {!withPassword && (
            <EmailCodeForm onDone={(data) => goOn(acceptSession(data))} formClass={`mt-8 space-y-5 ${glassInputs}`} submitClass={goldButton} submitLabel="Email me a code" />
          )}
          {withPassword && <form noValidate onSubmit={submit} className={`mt-8 space-y-5 ${glassInputs}`}>
            {error && <ErrorBlock message={error} />}
            <Field label="Username or email" name="identifier" autoComplete="username" placeholder="you@example.com" value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} error={errors.identifier} />
            <div>
              <PasswordField label="Password" name="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
              <Link to="/forgot-password" className="mt-2 inline-block text-sm font-semibold text-mute underline decoration-white/20 underline-offset-4 hover:text-gold hover:decoration-gold">Forgot password?</Link>
            </div>
            <button type="submit" disabled={busy} className={goldButton}>
              {busy ? 'Logging in…' : <>Log in<ArrowRight className="size-5 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true" /></>}
            </button>
          </form>}
          <button type="button" onClick={() => { setWithPassword(!withPassword); setError(null); setErrors({}); }}
            className="mt-4 text-sm font-semibold text-mute underline decoration-white/20 underline-offset-4 hover:text-gold hover:decoration-gold">
            {withPassword ? 'Log in with an email code instead' : 'Log in with a password instead'}
          </button>
          <SocialLogin next={next} glass />
          <p className="mt-8 text-center text-mute">New to BettaHub? <Link to="/signup" className="font-semibold text-gold underline decoration-gold/40 underline-offset-4 hover:decoration-gold">Create an account</Link></p>
          {demo && <p className="mt-6 flex gap-2 text-sm text-mute"><Info className="size-4 shrink-0" aria-hidden="true" />Demo accounts are listed in mock/README.md.</p>}
        </div>
        <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-mute">
          {PROMISES.slice(0, 3).map(([Icon, title]) => (
            <li key={title} className="flex items-center gap-1.5"><Icon className="size-4 text-gold" aria-hidden="true" />{title}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Gold silk ribbons drifting slowly behind the login card. */
function GoldRibbons() {
  const ribbons = [
    ['M-200 640 C 200 420, 520 760, 900 520 S 1500 260, 1900 380', 150, 0.55],
    ['M-200 820 C 260 600, 640 900, 1040 680 S 1560 520, 1900 620', 90, 0.4],
    ['M-200 200 C 300 360, 620 80, 980 240 S 1520 420, 1900 180', 120, 0.35],
    ['M-200 470 C 240 300, 560 600, 960 380 S 1500 120, 1900 260', 34, 0.8],
  ];
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink">
      <svg viewBox="0 0 1700 1000" preserveAspectRatio="xMidYMid slice" className="ribbon-drift size-full">
        <defs>
          <linearGradient id="ribbon-gold" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#0b0b0c" />
            <stop offset="0.35" stopColor="#8a6a32" />
            <stop offset="0.5" stopColor="#f0d49a" />
            <stop offset="0.65" stopColor="#b8893f" />
            <stop offset="1" stopColor="#0b0b0c" />
          </linearGradient>
          <filter id="ribbon-soft"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        {ribbons.map(([d, w, o]) => (
          <g key={d} opacity={o}>
            <path d={d} fill="none" stroke="#000" strokeWidth={w + 30} strokeLinecap="round" opacity="0.7" filter="url(#ribbon-soft)" />
            <path d={d} fill="none" stroke="url(#ribbon-gold)" strokeWidth={w} strokeLinecap="round" />
            <path d={d} fill="none" stroke="#fff3d6" strokeWidth={Math.max(2, w * 0.04)} strokeLinecap="round" opacity="0.5" transform={`translate(0 ${-w * 0.3})`} />
          </g>
        ))}
      </svg>
      {/* Keep the middle dark so the card reads, and fade the edges into the shop's black. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_45%_55%_at_50%_50%,rgb(11_11_12/0.55),transparent_80%),linear-gradient(to_bottom,rgb(11_11_12/0.6),transparent_25%,transparent_75%,rgb(11_11_12/0.8))]" />
    </div>
  );
}

export function SignupPage() {
  const { acceptSession } = useAuth();
  const navigate = useNavigate();
  return (
    <AuthShell title="Create an account" sub="Save addresses, track orders and book pickup or a care consultation." footer={<>Already have an account? <Link to="/login" className={btn.link}>Log in</Link></>}>
      <SocialLogin next="/account" />
      <EmailCodeForm onDone={(data) => navigate(acceptSession(data), { replace: true })} />
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [step, setStep] = useState('email'); // email → code → done
  const [form, setForm] = useState({ email: '', code: '', newPassword: '', confirm: '' });
  const [sent, setSent] = useState(null); // { message, demo? }
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const run = async (local, call) => {
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true); setError(null);
    try { await call(); } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
    } finally { setBusy(false); }
  };

  const sendCode = (e) => {
    e.preventDefault();
    const local = /^\S+@\S+\.\S+$/.test(form.email.trim()) ? {} : { email: 'Enter a valid email address.' };
    run(local, async () => {
      setSent((await api.post('/auth/password/forgot', { email: form.email })).data);
      setStep('code');
    });
  };

  const resetPassword = (e) => {
    e.preventDefault();
    const local = {};
    if (!/^\d{6}$/.test(form.code.trim())) local.code = 'Enter the 6-digit code.';
    if (form.newPassword.length < 8) local.newPassword = 'Use at least 8 characters.';
    if (form.confirm !== form.newPassword) local.confirm = 'The passwords do not match.';
    run(local, async () => {
      const { confirm: _c, ...body } = form;
      await api.post('/auth/password/reset', body);
      setStep('done');
    });
  };

  return (
    <AuthShell title="Reset password" sub="We'll email you a 6-digit code to set a new password." footer={<Link to="/login" className={btn.link}>Back to log in</Link>}>
      {step === 'email' && (
        <form noValidate onSubmit={sendCode} className="space-y-5">
          {error && <ErrorBlock message={error} />}
          <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
          <button type="submit" disabled={busy} className={btn.tag}>{busy ? 'Sending…' : 'Send code'}</button>
        </form>
      )}
      {step === 'code' && (
        <form noValidate onSubmit={resetPassword} className="space-y-5">
          <p role="status" className="text-tag">{sent.message}</p>
          {sent.demo && (
            <div role="note" className="flex gap-3 rounded-tag border border-warn/40 p-4 text-sm text-mute">
              <Info className="size-5 shrink-0 text-warn" aria-hidden="true" />
              <p>Demo mode: email is not connected yet, so here is your code instead: <strong className="font-mono text-tag">{sent.demo.code}</strong></p>
            </div>
          )}
          {error && <ErrorBlock message={error} />}
          <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code} onChange={set('code')} error={errors.code} />
          <PasswordField label="New password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} error={errors.newPassword} hint="At least 8 characters." />
          <PasswordField label="Confirm new password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
          <button type="submit" disabled={busy} className={btn.tag}>{busy ? 'Saving…' : 'Set new password'}</button>
          <button type="button" className={`${btn.link} block text-sm`} onClick={() => { setStep('email'); setError(null); setErrors({}); }}>Use a different email or send a new code</button>
        </form>
      )}
      {step === 'done' && (
        <div className="space-y-5">
          <p role="status" className="text-tag">Password updated. You can now log in with your new password.</p>
          <Link to="/login" className={btn.tag}>Log in</Link>
        </div>
      )}
    </AuthShell>
  );
}
