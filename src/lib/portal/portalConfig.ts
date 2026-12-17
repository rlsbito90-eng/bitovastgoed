import {pilotLegalDocuments,type PilotLegalDocuments} from '../../../portal/pilotLegalContract';
/** Build-time validation and explicit public projection. Default off.
 * The server must independently verify identity and enforce the kill switch.
 */
export interface PortalBrowserConfig {
  authUrl: string;
  publishableKey: string;
  versionedTerms?: true;
  onboardingNda?: true;
  emailPreferences?: true;
  sellerWorkspace?: true;
  sellerDocumentsPaused?: true;
  canonicalOrigin?: 'https://connect.bitovastgoed.nl';
  pilotLegal?: PilotLegalDocuments;
  regularRegistration?: true;
}
function projectRef(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) return null;
    return url.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/)?.[1] ?? null;
  } catch { return null; }
}

export function leesPortalBrowserConfig(env: Record<string, unknown>): PortalBrowserConfig | null {
  if (env.VITE_PORTAL_ENABLED !== 'true') return null;
  if(env.VITE_CONNECT_CANONICAL_ORIGIN!==undefined&&env.VITE_CONNECT_CANONICAL_ORIGIN!=='https://connect.bitovastgoed.nl')return null;
  const portal = projectRef(env.VITE_PORTAL_AUTH_URL);
  const crm = projectRef(env.PORTAL_INTERNAL_AUTH_URL ?? env.VITE_PORTAL_CRM_AUTH_URL);
  const key = env.VITE_PORTAL_AUTH_PUBLISHABLE_KEY;
  // Require a modern publishable key; reject secret and legacy JWT keys.
  if (!portal || !crm || portal === crm || typeof key !== 'string' ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
  let pilotLegal: PilotLegalDocuments|undefined;
  if(env.VITE_CONNECT_PILOT_LEGAL_ENABLED==='true'){
    if(env.VITE_CONNECT_VERSIONED_TERMS_ENABLED!=='true'||env.VITE_CONNECT_ONBOARDING_NDA_ENABLED!=='true'||typeof env.VITE_CONNECT_PILOT_LEGAL_DOCUMENTS!=='string')return null;
    try{pilotLegal=pilotLegalDocuments.parse(JSON.parse(env.VITE_CONNECT_PILOT_LEGAL_DOCUMENTS));}catch{return null;}
  }
  if(env.VITE_CONNECT_REGULAR_REGISTRATION_ENABLED==='true'&&!pilotLegal)return null;
  return { ...(env.VITE_CONNECT_CANONICAL_ORIGIN==='https://connect.bitovastgoed.nl'?{canonicalOrigin:env.VITE_CONNECT_CANONICAL_ORIGIN as 'https://connect.bitovastgoed.nl'}:{}), ...(env.VITE_CONNECT_SELLER_WORKSPACE_ENABLED==='true'&&env.VITE_CONNECT_SELLER_DOCUMENTS_PAUSED==='true'?{sellerDocumentsPaused:true as const}:{}), ...(env.VITE_CONNECT_REGULAR_REGISTRATION_ENABLED==='true'?{regularRegistration:true as const}:{}), ...(env.VITE_CONNECT_SELLER_WORKSPACE_ENABLED==='true'?{sellerWorkspace:true as const}:{}), ...(pilotLegal?{pilotLegal}:{}), authUrl: 'https://' + portal + '.supabase.co', publishableKey: key, ...(env.VITE_CONNECT_EMAIL_PREFERENCES_ENABLED==='true'?{emailPreferences:true as const}:{}), ...(env.VITE_CONNECT_VERSIONED_TERMS_ENABLED === 'true' ? {versionedTerms:true as const,...(env.VITE_CONNECT_ONBOARDING_NDA_ENABLED==='true'?{onboardingNda:true as const}:{})} : {}) };
}
