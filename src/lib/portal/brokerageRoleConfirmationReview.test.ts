import {describe,it,expect} from 'vitest';
import {reviewRoleConfirmation,reviewConfirmedRoleForPublication,reviewConfirmedRoleForBid,type RoleEvidenceSnapshot} from './brokerageRoleConfirmationReview';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.parse('2026-12-13T12:00:00Z'),agreedAt='2026-12-10T12:00:00Z',reviewedAt='2026-12-11T12:00:00Z',confirmedAt='2026-12-12T12:00:00Z';
const objectId=id(1),sellerId=id(2),buyerId=id(3),reviewedBy=id(4),fingerprint='f'.repeat(64);
const releases:RoleEvidenceSnapshot['releases']=(['seller_mandate','seller_engagement','seller_fee','buyer_fee'] as const).map((kind,i)=>({kind,releaseId:id(10+i),snapshotId:id(20+i),bodyHash:String(i+1).repeat(64)}));
const proof=(kind:RoleEvidenceSnapshot['evidence'][number]['kind'],i:number,releaseIndex:number,partyId=sellerId):RoleEvidenceSnapshot['evidence'][number]=>({id:id(i),objectId,roleRevision:1,partyId,kind,releaseId:releases[releaseIndex].releaseId,snapshotId:releases[releaseIndex].snapshotId,bodyHash:releases[releaseIndex].bodyHash,artifactHash:'a'.repeat(64),agreedAt,reviewedAt,reviewedBy,expiresAt:null,revokedAt:null,reviewStatus:'verified'});
function fixture(side:'koper'|'verkoper'):RoleEvidenceSnapshot{
 const evidence=[proof('seller_choice',30,0),proof('publication_permission',31,0),...(side==='verkoper'?[proof('seller_engagement',32,1),proof('seller_fee',33,2)]:[])];
 const buyerFeeReleaseId=side==='koper'?releases[3].releaseId:null;
 return {objectId,currentRevision:1,sellerId,side,currentSellerIds:[sellerId],objectActive:true,releases,evidence,obligationFingerprint:fingerprint,obligations:[],conflictReview:{objectId,roleRevision:1,sellerId,side,obligationFingerprint:fingerprint,reviewedBy,reviewedAt},buyerFeeReleaseId,confirmation:{objectId,roleRevision:1,side,sellerId,conflictFingerprint:fingerprint,choiceEvidenceId:id(30),permissionEvidenceId:id(31),sellerEngagementEvidenceId:side==='verkoper'?id(32):null,sellerFeeEvidenceId:side==='verkoper'?id(33):null,buyerFeeReleaseId,confirmedBy:reviewedBy,confirmedAt}};
}
const deny=(s:unknown,reason:string)=>expect(reviewConfirmedRoleForPublication(s,now)).toEqual({ok:false,reason});
describe('authoritative role evidence review (no persistence or publication)',()=>{
 it('distinguishes readiness from actual confirmation for both roles',()=>{
  for(const side of ['koper','verkoper'] as const){
   const s=fixture(side);
   const unconfirmed={...s,confirmation:null};
   expect(reviewRoleConfirmation(unconfirmed,now)).toMatchObject({ok:true,status:'gereed_voor_bevestiging'});
   deny(unconfirmed,'bevestiging_ontbreekt');
   expect(reviewConfirmedRoleForPublication(s,now)).toMatchObject({ok:true,status:'bevestigd'});
  }
 });
 it('requires seller choice, permission, actual current seller and matching exact released document',()=>{
  const s=fixture('verkoper');
  deny({...s,currentSellerIds:[buyerId]},'verkoper_niet_actueel');
  deny({...s,objectActive:false},'verkoper_niet_actueel');
  deny({...s,evidence:s.evidence.slice(1)},'rolkeuze_bewijs_ontbreekt');
  for(const patch of [{objectId:buyerId},{roleRevision:2},{partyId:buyerId},{bodyHash:'0'.repeat(64)},{snapshotId:id(80)},{reviewStatus:'pending'},{revokedAt:reviewedAt},{expiresAt:reviewedAt},{reviewedAt:'2026-12-14T12:00:00Z'}]){
   deny({...s,evidence:s.evidence.map(e=>e.kind==='publication_permission'?{...e,...patch}:e)},'publicatietoestemming_verplicht');
  }
  deny({...s,evidence:[...s.evidence,proof('publication_permission',88,0)]},'publicatietoestemming_verplicht');
  deny({...s,evidence:s.evidence.filter(e=>e.kind!=='seller_fee')},'verkopersfee_verplicht');
  deny({...s,evidence:s.evidence.filter(e=>e.kind!=='seller_engagement')},'verkopersopdracht_verplicht');
 });
 it('fails closed on conflict changes, revision drift, or mismatched confirmation',()=>{
  const s=fixture('koper');
  deny({...s,obligationFingerprint:'e'.repeat(64)},'herbeoordeling_verplicht');
  deny({...s,conflictReview:null},'herbeoordeling_verplicht');
  deny({...s,currentRevision:2},'herbeoordeling_verplicht');
  deny({...s,confirmation:{...s.confirmation!,permissionEvidenceId:id(91)}},'bevestiging_verouderd');
  deny({...s,confirmation:{...s.confirmation!,confirmedAt:agreedAt}},'bevestiging_verouderd');
  deny({...s,confirmation:{...s.confirmation!,confirmedAt:'2026-12-14T12:00:00Z'}},'bevestiging_verouderd');
  deny({...s,obligations:[{id:id(70),side:'verkoper',state:'unresolved'}]},'tegenstrijdige_opdracht');
  deny({...s,evidence:[...s.evidence,{...proof('seller_fee',70,2),roleRevision:2,reviewStatus:'pending'}]},'tegenstrijdige_opdracht');
  deny({...fixture('verkoper'),obligations:[{id:id(70),side:'koper',state:'active'}]},'tegenstrijdige_opdracht');
 });
 it('requires buyer-specific engagement and exact fee version only for buyer-side bids',()=>{
  const s=fixture('koper');
  expect(reviewConfirmedRoleForBid(s,buyerId,now)).toEqual({ok:false,reason:'koperopdracht_verplicht'});
  const engagement=proof('buyer_engagement',40,3,buyerId),fee=proof('buyer_fee',41,3,buyerId);
  expect(reviewConfirmedRoleForBid({...s,evidence:[...s.evidence,engagement]},buyerId,now)).toEqual({ok:false,reason:'koperfee_verplicht'});
  const complete={...s,evidence:[...s.evidence,engagement,fee]};
  expect(reviewConfirmedRoleForBid(complete,buyerId,now)).toMatchObject({ok:true,status:'bevestigd'});
  expect(reviewConfirmedRoleForBid(complete,id(98),now)).toEqual({ok:false,reason:'koperopdracht_verplicht'});
  expect(reviewConfirmedRoleForBid(complete,sellerId,now)).toEqual({ok:false,reason:'tegenstrijdige_opdracht'});
  expect(reviewConfirmedRoleForBid({...complete,evidence:complete.evidence.map(e=>e.id===fee.id?{...e,bodyHash:'0'.repeat(64)}:e)},buyerId,now)).toEqual({ok:false,reason:'koperfee_verplicht'});
  expect(reviewConfirmedRoleForBid(fixture('verkoper'),buyerId,now)).toMatchObject({ok:true,status:'bevestigd'});
  expect(reviewConfirmedRoleForBid({...fixture('verkoper'),evidence:[...fixture('verkoper').evidence,fee]},buyerId,now)).toEqual({ok:false,reason:'tegenstrijdige_opdracht'});
 });
 it('rejects invalid snapshots and ambiguous duplicate records',()=>{
  const s=fixture('koper');
  for(const x of [null,{}, {...s,verified:true},{...s,evidence:[...s.evidence,s.evidence[0]]},{...s,releases:[...s.releases,s.releases[0]]}])deny(x,'ongeldige_brongegevens');
  deny({...s,buyerFeeReleaseId:null},'koperfee_onjuist');
 });
});
