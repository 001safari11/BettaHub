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
  'would', 'could', 'should', 'want', 'need', 'just', 'any', 'some', 'get', 'got', 'also', 'into', 'out', 'our', 'its',
  'order', 'orders']); // in almost every question, so alone it must not pick an FAQ ("where is my order?" is not about pickup)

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
const TL_STRONG = /\b(paano|pano|magkano|saan|kailan|ano|anong|alin|sino|bakit|gusto|dapat|pong|pwede|puwede|po|opo|salamat|kumusta|musta|nasaan|meron|wala|ba|pinaka)\b/i;
const TL_COMMON = new Set(['ang', 'ng', 'mga', 'ba', 'ko', 'ako', 'kayo', 'namin', 'natin', 'yung', 'sa', 'na', 'pa', 'lang', 'naman', 'din', 'rin',
  'po', 'ito', 'iyan', 'nyo', 'ninyo', 'niyo', 'kasi', 'para', 'may', 'ay', 'si', 'nga', 'talaga', 'dito', 'diyan', 'kong', 'mong', 'nang', 'yun', 'iyon', 'kami', 'tayo']);
export const isTagalog = (text) => TL_STRONG.test(text) || (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => TL_COMMON.has(w)).length >= 2;

// Crude stemming: the first 4 letters, so "shipped"/"ship" and "bettas"/"betta" meet.
const tokens = (text) => [...new Set(text.toLowerCase().match(/[a-z]+/g)?.filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 4)) ?? [])];

const peso = (n) => `₱${Number(n).toLocaleString('en-PH')}`;

const INTENTS = {
  refund: /\b(refunds?|return(ed|s)?|dead|died|dying|damaged|broken|wrong item|patay|namatay|sira|nasira|mali ang|ibalik)\b/i,
  booking: /\b(book(ing)?|appointments?|consult(ation)?|pick ?up|visit|magpa-?book|bumisita|pumunta|kunin|kukunin)\b/i,
  // An order already placed: "how do I order?" is not this.
  order: /\b(my orders?|order status|track(ing)?|parcel|package|bh-\d+|order ko|pakete|nasaan na)\b/i,
  // "bukas" is also "tomorrow" and "what time" also asks about delivery, so only when asked about the shop.
  hours: /\b(open(ing)?|hours?|clos(e|ed|ing)|what time (do|are) you|schedule|bukas (pa |na )?(ba |po )*(kayo|kau|ang shop)|sarado|anong oras (po )?(kayo|kau|ang shop|bukas|sarado))\b/i,
  // The shop's address, not the buyer's ("can I change my address?").
  contact: /\b(e-?mail|phone|call|contact|your address|shop address|address (ng shop|nyo|ninyo|niyo)|located|location|where are you|numero|tawagan|saan kayo|lokasyon)\b/i,
  fees: /\b(fees?|cost|how much|price|rates?|magkano|bayad)\b.*\b(ship(ping)?|deliver(y)?|courier|padala|ipadala)\b|\b(ship(ping)?|deliver(y)?|courier|padala|ipadala)\b.*\b(fees?|cost|how much|price|rates?|magkano|bayad)\b|\b(fast(est)?|quick(est)?|same.?day|pinaka-?mabilis|mabilis)\b.*\b(courier|deliver(y)?|ship(ping)?|padala)\b|\b(how long|arrive|arrival|darating|dumating|ilang araw)\b/i,
  howToOrder: /\b(how (do|can) i (order|buy)|how to (order|buy)|place an order|mag-?order|paano (po )?bumili|gusto ko (po )?(bumili|umorder))\b/i,
  payment: /\b(pay(ment)?|paying|gcash|maya|bank|transfer|cod|cash on delivery|qr|bayad|magbayad|bayaran|mode of payment)\b/i,
  greeting: /^\s*(hi|hello|hey|good (morning|afternoon|evening)|kumusta|musta|magandang (umaga|hapon|gabi))\b/i,
};

// The assistant's own sentences in English and Tagalog. FAQ answers are shown as the shop wrote them.
const SAY = {
  en: {
    refund: 'Sorry to hear that. Open the order in your account and choose "Request a refund".',
    booking: 'You can book an order pickup or a care consultation online, pick a day and time, and change it from your account.',
    order: 'Log in and open "Your orders" to see each order\'s status, payment and courier tracking number.',
    howToOrder: 'Pick a fish or supply in the Shop and add it to your cart. In the cart choose a courier, then go to checkout to enter your address and how you will pay. You need a free account to check out.',
    shop: 'Go to the shop',
    hours: (h) => `We're open ${h}.`,
    contact: (s) => `You can reach us at ${s.email} or ${s.phone}. Address: ${s.address}.`,
    fees: 'Delivery options:',
    payment: (ways) => `You can pay by ${ways}. After you place your order, your order page shows the amount and the account details to pay to.`,
    noPayment: 'Payment options are not set up yet. Leave a message below and we will help you pay.',
    ways: { online: 'card or e-wallet online', gcash: 'GCash', bank: (b) => `bank transfer${b ? ` (${b})` : ''}`, qr: (q) => `scanning our QR code (${q})`, cod: 'cash on delivery', or: 'or' },
    greeting: (n) => `Hi! I'm the ${n} assistant. Ask me about shipping live bettas, payment, pickups or refunds.`,
    handoff: "I don't have an answer for that yet. Leave a message below and our team will reply by email, usually within one business day.",
    orders: 'Your orders', book: 'Book a visit',
  },
  tl: {
    refund: 'Pasensya na po sa nangyari. Buksan ang order sa inyong account at piliin ang "Request a refund".',
    booking: 'Puwede po kayong mag-book online ng pickup ng order o care consultation. Pumili ng araw at oras, at mababago ninyo ito sa inyong account.',
    order: 'Mag-log in at buksan ang "Your orders" para makita ang status, bayad at tracking number ng bawat order.',
    howToOrder: 'Pumili po ng isda o supply sa Shop at i-add sa cart. Sa cart, pumili ng courier, tapos mag-checkout para ilagay ang address at paraan ng pagbabayad. Kailangan po ng libreng account para mag-checkout.',
    shop: 'Pumunta sa shop',
    hours: (h) => `Bukas po kami ${h}.`,
    contact: (s) => `Makakausap ninyo kami sa ${s.email} o ${s.phone}. Address: ${s.address}.`,
    fees: 'Mga pagpipiliang delivery:',
    payment: (ways) => `Puwede po kayong magbayad sa ${ways}. Pagkatapos mag-order, makikita sa order page ang halaga at ang account na babayaran.`,
    noPayment: 'Hindi pa po naka-set up ang mga paraan ng pagbabayad. Mag-iwan po ng mensahe sa ibaba at tutulungan namin kayo.',
    ways: { online: 'card o e-wallet online', gcash: 'GCash', bank: (b) => `bank transfer${b ? ` (${b})` : ''}`, qr: (q) => `pag-scan ng aming QR code (${q})`, cod: 'cash on delivery', or: 'o' },
    greeting: (n) => `Kumusta po! Ako ang assistant ng ${n}. Magtanong po tungkol sa pagpapadala ng buhay na betta, bayad, pickup o refund.`,
    handoff: 'Wala pa po akong sagot diyan. Mag-iwan po ng mensahe sa ibaba at sasagot ang aming team sa email, kadalasan sa loob ng isang araw ng trabaho.',
    orders: 'Mga order ko', book: 'Mag-book ng pagbisita',
    faq: 'Mula sa aming FAQ (sa English):',
  },
};

/** The ways to pay that are switched on right now, from the shop's settings (never from FAQ text, which can go stale). */
function paymentWays(storeInfo, onlinePayment, w) {
  const pm = storeInfo.payment ?? {};
  const banks = [...new Set([...(pm.banks ?? []).map((b) => b.bankName), pm.bankName].filter(Boolean))];
  const qrs = (pm.qrs ?? []).map((q) => q.label).filter(Boolean);
  const ways = [
    onlinePayment && w.online,
    pm.gcashNumber && w.gcash,
    (banks.length || pm.bankAccountNumber) && w.bank(banks.join(', ')),
    qrs.length && w.qr(qrs.join(', ')),
    pm.cod && w.cod,
  ].filter(Boolean);
  return ways.length > 1 ? `${ways.slice(0, -1).join(', ')} ${w.or} ${ways.at(-1)}` : ways[0] ?? null;
}

export function createChatAssistant({ faqs, storeInfo, shippingMethods, onlinePayment = false }) {
  const indexed = faqs.map((f) => ({ faq: f, q: new Set(tokens(`${f.question} ${f.topic ?? ''}`)), a: new Set(tokens(f.answer)) }));
  const suggestions = [...faqs.slice(0, 3).map((f) => f.question), 'What are your opening hours?'];

  /** The FAQ that shares the most words with the message, if it shares enough. */
  function bestFaq(message) {
    const words = tokens(englishOf(message));
    let best = null;
    for (const entry of indexed) {
      const score = words.reduce((s, w) => s + (entry.q.has(w) ? 2 : 0) + (entry.a.has(w) ? 1 : 0), 0);
      // Short questions ("how can I pay?") have one keyword, so ask less of them.
      // score > 0: a message of only filler words ("where is my order?") must not pick the first FAQ.
      if (score > 0 && score >= Math.min(3, 2 * words.length) && (!best || score > best.score)) best = { faq: entry.faq, score };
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
    } else if (INTENTS.howToOrder.test(message)) {
      say(t.howToOrder);
      links.push({ label: t.shop, href: '/shop' });
    } else if (INTENTS.order.test(message)) {
      say(t.order);
      links.push(ordersLink);
    }
    if (INTENTS.hours.test(message)) say(t.hours(storeInfo.hours), { type: 'store', id: 'hours', title: 'Opening hours' });
    if (INTENTS.contact.test(message)) say(t.contact(storeInfo), { type: 'store', id: 'contact', title: 'Contact details' });
    if (INTENTS.fees.test(message)) {
      const lines = shippingMethods.filter((m) => m.active).map((m) => `${m.provider}, ${m.name}: ${peso(m.fee)} (${m.etaText})`);
      say(`${t.fees}\n${lines.join('\n')}`, { type: 'store', id: 'shipping', title: 'Delivery options' });
    } else if (INTENTS.payment.test(message)) {
      const ways = paymentWays(storeInfo, onlinePayment, t.ways);
      say(ways ? t.payment(ways) : t.noPayment, { type: 'store', id: 'payment', title: 'Payment options' });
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
