// PREVIEW ONLY. No production activation; first page and assessment only.
import {randomBytes} from 'node:crypto';
import {createHttpsReadEndpoint} from '../../src/lib/matching/matchingHttpsReadEndpoint.ts';
const host=process.env.VERCEL_URL??'';
const enabled=process.env.VERCEL_ENV==='preview'&&/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(host);
const endpoint=createHttpsReadEndpoint({enabled,sourceVersion:'v2'},async()=>({
 publishableKey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
 // Ephemeral per-instance key, deliberately not used for cross-request paging.
 directorySecret:new Uint8Array(randomBytes(32))
}));
export default {fetch:request=>endpoint(request)};
