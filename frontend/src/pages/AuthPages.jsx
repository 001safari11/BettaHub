import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { errorMessage, fieldErrors } from '../lib/api.js';
import { btn, ErrorBlock, Field, PasswordField } from '../components/ui.jsx';

function AuthShell({ title, sub, children, footer }) {
  return (
    <div className="mx-auto grid max-w-md px-4 py-14">
      <h1 className="font-condensed text-5xl font-extrabold uppercase leading-[0.92] text-tag">{title}</h1>
      {sub && <p className="mt-3 text-mute">{sub}</p>}
      <div className="mt-8">{children}</div>
      {footer && <p className="mt-8 border-t border-line pt-6 text-mute">{footer}</p>}
    </div>
  );
}

export function LoginPage() {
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
      navigate(from && redirectTo === '/account' ? from : redirectTo, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setErrors(fieldErrors(err));
      setForm((f) => ({ ...f, password: '' }));
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Log in" sub="One login for customers and shop staff." footer={<>New to BettaHub? <Link to="/signup" className={btn.link}>Create an account</Link></>}>
      <form noValidate onSubmit={submit} className="space-y-5">
        {error && <ErrorBlock message={error} />}
        <Field label="Username or email" name="identifier" autoComplete="username" value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} error={errors.identifier} />
        <PasswordField label="Password" name="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} />
        <div className="flex items-center justify-between">
          <button type="submit" disabled={busy} className={btn.tag}>{busy ? 'Logging in…' : 'Log in'}</button>
          <Link to="/forgot-password" className={`${btn.link} text-sm`}>Forgot password?</Link>
        </div>
      </form>
      <p className="mt-6 flex gap-2 text-sm text-mute"><Info className="size-4 shrink-0" aria-hidden="true" />Demo accounts are listed in mock/README.md.</p>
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
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(null);
  const submit = (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
    setErr(null); setSent(true);
  };
  return (
    <AuthShell title="Reset password" sub="We'll email you a 6-digit code to set a new password." footer={<Link to="/login" className={btn.link}>Back to log in</Link>}>
      <div role="note" className="mb-6 flex gap-3 rounded-tag border border-warn/40 p-4 text-sm text-mute">
        <Info className="size-5 shrink-0 text-warn" aria-hidden="true" />
        <p>Pending configuration: OTP emails are sent through Brevo, which is not connected yet. No email will arrive.</p>
      </div>
      {sent ? (
        <p role="status" className="text-tag">Once email is connected, a code will be sent to <strong>{email}</strong> if it belongs to an account.</p>
      ) : (
        <form noValidate onSubmit={submit} className="space-y-5">
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={err} />
          <button type="submit" className={btn.tag}>Send code</button>
        </form>
      )}
    </AuthShell>
  );
}
