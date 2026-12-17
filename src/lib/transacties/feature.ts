import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';

// Explicit build-time opt-in. Never enables server authorization or external integrations.
export const TRANSACTIONS_ENABLED = !IS_OFFLINE_PREVIEW && import.meta.env.VITE_TRANSACTION_MANAGEMENT_V1 === 'true';
