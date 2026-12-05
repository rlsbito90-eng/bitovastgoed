import {runMandateSweep} from './mandate-sweep-runner.mjs';
export const SWEEP_SQL='select bito_portal_private.sweep_mandate_renewal_tasks($1::uuid,$2::integer) as result';
export const MAIL_PREVIEW_SQL='select bito_portal_private.preview_offer_mail_key($1::text,$2::text,$3::text,$4::text,$5::uuid) as result';
function one(rows){if(!Array.isArray(rows)||rows.length!==1||!Object.hasOwn(rows[0]??{},'result'))throw Error('Invalid worker response');return rows[0].result;}
/** No timer, external send or provider activation. Explicit operator invocation only. */
export function createFreshWorkerPorts({mandateDb,mailPreviewDb,externalIssuer,lookup}){
 if(mandateDb===mailPreviewDb||typeof mandateDb?.query!=='function'||typeof mailPreviewDb?.query!=='function'||typeof lookup!=='function'||!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/.test(externalIssuer))throw Error('Missing isolated worker configuration');
 return {
  runMandates:opts=>runMandateSweep(async(cursor,limit)=>one((await mandateDb.query(SWEEP_SQL,[cursor,limit])).rows),opts),
  async previewMail({subject,kind,publicationId=null}){
   if(typeof subject!=='string'||!subject||subject.length>255||!['nieuw_aanbod','weekoverzicht'].includes(kind)||(kind==='nieuw_aanbod')!==!!publicationId||(publicationId&&!/^[a-f0-9-]{36}$/i.test(publicationId)))throw Error('Invalid mail preview');
   const identity=await lookup(externalIssuer,subject);
   const email=identity?.issuer===externalIssuer&&identity?.subject===subject&&identity.emailVerified===true&&typeof identity.email==='string'?identity.email.trim().toLowerCase():null;
   if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return null;
   const key=one((await mailPreviewDb.query(MAIL_PREVIEW_SQL,[externalIssuer,subject,email,kind,publicationId])).rows);
   if(key===null)return null;
   if(typeof key!=='string'||!key.startsWith('connect:'+kind+':')||key.length>160)throw Error('Invalid mail preview response');
   return {key,delivery:'disabled'};
  }
 };
}

export const ACCOUNT_NOTIFY_SQL='select bito_portal_private.sync_account_review_notifications($1::uuid,$2::integer) as result';
export function createAccountNotificationWorker({db,reviewerIds}){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(typeof db?.query!=='function'||!Array.isArray(reviewerIds)||!reviewerIds.length||reviewerIds.length>20||new Set(reviewerIds).size!==reviewerIds.length||!reviewerIds.every(x=>typeof x==='string'&&uuid.test(x)))throw Error('Explicit CRM reviewer configuration required');
 const reviewers=Object.freeze([...reviewerIds]);
 return async()=>{
  let created=0,resolved=0,errors=0;
  for(const reviewer of reviewers){
   try{
    const r=one((await db.query(ACCOUNT_NOTIFY_SQL,[reviewer,100])).rows);
    if(!r||!Number.isSafeInteger(r.created)||r.created<0||r.created>100||!Number.isSafeInteger(r.resolved)||r.resolved<0||typeof r.reviewerAllowed!=='boolean')throw Error('Invalid notification outcome');
    created+=r.created;resolved+=r.resolved;if(!r.reviewerAllowed)errors++;
   }catch{errors++;}
  }
  return {created,resolved,errors};
 };
}
