// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {scopePilotPublication} from './pilotPublicationScope';
import {EXTERNAL_HTTP_PORTS,type ExternalHttpDbs} from './connectExternalComposition';
import {V1_PAGE_SQL,V1_DETAIL_SQL,V1_BROCHURE_SQL,V1_MEDIA_SQL} from './versionedOfferHttp';
import {V1_ACTION_SQL} from './agreementHttp';
import {FRESH_TERMS_SQL} from './freshTermsPorts';
import {FRESH_OWN_RECEIPTS_SQL} from './freshHistoryPorts';
import {OWN_PILOT_REFS_SQL} from './pilotRegistrationProofRefPorts';
import {OWN_PILOT_PROOF_SQL} from './pilotRegistrationProofPorts';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',version='33333333-3333-4333-8333-333333333333';
const identity=['issuer','subject','email'],hash='a'.repeat(64);
function setup(){
 let open=true;
 const db=Object.fromEntries(EXTERNAL_HTTP_PORTS.map(k=>[k,{query:vi.fn(async(_s:string,_v:readonly unknown[]):Promise<{rows:unknown[]} >=>({rows:[]}))}])) as unknown as ExternalHttpDbs;
 const ports=scopePilotPublication(db,()=>open?{allowsPublicationId:i=>i===id,allowsPublication:(i,r)=>i===id&&r===2}:null);
 const mock=(port:keyof ExternalHttpDbs)=>vi.mocked(db[port].query);
 return {ports,mock,close(){open=false}};
}
describe('single-publication pilot transport boundary',()=>{
 it('projects only the pinned list and detail revision, removes all other list items and cursors',async()=>{
  const x=setup(),item={id,revision:2,titel:'permitted'},outside={id:other,revision:2,titel:'private canary'},stale={id,revision:1,titel:'old'};
  x.mock('offer').mockResolvedValueOnce({rows:[{item:outside},{item:stale},{item}]});
  expect(await x.ports.offer.query(V1_PAGE_SQL,[...identity,null,25])).toEqual({rows:[{item}]});
  expect(await x.ports.offer.query(V1_PAGE_SQL,[...identity,other,25])).toEqual({rows:[]});
  expect(await x.ports.offer.query(V1_DETAIL_SQL,[...identity,other])).toEqual({rows:[]});
  expect(x.mock('offer')).toHaveBeenCalledTimes(1);
  x.mock('offer').mockResolvedValueOnce({rows:[{item:outside}]});
  expect(await x.ports.offer.query(V1_DETAIL_SQL,[...identity,id])).toEqual({rows:[]});
  x.mock('offer').mockResolvedValueOnce({rows:[{item:stale}]});
  expect(await x.ports.offer.query(V1_DETAIL_SQL,[...identity,id])).toEqual({rows:[]});
  x.mock('offer').mockResolvedValueOnce({rows:[{item}]});
  expect(await x.ports.offer.query(V1_DETAIL_SQL,[...identity,id])).toEqual({rows:[{item}]});
 });
 it('rejects unauthorized media, brochure, commercial actions and terms before SQL',async()=>{
  const x=setup();
  for(const sql of [V1_BROCHURE_SQL,V1_MEDIA_SQL]){await expect(x.ports.offer.query(sql,[...identity,other,2,version])).rejects.toThrow();await expect(x.ports.offer.query(sql,[...identity,id,1,version])).rejects.toThrow();}
  await expect(x.ports.action.query(V1_ACTION_SQL,[...identity,JSON.stringify({actie:'interesse',id:other,revision:2})])).rejects.toThrow();
  await expect(x.ports.terms.query(FRESH_TERMS_SQL,[...identity,'object',JSON.stringify({actie:'lezen',id:other,revision:2,soort:'buyer_fee'})])).rejects.toThrow();
  for(const k of ['offer','action','terms'] as const)expect(x.mock(k)).not.toHaveBeenCalled();
  await x.ports.action.query(V1_ACTION_SQL,[...identity,JSON.stringify({actie:'interesse',id,revision:2})]);
  expect(x.mock('action')).toHaveBeenCalledOnce();
 });
 it('removes unrelated locked publications and denies mixed activity or receipt history',async()=>{
  const x=setup();
  x.mock('action').mockResolvedValueOnce({rows:[{result:{ok:true,items:[{id:other,revision:2},{id,revision:2}],nextCursor:other}}]});
  expect(await x.ports.action.query(V1_ACTION_SQL,[...identity,JSON.stringify({actie:'afgeschermd',cursor:null})])).toEqual({rows:[{result:{ok:true,items:[{id,revision:2}],nextCursor:null}}]});
  x.mock('action').mockResolvedValueOnce({rows:[{result:{ok:true,items:[{referentie:version,type:'interesse',datum:'2026-12-09T12:00:00Z',revision:2,titel:'Other',publicatieId:other,status:'ontvangen',bijgewerkt:null,momenten:[],voorkeur:null,bod:null}],nextCursor:null}}]});
  await expect(x.ports.action.query(V1_ACTION_SQL,[...identity,JSON.stringify({actie:'activiteiten',cursor:null,type:null})])).rejects.toThrow();
  x.mock('receipt').mockResolvedValueOnce({rows:[{result:[{bewijs:version,soort:'buyer_fee',objectId:other,propositie:{titel:'Other',regio:'Regio',publicatieId:other,revision:2},voorwaardenId:version,versie:1,hash,tekst:'Fictief',partij:'Test',contact:'Test',datum:'2026-12-09T12:00:00Z',bevoegd:true,ingetrokken:false}]}]});
  await expect(x.ports.receipt.query(FRESH_OWN_RECEIPTS_SQL,[...identity,null,version])).rejects.toThrow();
 });
 it('denies unknown SQL and closure, including a gate that expires during a query',async()=>{
  const x=setup();await expect(x.ports.offer.query('select 1',identity)).rejects.toThrow();expect(x.mock('offer')).not.toHaveBeenCalled();
  x.mock('offer').mockImplementationOnce(async()=>{x.close();return {rows:[{item:{id,revision:2}}]}});
  await expect(x.ports.offer.query(V1_PAGE_SQL,[...identity,null,25])).rejects.toThrow();
  await expect(x.ports.action.query(V1_ACTION_SQL,[...identity,JSON.stringify({actie:'interesse',id,revision:2})])).rejects.toThrow();expect(x.mock('action')).not.toHaveBeenCalled();
 });
});

describe('platform registration evidence inside pilot boundary',()=>{
 it('passes only linked metadata, rejects substituted reference and closed policy',async()=>{
  const x=setup(),ref={bewijs:version,ndaBewijs:id,datum:'2026-12-10T00:00:00Z',termsVersion:1,privacyVersion:1};
  x.mock('receipt').mockResolvedValueOnce({rows:[{result:[ref]}]});
  expect(await x.ports.receipt.query(OWN_PILOT_REFS_SQL,[...identity,id])).toEqual({rows:[{result:[ref]}]});
  x.mock('receipt').mockResolvedValueOnce({rows:[{result:[{...ref,ndaBewijs:other}]}]});
  await expect(x.ports.receipt.query(OWN_PILOT_REFS_SQL,[...identity,id])).rejects.toThrow();
  x.mock('receipt').mockResolvedValueOnce({rows:[{result:{proof:{},documents:{}}}]});
  await expect(x.ports.receipt.query(OWN_PILOT_PROOF_SQL,[...identity,version])).rejects.toThrow();
  x.close();await expect(x.ports.receipt.query(OWN_PILOT_REFS_SQL,[...identity,id])).rejects.toThrow();
 });
});
