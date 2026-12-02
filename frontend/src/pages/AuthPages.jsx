import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Fish, Info, ShieldCheck, Trophy, Truck, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { btn, ErrorBlock, Field, LoadingBlock, PasswordField, Stars } from '../components/ui.jsx';
import SocialIcon from '../components/art/SocialIcon.jsx';
import { useDemo } from '../lib/useDemo.js';

const FACEBOOK_PROBLEM = {
  cancelled: 'Facebook login was cancelled. You can try again or use your email.',
  expired: 'That Facebook login took too long or was opened in another browser. Please try again.',
  'no-email': 'Your Facebook account has no email address, so we cannot make your account. Please sign up with your email instead.',
  staff: 'Shop staff log in with their username and password, not Facebook.',
  failed: 'Facebook did not answer. Please try again, or use your email.',
};

/** "Continue with Facebook", shown only once the shop has set up its Facebook app. */
function FacebookLogin({ next }) {
  const ready = useApi('/auth/providers').data?.facebook;
  const [search] = useSearchParams();
  const problem = FACEBOOK_PROBLEM[search.get('facebook')];
  if (!ready && !problem) return null;
  return (
    <div className="mb-6 space-y-4">
      {problem && <ErrorBlock message={problem} />}
      {ready && (
        <>
          <a href={`/api/auth/facebook?next=${encodeURIComponent(next)}`}
            className="flex w-full items-center justify-center gap-2 rounded-tag bg-[#1877F2] px-4 py-3 font-semibold text-white hover:bg-[#166fe5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            <SocialIcon platform="facebook" className="size-5" />Continue with Facebook
          </a>
          <p className="flex items-center gap-3 text-sm text-mute before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or with your email</p>
        </>
      )}
    </div>
  );
}

/** Facebook sends the buyer back here with a session cookie: swap it for a login, then go on. */
export function FacebookDonePage() {
  const { acceptSession } = useAuth();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  useEffect(() => {
    const next = search.get('next') ?? '';
    api.post('/auth/refresh')
      .then(({ data }) => {
        acceptSession(data);
        navigate(next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
      })
      .catch(() => navigate('/login?facebook=failed', { replace: true }));
  }, [acceptSession, navigate, search]);
  return <div className="mx-auto max-w-md px-4 py-20"><LoadingBlock label="Logging you in with Facebook" /></div>;
}

function AuthShell({ title, sub, children, footer, aside }) {
  const form = (
    <div className="mx-auto w-full max-w-md">
      <h1 className="font-condensed text-5xl font-extrabold uppercase leading-[0.92] text-tag">{title}</h1>
      {sub && <p className="mt-3 text-mute">{sub}</p>}
      <div className="mt-8">{children}</div>
      {footer && <p className="mt-8 border-t border-line pt-6 text-mute">{footer}</p>}
    </div>
  );
  if (!aside) return <div className="px-4 py-14">{form}</div>;
  return <div className="mx-auto grid max-w-6xl items-start gap-14 px-4 py-14 sm:px-6 lg:grid-cols-2">{form}{aside}</div>;
}

const PROMISES = [
  [ShieldCheck, 'Live arrival guarantee', 'If a fish arrives dead, send an unboxing video and we refund or replace it.'],
  [Fish, 'The fish you see is the fish you get', 'Every betta is its own lot, photographed and described before it is listed.'],
  [Truck, 'Packed to travel', 'Oxygenated bag in an insulated box, by Lalamove, J&T Express or LBC.'],
  [Wallet, 'Pay your way', 'GCash, bank transfer, QR Ph or cash on delivery.'],
];

const AWARDS = [
  {
    event: 'BEP Mindanao 5th Leg', titles: ['Best of Show', 'Crowntail Longfin Category Champion'], team: 'TNBH', date: 'August 4, 2026',
    photo: '/awards/bep-mindanao-2026.jpg', alt: 'Best of Show and Crowntail Longfin Category Champion trophies beside the winning betta in its show tank',
  },
];

/** Why buy here: real buyer reviews (never the owner's samples) and the shop's own promises. */
function TrustPanel() {
  const { data } = useApi('/testimonials');
  const reviews = data && !data.sample ? data.items : [];
  return (
    <aside aria-label="Why buyers trust BettaHub" className="rounded-tag border border-line bg-shelf p-8">
      <h2 className="font-condensed text-3xl font-extrabold uppercase leading-none text-tag">Bettas bred with care, shipped with a guarantee</h2>
      <ul className="mt-6 space-y-5">
        {PROMISES.map(([Icon, title, text]) => (
          <li key={title} className="flex gap-3">
            <Icon className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden="true" />
            <span><span className="block font-semibold text-tag">{title}</span><span className="text-mute">{text}</span></span>
          </li>
        ))}
      </ul>
      <div className="mt-8 border-t border-line pt-6">
        <h3 className="flex items-center gap-2 font-semibold text-tag"><Trophy className="size-5 text-warn" aria-hidden="true" />Winning history</h3>
        {AWARDS.map((a) => (
          <figure key={a.event} className="mt-4">
            <img src={a.photo} alt={a.alt} loading="lazy" className="w-full rounded-tag border border-line" />
            <figcaption className="mt-3">
              <span className="block font-semibold text-tag">{a.event}</span>
              <span className="block text-mute">{a.titles.join(' · ')}</span>
              <span className="block text-sm text-mute">Team {a.team} · {a.date}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {reviews.length > 0 && (
        <div className="mt-8 space-y-6 border-t border-line pt-6">
          <p className="text-sm text-mute">From verified buyers' reviews</p>
          {reviews.map((t) => (
            <figure key={t.id}>
              <Stars value={t.rating} label={`${t.rating} out of 5`} />
              <blockquote className="mt-2 text-lg leading-snug text-tag">“{t.quote}”</blockquote>
              <figcaption className="mt-2 text-sm text-mute">{t.name} · {t.role}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </aside>
  );
}

export function LoginPage() {
  const demo = useDemo();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!form.identifier.trim()) local.identifier = 'Enter your username or email.';
    if (!form.password) local.password = 'Enter your password.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true); setError(null);
    try {
      const redirectTo = await login(form.identifier, form.password);
      const from = location.state?.from;
      // Back to the page that asked for a login, if this role may open it.
      const allowed = from && (redirectTo === '/admin' ? from.startsWith('/admin') : !from.startsWith('/admin'));
      navigate(allowed ? from : redirectTo, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
      setForm((f) => ({ ...f, password: '' }));
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Log in" sub="One login for customers and shop staff." aside={<TrustPanel />} footer={<>New to BettaHub? <Link to="/signup" className={btn.link}>Create an account</Link></>}>
      <FacebookLogin next={location.state?.from && !location.state.from.startsWith('/admin') ? location.state.from : '/'} />
      <form noValidate onSubmit={submit} className="space-y-5">
        {error && <ErrorBlock message={error} />}
        <Field label="Username or email" name="identifier" autoComplete="username" value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} error={errors.identifier} />
        <PasswordField label="Password" name="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
        <div className="flex items-center justify-between">
          <button type="submit" disabled={busy} className={btn.tag}>{busy ? 'Logging in…' : 'Log in'}</button>
          <Link to="/forgot-password" className={`${btn.link} text-sm`}>Forgot password?</Link>
        </div>
      </form>
      {demo && <p className="mt-6 flex gap-2 text-sm text-mute"><Info className="size-4 shrink-0" aria-hidden="true" />Demo accounts are listed in mock/README.md.</p>}
    </AuthShell>
  );
}

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', username: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const local = {};
    if (!form.fullName.trim()) local.fullName = 'Enter your full name.';
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(form.username.trim())) local.username = 'Use 3–30 letters, numbers or underscores.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) local.email = 'Enter a valid email address.';
    if (form.password.length < 8) local.password = 'Use at least 8 characters.';
    if (form.confirm !== form.password) local.confirm = 'The passwords do not match.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true); setError(null);
    try {
      const { confirm: _c, ...body } = form;
      navigate(await signup(body), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Create an account" sub="Save addresses, track orders and book pickup or a care consultation." footer={<>Already have an account? <Link to="/login" className={btn.link}>Log in</Link></>}>
      <FacebookLogin next="/account" />
      <form noValidate onSubmit={submit} className="space-y-5">
        {error && <ErrorBlock message={error} />}
        <Field label="Full name" name="fullName" autoComplete="name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} />
        <Field label="Username" name="username" autoComplete="username" value={form.username} onChange={set('username')} error={errors.username} hint="Letters, numbers and underscores. You can log in with this or your email." />
        <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
        <PasswordField label="Password" name="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} hint="At least 8 characters." />
        <PasswordField label="Confirm password" name="confirm" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        <button type="submit" disabled={busy} className={btn.tag}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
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
