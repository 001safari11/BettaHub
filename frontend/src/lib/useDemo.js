import { useApi } from './useApi.js';

/**
 * True while the backend runs on demo data. Demo payments are the tell: production refuses to start
 * without Xendit keys, so demo-only notes ("Demo accounts…", "Sample listings") never reach customers.
 */
export const useDemo = () => useApi('/health').data?.payments === 'demo';
