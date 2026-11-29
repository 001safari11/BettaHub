/** Opens the chat panel from anywhere, e.g. the Contact page's "Start chat" button. */
export const OPEN_CHAT_EVENT = 'bettahub:open-chat';
export const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
