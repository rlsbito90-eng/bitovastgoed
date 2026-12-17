// Build-time projection for the approved real production portal.
// No secret, password, internal project configuration or preview value is
// returned. Runtime still checks the authoritative gate on every request.
import {PILOT_LEGAL_STORAGE_APPROVED,readPilotLegalRelease} from '../src/lib/portal/server/pilotLegalRelease';
import {readProductionRegistrationMode} from '../src/lib/portal/server/productionRegistrationMode';
import {APPROVED_EXTERNAL_EDGE} from '../portal-server/external-ingress.mjs';
import {APPROVED_PRODUCTION_TARGETS,PRODUCTION_DOCUMENT_UPLOAD_APPROVED,validateProductionRelease} from '../portal-server/production-boundary.mjs';
type Env=Record<string,string|undefined>;
export function productionBrowserEnvironment(env:Env){
 const release=validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS);
 const documents=readPilotLegalRelease(env.BITO_CONNECT_PRODUCTION_LEGAL_DOCUMENTS);
 const publishableKey=env.BITO_CONNECT_PRODUCTION_EXTERNAL_PUBLISHABLE_KEY??'';
 const issuer='https://'+release.externalProjectRef+'.supabase.co/auth/v1';
 const mode=readProductionRegistrationMode(env,issuer);
 if(!APPROVED_EXTERNAL_EDGE||!PILOT_LEGAL_STORAGE_APPROVED||!documents||!mode||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))throw Error('Production browser release prerequisites not satisfied');
 return Object.freeze({
  VITE_PORTAL_ENABLED:'true',
  VITE_CONNECT_CANONICAL_ORIGIN:release.portalOrigin,
  VITE_PORTAL_AUTH_URL:'https://'+release.externalProjectRef+'.supabase.co',
  PORTAL_INTERNAL_AUTH_URL:'https://'+release.crmProjectRef+'.supabase.co',
  VITE_PORTAL_AUTH_PUBLISHABLE_KEY:publishableKey,
  VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',
  VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true',
  VITE_CONNECT_PILOT_LEGAL_ENABLED:'true',
  VITE_CONNECT_PILOT_LEGAL_DOCUMENTS:JSON.stringify(documents),
  VITE_CONNECT_EMAIL_PREFERENCES_ENABLED:'true',
  VITE_CONNECT_SELLER_DOCUMENTS_PAUSED:PRODUCTION_DOCUMENT_UPLOAD_APPROVED?'false':'true',
  VITE_CONNECT_SELLER_WORKSPACE_ENABLED:mode.seller?'true':'false',
  VITE_CONNECT_REGULAR_REGISTRATION_ENABLED:mode.kind==='regular'?'true':'false'
 });
}
