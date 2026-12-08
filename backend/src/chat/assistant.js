/**
 * The demo chat assistant: answers from the shop's own FAQ, store details and delivery
 * options, and points to the right page for orders, bookings and refunds. When it has no
 * answer it says so and offers a hand-off to staff (a contact message).
 *
 * "Chatbot-ready": routes only call `answer(message)`, which returns
 * { mode, reply, sources, links, suggestions, handoff }. A hosted chatbot can replace this
 * module behind the same shape without touching the routes or the chat panel.
 */

const STOP = new Set(['the', 'and', 'for', 'you', 'your', 'can', 'are', 'how', 'what', 'when', 'where', 'who', 'why',
  'does', 'did', 'with', 'this', 'that', 'have', 'has', 'from', 'about', 'please', 'there', 'they', 'them', 'will',
  'would', 'could', 'should', 'want', 'need', 'just', 'any', 'some', 'get', 'got', 'also', 'into', 'out', 'our', 'its']);

// Crude stemming: the first 4 letters, so "shipped"/"ship" and "bettas"/"betta" meet.
const tokens = (text) => [...new Set(text.toLowerCase().match(/[a-z]+/g)?.filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 4)) ?? [])];

const peso = (n) => `₱${Number(n).toLocaleString('en-PH')}`;

const INTENTS = {
  refund: /\b(refunds?|return(ed|s)?|dead|died|dying|damaged|broken|wrong item)\b/i,
  booking: /\b(book(ing)?|appointments?|consult(ation)?|pick ?up|visit)\b/i,
  order: /\b(my order|orders?|track(ing)?|parcel|package|bh-\d+)\b/i,
  hours: /\b(open(ing)?|hours?|clos(e|ed|ing)|what time|schedule)\b/i,
  contact: /\b(e-?mail|phone|call|contact|address|located|location|where are you)\b/i,
  fees: /\b(fees?|cost|how much|price|rates?)\b.*\b(ship(ping)?|deliver(y)?|courier)\b|\b(ship(ping)?|deliver(y)?|courier)\b.*\b(fees?|cost|how much|price|rates?)\b/i,
  greeting: /^\s*(hi|hello|hey|good (morning|afternoon|evening)|kumusta|musta)\b/i,
};

const ORDERS_LINK = { label: 'Your orders', href: '/account' };
const BOOKING_LINK = { label: 'Book a visit', href: '/appointments' };

export function createChatAssistant({ faqs, storeInfo, shippingMethods }) {
  const indexed = faqs.map((f) => ({ faq: f, q: new Set(tokens(`${f.question} ${f.topic ?? ''}`)), a: new Set(tokens(f.answer)) }));
  const suggestions = [...faqs.slice(0, 3).map((f) => f.question), 'What are your opening hours?'];

  /** The FAQ that shares the most words with the message, if it shares enough. */
  function bestFaq(message) {
    const words = tokens(message);
    let best = null;
    for (const entry of indexed) {
      const score = words.reduce((s, w) => s + (entry.q.has(w) ? 2 : 0) + (entry.a.has(w) ? 1 : 0), 0);
      // Short questions ("how can I pay?") have one keyword, so ask less of them.
      if (score >= Math.min(3, 2 * words.length) && (!best || score > best.score)) best = { faq: entry.faq, score };
    }
    return best?.faq ?? null;
  }

  function answer(message) {
    const parts = [];
    const sources = [];
    const links = [];
    const say = (text, source) => { parts.push(text); if (source) sources.push(source); };

    if (INTENTS.refund.test(message)) {
      // Policy details (deadlines, proof) come only from the FAQ answer added below, never restated here.
      say('Sorry to hear that. Open the order in your account and choose "Request a refund".');
      links.push(ORDERS_LINK);
    } else if (INTENTS.booking.test(message)) {
      say('You can book an order pickup or a care consultation online, pick a day and time, and change it from your account.');
      links.push(BOOKING_LINK);
    } else if (INTENTS.order.test(message)) {
      say('Log in and open "Your orders" to see each order\'s status, payment and courier tracking number.');
      links.push(ORDERS_LINK);
    }
    if (INTENTS.hours.test(message)) say(`We're open ${storeInfo.hours}.`, { type: 'store', id: 'hours', title: 'Opening hours' });
    if (INTENTS.contact.test(message)) {
      say(`You can reach us at ${storeInfo.email} or ${storeInfo.phone}. Address: ${storeInfo.address}.`, { type: 'store', id: 'contact', title: 'Contact details' });
    }
    if (INTENTS.fees.test(message)) {
      const lines = shippingMethods.filter((m) => m.active).map((m) => `${m.provider}, ${m.name}: ${peso(m.fee)} (${m.etaText})`);
      say(`Delivery options:\n${lines.join('\n')}`, { type: 'store', id: 'shipping', title: 'Delivery options' });
    }

    const faq = bestFaq(message);
    if (faq && !(sources.length && !links.length)) say(faq.answer, { type: 'faq', id: faq.id, title: faq.question });

    if (!parts.length && INTENTS.greeting.test(message)) {
      say(`Hi! I'm the ${storeInfo.name} assistant. Ask me about shipping live bettas, payment, pickups or refunds.`);
    }
    const handoff = parts.length === 0;
    if (handoff) {
      say("I don't have an answer for that yet. Leave a message below and our team will reply by email, usually within one business day.");
    }
    return { mode: 'demo', reply: parts.join('\n\n'), sources, links, suggestions, handoff };
  }

  return { mode: 'demo', answer };
}
