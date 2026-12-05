/** Reference model only. Production authorization and acceptance lookup must
 * happen on the trusted server; never accept these records from the browser.
 * Publication revisions pin immutable, independently issued terms versions.
 */
export type AgreementKind = 'platform_nda' | 'object_nda' | 'buyer_fee';
export type AgreementScope =
 | {kind:'platform_nda';objectId:null}
 | {kind:'object_nda'|'buyer_fee';objectId:string};
export type AgreementVersion = AgreementScope & {
 versionId:string; termsHash:string; validFrom:string;
 validUntil:string|null; revokedAt:string|null;
};
export type AgreementIdentity = {accountId:string;relationId:string;contactId:string};
export type AgreementEvidence = AgreementScope & AgreementIdentity & {
 versionId:string;termsHash:string;acceptedAt:string;validUntil:string|null;revokedAt:string|null;
 authorityAttested:boolean;
};
export type VersionedPolicy = {
 objectId:string; publicationRevision:number;
 platformNda:AgreementVersion;
 additionalNda:AgreementVersion|null;
 buyerFee:AgreementVersion|null;
 feeActions:readonly ('introductie'|'bezichtiging'|'bod')[];
};
const hashPattern=/^[0-9a-f]{64}$/;
const time=(value:string)=>Date.parse(value);
function validPeriod(from:string,until:string|null,now:number){
 const start=time(from);
 return Number.isFinite(now)&&Number.isFinite(start)&&start<=now&&
  (until===null||(Number.isFinite(time(until))&&time(until)>now));
}
function activeVersion(v:AgreementVersion,now:number){
 return !!v.versionId&&hashPattern.test(v.termsHash)&&v.revokedAt===null&&validPeriod(v.validFrom,v.validUntil,now);
}
/** Reuse only the same immutable version, scope and exact current identity.
 * A matching text hash alone is not proof of the same agreement. */
export function hasCurrentAgreement(version:AgreementVersion,identity:AgreementIdentity,evidence:readonly AgreementEvidence[],now:number){
 if(!identity.accountId||!identity.relationId||!identity.contactId||!activeVersion(version,now))return false;
 return evidence.some(e=>e.kind===version.kind&&e.objectId===version.objectId&&
  e.versionId===version.versionId&&e.termsHash===version.termsHash&&
  e.accountId===identity.accountId&&e.relationId===identity.relationId&&e.contactId===identity.contactId&&
  e.authorityAttested===true&&e.revokedAt===null&&validPeriod(e.acceptedAt,e.validUntil,now)&&
  time(e.acceptedAt)>=time(version.validFrom));
}
export type VersionedAction='detail'|'media'|'brochure'|'interesse'|'introductie'|'bezichtiging'|'bod';
export function versionedAgreementGate(input:{
 authorized:boolean; objectId:string;currentRevision:number;requestedRevision:number;
 policy:VersionedPolicy|null;identity:AgreementIdentity;evidence:readonly AgreementEvidence[];
 action:VersionedAction;now:number;
}){
 const {authorized,objectId,currentRevision,requestedRevision,policy,identity,evidence,action,now}=input;
 // Current access and exact content revision remain hard prerequisites.
 if(!authorized||!objectId||!Number.isInteger(currentRevision)||currentRevision<1||requestedRevision!==currentRevision)return 'geen_toegang';
 if(!policy||policy.objectId!==objectId||policy.publicationRevision!==currentRevision||
  policy.platformNda.kind!=='platform_nda'||policy.platformNda.objectId!==null||
  (policy.additionalNda!==null&&(policy.additionalNda.kind!=='object_nda'||policy.additionalNda.objectId!==objectId))||
  (policy.buyerFee!==null&&(policy.buyerFee.kind!=='buyer_fee'||policy.buyerFee.objectId!==objectId))||
  (policy.buyerFee===null?policy.feeActions.length!==0:
   !policy.feeActions.includes('bod')||new Set(policy.feeActions).size!==policy.feeActions.length||
   policy.feeActions.some(a=>!['introductie','bezichtiging','bod'].includes(a)))||
  [policy.platformNda,policy.additionalNda,policy.buyerFee].some(v=>v!==null&&!activeVersion(v,now)))return 'niet_ingesteld';
 if(!hasCurrentAgreement(policy.platformNda,identity,evidence,now))return 'platform_nda_verplicht';
 if(policy.additionalNda&&!hasCurrentAgreement(policy.additionalNda,identity,evidence,now))return 'object_nda_verplicht';
 if(policy.buyerFee&&policy.feeActions.some(a=>a===action)&&!hasCurrentAgreement(policy.buyerFee,identity,evidence,now))return 'fee_verplicht';
 return 'toegestaan';
}
