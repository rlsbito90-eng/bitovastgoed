import type {VerifiedPortalIdentity} from '../accountToegang';
import type {InboxIdentity} from './accountInboxService';
import {normalizedEmail} from './crmPartyMatch';
import type {PlatformTermsCommand,ObjectTermsCommand} from '../../../../portal/versionedTermsContract';
import type {OnboardingCommand} from '../../../../portal/onboardingContract';

export const FRESH_TERMS_SQL='select bito_portal_private.runtime_v1_terms($1::text,$2::text,$3::text,$4::text,$5::text::jsonb) as result';
export const FRESH_ONBOARDING_SQL='select bito_portal_private.runtime_onboarding_nda($1::text,$2::text,$3::text::jsonb) as result';
export type FreshTermsDb={query:(sql:string,values:readonly string[])=>Promise<{rows:readonly unknown[]}>};
/** Server only. Provider identity and current email are never taken from the
 * command. The new legal wrapper repeats the source check atomically. */
export function maakFreshTermsPorts(deps:{externalIssuer:string;termsDb:FreshTermsDb;onboardingDb:FreshTermsDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(typeof window!=='undefined'||deps.termsDb===deps.onboardingDb||typeof deps.termsDb?.query!=='function'||typeof deps.onboardingDb?.query!=='function'||typeof deps.lookup!=='function')throw Error('Missing isolated legal ports');
 async function execute(identity:VerifiedPortalIdentity,kind:'platform'|'object'|'onboarding',command:PlatformTermsCommand|ObjectTermsCommand|OnboardingCommand){
  if(identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255)throw Object.assign(Error('terms_not_available'),{code:'42501'});
  const current=await deps.lookup(identity.issuer,identity.subject);
  const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
  if(!email)throw Object.assign(Error('terms_not_available'),{code:'42501'});
  const json=JSON.stringify(command);
  if(!json||new TextEncoder().encode(json).length>(kind==='onboarding'?8192:2048))throw Error('Invalid legal command');
  const {rows}=kind==='onboarding'
   ?await deps.onboardingDb.query(FRESH_ONBOARDING_SQL,[identity.issuer,identity.subject,json])
   :await deps.termsDb.query(FRESH_TERMS_SQL,[identity.issuer,identity.subject,email,kind,json]);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0])||!rows[0].result)throw Error('Invalid legal response');
  return rows[0].result;
 }
 return {platform:(identity:VerifiedPortalIdentity,command:PlatformTermsCommand)=>execute(identity,'platform',command),object:(identity:VerifiedPortalIdentity,command:ObjectTermsCommand)=>execute(identity,'object',command),onboarding:(identity:VerifiedPortalIdentity,command:OnboardingCommand)=>execute(identity,'onboarding',command)};
}
