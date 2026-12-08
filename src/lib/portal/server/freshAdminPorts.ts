import type {FollowupRequest} from '../interestFollowup';
import type {PublicatieRequest} from '../connectPublicatieClient';
import type {InboxIdentity} from './accountInboxService';
import type {InboxCommand} from '../accountInboxClient';
import type {OnboardingReviewCommand} from '../onboardingReviewClient';
import type {TemplateCommand,DocumentAdminCommand,PlatformActivationCommand} from '../agreementTemplateClient';
import type {ObjectConfigCommand} from '../objectTermsConfigClient';
import type {InviteRequest} from '../mandateInvite';
import type {SellerCommand} from '../../../../portal/mandateLinkContract';
import {normalizedEmail} from './crmPartyMatch';

export type FreshAdminDb={query:(sql:string,values:readonly (string|number|boolean|null)[])=>Promise<{rows:readonly unknown[]}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=/^[0-9a-f]{64}$/;
function actorId(actor:string){if(!uuid.test(actor))throw Error('Invalid internal actor');}
function payload(command:unknown,max=65536){const json=JSON.stringify(command);if(!json||new TextEncoder().encode(json).length>max)throw Error('Invalid command size');return json;}
async function call(db:FreshAdminDb,statement:string,values:readonly (string|number|boolean|null)[]){
 const {rows}=await db.query(statement,values);
 if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0])||rows[0].result==null)throw Error('Invalid admin response');
 return rows[0].result;
}
export const ADMIN_SQL={
 inbox:'select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result',
 contacts:'select bito_portal_private.runtime_inbox_contacts($1::uuid,$2::uuid,$3::integer,$4::text) as result',
 transition:'select bito_portal_private.runtime_inbox_transition($1::uuid,$2::uuid,$3::integer,$4::text) as result',
 review:'select bito_portal_private.runtime_onboarding_review_read($1::uuid,$2::uuid) as result',
 reactivation:'select bito_portal_private.runtime_reactivation_read($1::uuid,$2::uuid) as result',
 correction:'select bito_portal_private.runtime_request_onboarding_correction($1::uuid,$2::text::jsonb) as result',
 reviewIdentity:'select bito_portal_private.runtime_onboarding_review_identity($1::uuid,$2::uuid,$3::integer) as result',
 reactivationIdentity:'select bito_portal_private.runtime_reactivation_identity($1::uuid,$2::uuid,$3::integer) as result',
 approve:'select bito_portal_private.runtime_approve_verified_source($1::uuid,$2::text::jsonb,$3::text) as result',
 reactivate:'select bito_portal_private.runtime_reactivate_verified_source($1::uuid,$2::text::jsonb,$3::text) as result',
 template:'select bito_portal_private.runtime_template_admin($1::uuid,$2::text::jsonb) as result',
 documents:'select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',
 release:'select bito_portal_private.runtime_document_release($1::uuid,$2::text,$3::integer,$4::uuid,$5::uuid) as result',
 activationStatus:'select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',
 activation:'select bito_portal_private.runtime_activate_platform_document($1::uuid,$2::uuid,$3::uuid,$4::text) as result',
 objectConfig:'select bito_portal_private.runtime_object_config($1::uuid,$2::text::jsonb) as result',
 invite:'select bito_portal_private.runtime_mandate_invites($1::uuid,$2::text::jsonb,$3::text) as result',
 seller:'select bito_portal_private.runtime_seller_mandate_link($1::text,$2::text::jsonb) as result'
} as const;
/** The browser has already passed strict HTTP command validation. Provider
 * identity is read from the database, then verified with the external provider;
 * the SQL approval checks revision and legal source again. No legacy boolean
 * approval or generic database command is exposed here. */
export function maakFreshInternalAdminPorts(deps:{externalIssuer:string;accountDb:FreshAdminDb;legalDb:FreshAdminDb;mandateDb:FreshAdminDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 const {accountDb,legalDb,mandateDb}=deps;
 const databases=[accountDb,legalDb,mandateDb];
 if(typeof window!=='undefined'||new Set(databases).size!==databases.length||databases.some(db=>typeof db?.query!=='function')||typeof deps.lookup!=='function')throw Error('Missing isolated admin ports');
 const inbox={
  rows:(actor:string,cursor:string|null)=>{actorId(actor);return call(accountDb,ADMIN_SQL.inbox,[actor,cursor]);},
  contacts:(actor:string,id:string,revision:number,email:string)=>{actorId(actor);return call(accountDb,ADMIN_SQL.contacts,[actor,id,revision,email]);},
  transition:(actor:string,cmd:Extract<InboxCommand,{actie:'status'}>)=>{actorId(actor);return call(accountDb,ADMIN_SQL.transition,[actor,cmd.accountId,cmd.expectedRevision,cmd.statusActie]);}
 };
 async function review(actor:string,cmd:OnboardingReviewCommand){
  actorId(actor);if(!uuid.test(cmd.accountId))throw Error('Invalid account scope');
  if(cmd.actie==='lezen')return call(accountDb,ADMIN_SQL.review,[actor,cmd.accountId]);
  if(cmd.actie==='heractivatie_lezen')return call(accountDb,ADMIN_SQL.reactivation,[actor,cmd.accountId]);
  const {actie,...body}=cmd;
  if(actie==='correctie')return call(accountDb,ADMIN_SQL.correction,[actor,payload(body,4096)]);
  if(actie!=='goedkeuren'&&actie!=='heractiveren')throw Error('Invalid review action');
  const raw=await call(accountDb,actie==='heractiveren'?ADMIN_SQL.reactivationIdentity:ADMIN_SQL.reviewIdentity,[actor,cmd.accountId,cmd.expectedRevision]);
  if(!raw||typeof raw!=='object'||!('issuer' in raw)||raw.issuer!==deps.externalIssuer||!('subject' in raw)||typeof raw.subject!=='string'||!raw.subject||raw.subject.length>255)throw Error('Invalid review identity');
  const current=await deps.lookup(raw.issuer,raw.subject);
  const email=current?.issuer===raw.issuer&&current.subject===raw.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
  if(!email)throw Object.assign(Error('onboarding_party_conflict'),{code:'42501'});
  return call(accountDb,actie==='heractiveren'?ADMIN_SQL.reactivate:ADMIN_SQL.approve,[actor,payload(body,8192),email]);
 }
 const legal={
  templates:(actor:string,cmd:TemplateCommand)=>{actorId(actor);return call(legalDb,ADMIN_SQL.template,[actor,payload(cmd)]);},
  documents:(actor:string,cmd:DocumentAdminCommand)=>{actorId(actor);if(cmd.actie==='historie')return call(legalDb,ADMIN_SQL.documents,[actor,cmd.key]);if(cmd.actie!=='vrijgeven'||cmd.bevestigd!==true)throw Error('Explicit release required');return call(legalDb,ADMIN_SQL.release,[actor,cmd.key,cmd.expectedRevision,cmd.snapshotId,cmd.expectedReleaseId]);},
  platformActivation:(actor:string,cmd:PlatformActivationCommand)=>{actorId(actor);if(cmd.actie==='lezen')return call(legalDb,ADMIN_SQL.activationStatus,[actor]);if(cmd.actie!=='activeren'||cmd.bevestigd!==true)throw Error('Explicit activation required');return call(legalDb,ADMIN_SQL.activation,[actor,cmd.releaseId,cmd.expectedTermsId,cmd.hash]);},
  objectConfig:(actor:string,cmd:ObjectConfigCommand)=>{actorId(actor);return call(legalDb,ADMIN_SQL.objectConfig,[actor,payload(cmd,8192)]);}
 };
 const invite=(actor:string,cmd:InviteRequest,tokenHash:string|null)=>{actorId(actor);if(cmd.actie==='uitnodigen'?typeof tokenHash!=='string'||!hash.test(tokenHash):tokenHash!==null)throw Error('Invalid invitation token');return call(mandateDb,ADMIN_SQL.invite,[actor,payload(cmd,16384),tokenHash]);};
 return {inbox,review,legal,invite};
}

/** Compatibility assembly for staging only; production CRM uses the internal ports. */
export function maakFreshAdminPorts(deps:Parameters<typeof maakFreshInternalAdminPorts>[0]&{sellerDb:FreshAdminDb}){
 const {sellerDb,...internal}=deps;
 if([internal.accountDb,internal.legalDb,internal.mandateDb].includes(sellerDb))throw Error('Missing isolated admin ports');
 return {...maakFreshInternalAdminPorts(internal),seller:maakFreshSellerPort(sellerDb)};
}

export const FRESH_WORKSPACE_SQL='select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result';
export function maakFreshWorkspacePort(db:FreshAdminDb){
 if(typeof window!=='undefined'||typeof db?.query!=='function')throw Error('Missing publication port');
 return async(actor:string,cmd:PublicatieRequest)=>{actorId(actor);if(!uuid.test(cmd.objectId))throw Error('Invalid object scope');return call(db,FRESH_WORKSPACE_SQL,[actor,cmd.objectId,payload(cmd)]);};
}

export const FRESH_FOLLOWUP_SQL='select bito_portal_private.runtime_interest_followups($1::uuid,$2::text::jsonb) as result';
export function maakFreshFollowupPort(db:FreshAdminDb){
 if(typeof window!=='undefined'||typeof db?.query!=='function')throw Error('Missing followup port');
 return async(actor:string,cmd:FollowupRequest)=>{actorId(actor);if(!uuid.test(cmd.objectId))throw Error('Invalid followup scope');return call(db,FRESH_FOLLOWUP_SQL,[actor,payload(cmd,4096)]);};
}

/** Seller entry has its own transport; never expose internal admin ports. */
export function maakFreshSellerPort(db:FreshAdminDb){
 if(typeof window!=='undefined'||typeof db?.query!=='function')throw Error('Missing seller port');
 return async(tokenHash:string,cmd:SellerCommand)=>{if(!hash.test(tokenHash))throw Error('Invalid seller token');return call(db,ADMIN_SQL.seller,[tokenHash,payload(cmd,4096)]);};
}
