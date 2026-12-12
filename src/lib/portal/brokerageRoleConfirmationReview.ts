import {z} from 'zod';
import {reviewPublicationRole,reviewBidRole,type BrokerageRoleFacts,type BuyerRoleFacts} from './brokerageRolePolicyReview';
/**
 * SERVER REVIEW ONLY. This is a deterministic contract for an authoritative
 * snapshot to be assembled in a future locked database transaction.
 * Never accept these facts from a browser. No document authentication, legal
 * opinion, database write, publication or payment authorization is performed.
 */
const id=z.string().uuid();
const rev=z.number().int().min(1).max(2147483646);
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const instant=z.string().datetime({offset:true});
const kind=z.enum(['seller_choice','publication_permission','seller_engagement','seller_fee','buyer_engagement','buyer_fee']);
const docKind=z.enum(['seller_mandate','seller_engagement','seller_fee','buyer_fee']);
const released=z.object({releaseId:id,snapshotId:id,kind:docKind,bodyHash:hash}).strict();
const evidence=z.object({
 id,objectId:id,roleRevision:rev,partyId:id,kind,
 releaseId:id,snapshotId:id,bodyHash:hash,artifactHash:hash,
 agreedAt:instant,reviewedAt:instant,reviewedBy:id,expiresAt:instant.nullable(),
 revokedAt:instant.nullable(),reviewStatus:z.enum(['pending','verified','rejected'])
}).strict();
const obligation=z.object({id,side:z.enum(['koper','verkoper']),state:z.enum(['active','unresolved','ended'])}).strict();
const review=z.object({objectId:id,roleRevision:rev,sellerId:id,side:z.enum(['koper','verkoper']),obligationFingerprint:hash,reviewedBy:id,reviewedAt:instant}).strict();
const snapshot=z.object({
 objectId:id,currentRevision:rev,sellerId:id.nullable(),side:z.enum(['onbekend','koper','verkoper']),
 currentSellerIds:z.array(id).max(2),objectActive:z.boolean(),
 releases:z.array(released).max(128),evidence:z.array(evidence).max(256),
 obligationFingerprint:hash,obligations:z.array(obligation).max(1000),
 conflictReview:review.nullable(),
 buyerFeeReleaseId:id.nullable(),
 confirmation:z.object({objectId:id,roleRevision:rev,side:z.enum(['koper','verkoper']),sellerId:id,conflictFingerprint:hash,choiceEvidenceId:id,permissionEvidenceId:id,sellerEngagementEvidenceId:id.nullable(),sellerFeeEvidenceId:id.nullable(),buyerFeeReleaseId:id.nullable(),confirmedBy:id,confirmedAt:instant}).strict().nullable()
}).strict();
export type RoleEvidenceSnapshot=z.infer<typeof snapshot>;
type Evidence=z.infer<typeof evidence>;
type Snapshot=RoleEvidenceSnapshot;
const expectedKind:Record<z.infer<typeof kind>,z.infer<typeof docKind>>={seller_choice:'seller_mandate',publication_permission:'seller_mandate',seller_engagement:'seller_engagement',seller_fee:'seller_fee',buyer_engagement:'buyer_fee',buyer_fee:'buyer_fee'};
const at=(t:string)=>Date.parse(t);
const unique=(xs:string[])=>new Set(xs).size===xs.length;
function currentProof(s:Snapshot,k:z.infer<typeof kind>,party:string,now:number,releaseId?:string):Evidence|null{
 const candidates=s.evidence.filter(e=>e.kind===k&&e.objectId===s.objectId&&e.roleRevision===s.currentRevision&&e.partyId===party&&e.reviewStatus==='verified'&&e.revokedAt===null&&at(e.agreedAt)<=at(e.reviewedAt)&&at(e.reviewedAt)<=now&&(e.expiresAt===null||at(e.expiresAt)>now)&&(!releaseId||e.releaseId===releaseId)&&s.releases.some(r=>r.releaseId===e.releaseId&&r.snapshotId===e.snapshotId&&r.bodyHash===e.bodyHash&&r.kind===expectedKind[k]));
 // Ambiguous competing evidence must be explicitly resolved.
 return candidates.length===1?candidates[0]:null;
}
const bound=(e:Evidence|null)=>e?{objectId:e.objectId,roleRevision:e.roleRevision,partyId:e.partyId,referenceId:e.id,verified:true as const}:null;
function inspect(raw:unknown,now:number){
 const p=snapshot.safeParse(raw);
 if(!p.success||!Number.isFinite(now))return null;
 const s=p.data;
 if(!unique(s.releases.map(r=>r.releaseId))||!unique(s.evidence.map(e=>e.id))||!unique(s.obligations.map(o=>o.id))||!unique(s.currentSellerIds))return null;
 return s;
}
type Block='ongeldige_brongegevens'|'rol_niet_ingesteld'|'verkoper_niet_actueel'|'rolkeuze_bewijs_ontbreekt'|'herbeoordeling_verplicht'|'bevestiging_ontbreekt'|'bevestiging_verouderd'|'publicatietoestemming_verplicht'|'verkopersopdracht_verplicht'|'verkopersfee_verplicht'|'tegenstrijdige_opdracht'|'koperfee_onjuist'|'koperopdracht_verplicht'|'koperfee_verplicht'|'rol_niet_bevestigd';
type Outcome={ok:true;status:'gereed_voor_bevestiging'|'bevestigd';references:{choice:string;permission:string;sellerEngagement:string|null;sellerFee:string|null;buyerFeeReleaseId:string|null}}|{ok:false;reason:Block};
function blocked(reason:Block):Outcome{return {ok:false,reason};}
function derive(s:Snapshot,now:number){
 if(s.side==='onbekend'||s.sellerId===null)return {error:'rol_niet_ingesteld' as const};
 if(!s.objectActive||!s.currentSellerIds.includes(s.sellerId))return {error:'verkoper_niet_actueel' as const};
 const r=s.conflictReview;
 if(!r||r.objectId!==s.objectId||r.roleRevision!==s.currentRevision||r.sellerId!==s.sellerId||r.side!==s.side||r.obligationFingerprint!==s.obligationFingerprint||at(r.reviewedAt)>now)return {error:'herbeoordeling_verplicht' as const};
 const choice=currentProof(s,'seller_choice',s.sellerId,now);
 if(!choice)return {error:'rolkeuze_bewijs_ontbreekt' as const};
 const permission=currentProof(s,'publication_permission',s.sellerId,now);
 const engagement=currentProof(s,'seller_engagement',s.sellerId,now);
 const fee=currentProof(s,'seller_fee',s.sellerId,now);
 // Opposite-side evidence cannot be silently ignored even if expired,
 // pending, ambiguous or tied to a previous role revision. Unresolved
 // obligations must be represented by the authoritative source inventory.
 const incompatibleSeller=s.obligations.some(o=>o.side==='verkoper'&&o.state!=='ended')||s.evidence.some(e=>e.objectId===s.objectId&&['seller_engagement','seller_fee'].includes(e.kind)&&e.reviewStatus!=='rejected'&&e.revokedAt===null);
 const incompatibleBuyer=s.obligations.some(o=>o.side==='koper'&&o.state!=='ended')||s.evidence.some(e=>e.objectId===s.objectId&&['buyer_engagement','buyer_fee'].includes(e.kind)&&e.reviewStatus!=='rejected'&&e.revokedAt===null);
 const buyerRelease=s.releases.find(r=>r.releaseId===s.buyerFeeReleaseId&&r.kind==='buyer_fee');
 const facts:BrokerageRoleFacts={objectId:s.objectId,revision:s.currentRevision,sellerId:s.sellerId,role:s.side,choiceConfirmed:true,conflictReviewed:true,changePending:false,publicationPermission:bound(permission),sellerEngagement:bound(engagement),sellerFee:bound(fee),incompatibleSellerObligation:incompatibleSeller,incompatibleBuyerObligation:incompatibleBuyer,buyerFeeRequired:s.side==='koper',buyerTermsVersionId:buyerRelease?.snapshotId??null};
 const result=reviewPublicationRole(facts);
 if(result!=='toegestaan')return {error:result};
 if(s.side==='verkoper'&&s.buyerFeeReleaseId!==null)return {error:'koperfee_onjuist' as const};
 return {facts,refs:{choice:choice.id,permission:permission!.id,sellerEngagement:engagement?.id??null,sellerFee:fee?.id??null,buyerFeeReleaseId:s.buyerFeeReleaseId}};
}
/** Readiness, NOT a confirmation. Exact legal review and record persistence separate. */
export function reviewRoleConfirmation(raw:unknown,now:number):Outcome{
 const s=inspect(raw,now);if(!s)return blocked('ongeldige_brongegevens');
 const d=derive(s,now);if('error' in d)return blocked(d.error!);
 return {ok:true,status:'gereed_voor_bevestiging',references:d.refs};
}
function confirmed(s:Snapshot,now:number):Outcome{
 const d=derive(s,now);if('error' in d)return blocked(d.error!);
 const c=s.confirmation;if(!c)return blocked('bevestiging_ontbreekt');
 const refs=d.refs;
 const evidenceTimes=s.evidence.filter(e=>[refs.choice,refs.permission,refs.sellerEngagement,refs.sellerFee].includes(e.id)).map(e=>at(e.reviewedAt));
 if(c.objectId!==s.objectId||c.roleRevision!==s.currentRevision||c.side!==s.side||c.sellerId!==s.sellerId||c.conflictFingerprint!==s.obligationFingerprint||c.choiceEvidenceId!==refs.choice||c.permissionEvidenceId!==refs.permission||c.sellerEngagementEvidenceId!==refs.sellerEngagement||c.sellerFeeEvidenceId!==refs.sellerFee||c.buyerFeeReleaseId!==refs.buyerFeeReleaseId||at(c.confirmedAt)>now||at(c.confirmedAt)<Math.max(at(s.conflictReview!.reviewedAt),...evidenceTimes))return blocked('bevestiging_verouderd');
 return {ok:true,status:'bevestigd',references:refs};
}
/** A confirmed, still-current internal role is only one prerequisite for publication. */
export function reviewConfirmedRoleForPublication(raw:unknown,now:number):Outcome{
 const s=inspect(raw,now);return s?confirmed(s,now):blocked('ongeldige_brongegevens');
}
/** For buyer-side bids the exact buyer's reviewed assignment and fee release
 * are additionally required. Seller-side bids may not create buyer obligations. */
export function reviewConfirmedRoleForBid(raw:unknown,partyId:unknown,now:number):Outcome{
 const s=inspect(raw,now);if(!s||!id.safeParse(partyId).success)return blocked('ongeldige_brongegevens');
 const gate=confirmed(s,now);if(!gate.ok)return gate;
 const d=derive(s,now);if('error' in d)return blocked(d.error!);
 const party=partyId as string;
 const engagement=currentProof(s,'buyer_engagement',party,now,s.buyerFeeReleaseId??undefined);
 const fee=currentProof(s,'buyer_fee',party,now,s.buyerFeeReleaseId??undefined);
 const release=s.releases.find(r=>r.releaseId===s.buyerFeeReleaseId);
 const buyer:BuyerRoleFacts={partyId:party,engagement:bound(engagement),fee:fee&&release?{...bound(fee)!,termsVersionId:release.snapshotId}:null};
 const result=reviewBidRole(d.facts,buyer);
 return result==='toegestaan'?gate:blocked(result);
}
