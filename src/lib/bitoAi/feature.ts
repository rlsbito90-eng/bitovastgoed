import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';

// Explicit frontend release flag, independent of both server-side gates.
// Never activate AI in the isolated offline preview.
export const BITO_AI_V1_ENABLED = import.meta.env.VITE_BITO_AI_V1 === 'true' && !IS_OFFLINE_PREVIEW;
export const BITO_AI_PATH = '/bito-ai';
