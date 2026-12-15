import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MessageCircle, Send } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { btn, EmptyBlock, ErrorBlock, Field, LoadingBlock, PageTitle, SampleNote } from '../components/ui.jsx';
import { openChat } from '../lib/chat.js';
import { useAuth } from '../context/AuthContext.jsx';
import SocialIcon from '../components/art/SocialIcon.jsx';

const prose = 'max-w-prose space-y-4 text-[15px] leading-relaxed text-glass sm:text-lg [&_h2]:mt-8 sm:[&_h2]:mt-10 [&_h2]:font-condensed [&_h2]:text-xl sm:[&_h2]:text-3xl [&_h2]:font-extrabold [&_h2]:uppercase [&_h2]:text-tag';

/** A reminder for the shop owner: shown only to admins, never to buyers. */
function OwnerNote({ children }) {
  const { user } = useAuth();
  if (user?.role !== 'admin') return null;
  return <p className="text-base text-warn"><span className="font-semibold">Only you see this: </span>{children}</p>;
}

export function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <PageTitle sub="A shop that only does bettas.">About BettaHub</PageTitle>
      <div className={prose}>
        <p>BettaHub sells live betta fish and the supplies to keep them, from first-time keepers buying one veiltail to breeders buying matched pairs.</p>
        <p>Every fish is listed as its own lot, with its tail type, color, sex, age and size, so you know exactly which animal you are buying.</p>
        <h2 id="shipping">Shipping live fish</h2>
        <p>Fish ship Monday to Wednesday in individual oxygenated bags inside insulated boxes. Choose Lalamove for same-day Metro Manila delivery, or J&T Express or LBC elsewhere. See <Link to="/policies/shipping" className={btn.link}>shipping information</Link>.</p>
        <h2>Pickup and care consultations</h2>
        <p>Prefer to collect in person? Book an order pickup appointment. New to bettas or dealing with fin rot? Book a care consultation and talk to us about tank setup, illness or breeding.</p>
        <OwnerNote>the shop story, shipping days and pickup details on this page are starter text. Ask for them to be changed to yours.</OwnerNote>
      </div>
    </div>
  );
}

function ContactForm() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ busy: false, error: null, done: null });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, done: null });
    try {
      const res = await api.post('/contact', form);
      setState({ busy: false, error: null, done: res.data.message });
      setErrors({});
      setForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setErrors(fieldErrors(err));
      setState({ busy: false, error: errorMessage(err), done: null });
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      {state.done && <p role="status" className="rounded-tag border border-ok/40 p-4 font-semibold text-ok">{state.done}</p>}
      {state.error && <ErrorBlock message={state.error} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
        <Field label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
      </div>
      <Field label="Subject (optional)" value={form.subject} onChange={set('subject')} error={errors.subject} />
      <Field as="textarea" rows={5} label="Message" value={form.message} onChange={set('message')} error={errors.message} />
      <button type="submit" disabled={state.busy} className={btn.tag}><Send className="size-4" aria-hidden="true" />{state.busy ? 'Sending…' : 'Send message'}</button>
    </form>
  );
}

export function ContactPage() {
  const faqs = useApi('/faqs');
  const isAdmin = useAuth().user?.role === 'admin';
  const social = useApi('/store-info').data?.social ?? [];
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <PageTitle sub="Questions about a lot, an order or a sick fish. We usually reply within one business day.">Contact</PageTitle>
      <div className="grid gap-14 lg:grid-cols-[1.2fr_1fr]">
        <ContactForm />
        <aside className="h-fit rounded-tag border border-line p-6">
          <h2 className="flex items-center gap-2 font-condensed text-xl font-extrabold uppercase text-tag sm:text-2xl"><MessageCircle className="size-5" aria-hidden="true" />Live chat</h2>
          <p className="mt-2 text-mute">Our assistant answers common questions about shipping, payment, pickups and refunds right away. For anything it cannot answer, send us a message with the form.</p>
          <button type="button" onClick={openChat} className={`${btn.ghost} mt-4`}>Start chat</button>
          {social.length > 0 && (
            <>
              <h2 className="mt-8 font-condensed text-xl font-extrabold uppercase text-tag sm:text-2xl">Follow us</h2>
              <p className="mt-2 text-mute">See new fish first and message us on our official pages.</p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {social.map((s) => (
                  <li key={s.platform}>
                    <a href={s.url} target="_blank" rel="noreferrer" className={btn.ghost}><SocialIcon platform={s.platform} />BettaHub on {s.label}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>

      <section id="faq" className="mt-20 scroll-mt-24" aria-labelledby="faq-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="faq-title" className="font-condensed text-2xl sm:text-4xl font-extrabold uppercase text-tag">Frequently asked</h2>
          {isAdmin && faqs.data?.items.some((f) => f.sample) && <SampleNote>Only you see this: some answers are starter text. Edit them in Store & payments to confirm</SampleNote>}
        </div>
        {faqs.loading && <LoadingBlock />}
        {faqs.error && <ErrorBlock message={faqs.error} onRetry={faqs.reload} />}
        <div className="mt-6 divide-y divide-line border-y border-line">
          {faqs.data?.items.map((f) => (
            <details key={f.id} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-tag sm:text-lg">
                {f.question}<span className="text-xl text-mute transition-transform group-open:rotate-45 sm:text-2xl" aria-hidden="true">+</span>
              </summary>
              <p className="mt-3 max-w-prose text-mute">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

const POLICIES = {
  privacy: { title: 'Privacy policy', body: [
    ['What we collect', 'Your name, email, username, delivery addresses, orders and messages you send us.'],
    ['Why', 'To deliver orders, send updates, answer questions and keep your account secure.'],
    ['Log in with Facebook', 'If you choose Continue with Facebook, Facebook shares only your name and email address with us. We use them to create or find your BettaHub account, and never post anything on Facebook for you.'],
    ['Visits', 'To know how many people visit, the site keeps a random id in your browser and notes which page is open. If you are logged in, the shop sees your name and when you were last on the site. We do not store your IP address, location or device, and visit records are deleted after 90 days.'],
    ['Messages', 'Chats with the shop, and the photos and videos in them, are stored encrypted. Photos and videos are deleted after 90 days.'],
    ['Payments', 'Card and e-wallet details are handled by Xendit. BettaHub never stores them.'],
    ['Your rights', 'You can ask us to correct or delete your account data through the contact form.'],
    ['Deleting your data', 'To delete your account and everything we keep about you (including what Facebook shared), send a message through the Contact page with the email on your account and the words "delete my data". We delete it within 30 days and reply to confirm. Order records the law requires us to keep are kept only as long as required. You can also remove BettaHub from your Facebook settings, under Apps and websites.'],
  ] },
  terms: { title: 'Terms & conditions', body: [
    ['Live animals', 'Each lot is one animal. Colors can change as a fish matures or settles.'],
    ['Prices', 'Prices are in Philippine pesos and confirmed at checkout. Shipping fees are shown before payment.'],
    ['Accounts', 'Keep your password private. We may suspend accounts used for fraud or abuse.'],
  ] },
  returns: { title: 'Return & refund policy', body: [
    ['Live arrival guarantee', 'If a fish arrives dead, record an unboxing video and submit a refund request within 2 hours of delivery.'],
    ['Supplies', 'Unopened supplies can be returned within 7 days of delivery.'],
    ['How refunds work', 'Requests are reviewed by our team. Approved refunds go back to the original payment method.'],
  ] },
  shipping: { title: 'Shipping information', body: [
    ['Couriers', 'Lalamove (same-day, Metro Manila), J&T Express (2–4 days) and LBC (1–3 days).'],
    ['Shipping days', 'Live fish ship Monday to Wednesday so they never wait in a hub over the weekend.'],
    ['Tracking', 'Your tracking number appears in your account once the order ships.'],
  ] },
};

export function PolicyPage() {
  const { slug } = useParams();
  const policy = POLICIES[slug];
  if (!policy) return <div className="mx-auto max-w-3xl px-4 py-20"><EmptyBlock title="Page not found" /></div>;
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <PageTitle>{policy.title}</PageTitle>
      <div className={prose}>
        {policy.body.map(([h, p]) => <section key={h}><h2>{h}</h2><p className="mt-3">{p}</p></section>)}
        <div className="pt-6"><OwnerNote>this is starter wording. Have it checked so it matches how you really ship, refund and handle data.</OwnerNote></div>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20">
      <EmptyBlock title="This jar is empty" titleAs="h1">
        <p>The page you're looking for doesn't exist.</p>
        <Link to="/shop" className={`${btn.tag} mt-5`}>Go to the shop</Link>
      </EmptyBlock>
    </div>
  );
}
