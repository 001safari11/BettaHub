import { useState } from 'react';
import { Phone } from 'lucide-react';
import { ChatThread } from '../components/ChatThread.jsx';
import { btn, PageTitle } from '../components/ui.jsx';
import { useApi } from '../lib/useApi.js';

/** The customer's conversation with the shop, with a call button for anything urgent. */
export default function MessagesPage() {
  const [phone, setPhone] = useState(null);
  const { data: store } = useApi('/store-info');
  const facebook = store?.social?.find((s) => s.platform === 'facebook')?.url;
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6">
      <PageTitle sub="Ask about a fish, send photos or a video of your betta, or follow up on an order. We usually reply within the day.">Messages</PageTitle>
      <div className="mb-5 flex flex-wrap gap-2">
        {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className={btn.ghost}><Phone className="size-4" aria-hidden="true" />Call {phone}</a>}
        {facebook && <a href={facebook} target="_blank" rel="noreferrer" className={btn.ghost}>Call or message on Facebook</a>}
      </div>
      <ChatThread path="/account/chat" me="customer" onLoaded={(d) => setPhone(d.phone)} />
    </div>
  );
}
