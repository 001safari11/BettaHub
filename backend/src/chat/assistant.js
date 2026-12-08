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

// Tagalog/Taglish words mapped to the English words the FAQ is written in, so "paano magbayad?" finds "How can I pay?".
const TL_WORDS = {
  bayad: 'pay payment', magbayad: 'pay payment', bayaran: 'pay', padala: 'ship shipping delivery', ipadala: 'ship shipping',
  magpadala: 'ship shipping', magkano: 'cost price', presyo: 'price', isda: 'fish betta', buhay: 'live',
  patay: 'dead', namatay: 'dead', alaga: 'care', alagaan: 'care', pagkain: 'food', pakain: 'feed food',
  tubig: 'water', kunin: 'pick up', kukunin: 'pick up', baguhan: 'new to bettas', nagsisimula: 'new to bettas', bago: 'new',
  kailangan: 'need', tangke: 'tank', sira: 'damaged', nasira: 'damaged', ibalik: 'refund return',
  alin: 'which', piliin: 'choose', pipiliin: 'choose', mabilis: 'fast fastest',
};
const englishOf = (text) => text.toLowerCase().replace(/[a-z]+/g, (w) => TL_WORDS[w] ?? w);

// Common Tagalog words: two of them (or one question word like "paano") mean the customer writes in Tagalog or Taglish.
const TL_STRONG = /\b(paano|pano|magkano|saan|kailan|ano|anong|alin|sino|bakit|gusto|dapat|pong|pwede|puwede|po|opo|salamat|kumusta|musta|nasaan|meron|wala)\b/i;
const TL_COMMON = new Set(['ang', 'ng', 'mga', 'ba', 'ko', 'ako', 'kayo', 'namin', 'natin', 'yung', 'sa', 'na', 'pa', 'lang', 'naman', 'din', 'rin',
  'po', 'ito', 'iyan', 'nyo', 'ninyo', 'niyo', 'kasi', 'para', 'may', 'ay', 'si', 'nga', 'talaga', 'dito', 'diyan', 'kong', 'mong', 'nang', 'yun', 'iyon', 'kami', 'tayo']);
export const isTagalog = (text) => TL_STRONG.test(text) || (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => TL_COMMON.has(w)).length >= 2;

// Crude stemming: the first 4 letters, so "shipped"/"ship" and "bettas"/"betta" meet.
const tokens = (text) => [...new Set(text.toLowerCase().match(/[a-z]+/g)?.filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 4)) ?? [])];

const peso = (n) => `₱${Number(n).toLocaleString('en-PH')}`;

const INTENTS = {
  refund: /\b(refunds?|return(ed|s)?|dead|died|dying|damaged|broken|wrong item|patay|namatay|sira|nasira|mali ang|ibalik)\b/i,
  booking: /\b(book(ing)?|appointments?|consult(ation)?|pick ?up|visit|magpa-?book|bumisita|pumunta|kunin|kukunin)\b/i,
  order: /\b(my order|orders?|track(ing)?|parcel|package|bh-\d+|order ko|pakete|nasaan na)\b/i,
  hours: /\b(open(ing)?|hours?|clos(e|ed|ing)|what time|schedule|bukas|sarado|anong oras|oras)\b/i,
  contact: /\b(e-?mail|phone|call|contact|address|located|location|where are you|numero|tawagan|saan kayo|lokasyon)\b/i,
  fees: /\b(fees?|cost|how much|price|rates?|magkano|bayad)\b.*\b(ship(ping)?|deliver(y)?|courier|padala|ipadala)\b|\b(ship(ping)?|deliver(y)?|courier|padala|ipadala)\b.*\b(fees?|cost|how much|price|rates?|magkano|bayad)\b/i,
  greeting: /^\s*(hi|hello|hey|good (morning|afternoon|evening)|kumusta|musta|magandang (umaga|hapon|gabi))\b/i,
};

// The assistant's own sentences in English and Tagalog. FAQ answers are shown as the shop wrote them.
const SAY = {
  en: {
    refund: 'Sorry to hear that. Open the order in your account and choose "Request a refund".',
    booking: 'You can book an order pickup or a care consultation online, pick a day and time, and change it from your account.',
    order: 'Log in and open "Your orders" to see each order\'s status, payment and courier tracking number.',
    hours: (h) => `We're open ${h}.`,
    contact: (s) => `You can reach us at ${s.email} or ${s.phone}. Address: ${s.address}.`,
    fees: 'Delivery options:',
    greeting: (n) => `Hi! I'm the ${n} assistant. Ask me about shipping live bettas, payment, pickups or refunds.`,
    handoff: "I don't have an answer for that yet. Leave a message below and our team will reply by email, usually within one business day.",
    orders: 'Your orders', book: 'Book a visit',
  },
  tl: {
    refund: 'Pasensya na po sa nangyari. Buksan ang order sa inyong account at piliin ang "Request a refund".',
    booking: 'Puwede po kayong mag-book online ng pickup ng order o care consultation. Pumili ng araw at oras, at mababago ninyo ito sa inyong account.',
    order: 'Mag-log in at buksan ang "Your orders" para makita ang status, bayad at tracking number ng bawat order.',
    hours: (h) => `Bukas po kami ${h}.`,
    contact: (s) => `Makakausap ninyo kami sa ${s.email} o ${s.phone}. Address: ${s.address}.`,
    fees: 'Mga pagpipiliang delivery:',
    greeting: (n) => `Kumusta po! Ako ang assistant ng ${n}. Magtanong po tungkol sa pagpapadala ng buhay na betta, bayad, pickup o refund.`,
    handoff: 'Wala pa po akong sagot diyan. Mag-iwan po ng mensahe sa ibaba at sasagot ang aming team sa email, kadalasan sa loob ng isang araw ng trabaho.',
    orders: 'Mga order ko', book: 'Mag-book ng pagbisita',
    faq: 'Mula sa aming FAQ (sa English):',
  },
};

export function createChatAssistant({ faqs, storeInfo, shippingMethods }) {
  const indexed = faqs.map((f) => ({ faq: f, q: new Set(tokens(`${f.question} ${f.topic ?? ''}`)), a: new Set(tokens(f.answer)) }));
  const suggestions = [...faqs.slice(0, 3).map((f) => f.question), 'What are your opening hours?'];

  /** The FAQ that shares the most words with the message, if it shares enough. */
  function bestFaq(message) {
    const words = tokens(englishOf(message));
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
    const lang = isTagalog(message) ? 'tl' : 'en';
    const t = SAY[lang];
    const ordersLink = { label: t.orders, href: '/account' };

    if (INTENTS.refund.test(message)) {
      // Policy details (deadlines, proof) come only from the FAQ answer added below, never restated here.
      say(t.refund);
      links.push(ordersLink);
    } else if (INTENTS.booking.test(message)) {
      say(t.booking);
      links.push({ label: t.book, href: '/appointments' });
    } else if (INTENTS.order.test(message)) {
      say(t.order);
      links.push(ordersLink);
    }
    if (INTENTS.hours.test(message)) say(t.hours(storeInfo.hours), { type: 'store', id: 'hours', title: 'Opening hours' });
    if (INTENTS.contact.test(message)) say(t.contact(storeInfo), { type: 'store', id: 'contact', title: 'Contact details' });
    if (INTENTS.fees.test(message)) {
      const lines = shippingMethods.filter((m) => m.active).map((m) => `${m.provider}, ${m.name}: ${peso(m.fee)} (${m.etaText})`);
      say(`${t.fees}\n${lines.join('\n')}`, { type: 'store', id: 'shipping', title: 'Delivery options' });
    }

    const faq = bestFaq(message);
    if (faq && !(sources.length && !links.length)) say(t.faq ? `${t.faq}\n${faq.answer}` : faq.answer, { type: 'faq', id: faq.id, title: faq.question });

    if (!parts.length && INTENTS.greeting.test(message)) say(t.greeting(storeInfo.name));
    const handoff = parts.length === 0;
    if (handoff) say(t.handoff);
    return { mode: 'demo', lang, reply: parts.join('\n\n'), sources, links, suggestions, handoff };
  }

  return { mode: 'demo', answer };
}
