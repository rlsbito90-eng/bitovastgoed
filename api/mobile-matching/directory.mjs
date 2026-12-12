// PREVIEW ONLY. No production activation; first page and assessment only.
import {randomBytes} from 'node:crypto';
import {createHttpsReadEndpoint} from '../../src/lib/matching/matchingHttpsReadEndpoint.ts';
import {createV2RuntimeEndpoint} from '../../src/lib/matching/matchingV2RuntimeEndpoint.ts';
import {matchingPreviewMode,createPreviewMatchingRuntime} from '../../src/lib/matching/matchingPreviewRuntime.mjs';
const host=process.env.VERCEL_URL??'';
const enabled=process.env.VERCEL_ENV==='preview'&&/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(host);
const endpoint=createHttpsReadEndpoint({enabled,sourceVersion:'v2'},async()=>({
 publishableKey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
 // Ephemeral per-instance key, deliberately not used for cross-request paging.
 directorySecret:new Uint8Array(randomBytes(32))
}));
// This does not activate the runtime or enable writes. The explicit preview
// configuration must be separately authorized; no fallback on failure.
const mode=matchingPreviewMode(process.env);
const transactional=mode.mode==='transaction_read'?createV2RuntimeEndpoint({enabled:true,writeEnabled:false,origin:mode.origin},()=>createPreviewMatchingRuntime(process.env)):null;
const closed=()=>new Response(JSON.stringify({error:'not_available'}),{status:404,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
export default {fetch:request=>transactional?transactional(request):mode.mode==='legacy_read'?endpoint(request):closed()};
