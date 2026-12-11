import {it,expect} from 'vitest';
import {createBrokerageFixture,demo} from './fixture';
import type {BrokeragePayload} from '@/lib/portal/brokerageRegisterContract';
import {brokerageRoundedShare} from '@/lib/portal/brokerageMoney';
const payload:BrokeragePayload={status:'concept',basis_kind:'bod',basis_cents:250000000,basis_description:'Fictief bod',rate_bp:150,fixed_cents:null,bito_share_bp:6000,partner_allocations:[{relationId:demo.partner,shareBp:4000}],bid_id:demo.bid,deal_id:demo.deal,exact_terms:'Fictief voorstel',evidence_reference:null,change_reason:'Nieuw'};
it('fixture supports exact history and all linked dossiers, denies legal acceptance and stale writes, resets independently',async()=>{
 const run=createBrokerageFixture();
 const cmd={actie:'registreren' as const,objectId:demo.objectId,streamId:null,payerId:demo.buyer,side:'koper' as const,expectedRevision:0,payload};
 const first=await run(cmd);if(first.actie!=='registreren')throw Error('wrong result');
 const next={...cmd,streamId:first.streamId,expectedRevision:1,payload:{...payload,status:'voorgesteld' as const}};
 await run(next);await expect(run(next)).rejects.toThrow();
 for(const [scope,targetId,objectId] of [['bod',demo.bid,demo.objectId],['deal',demo.deal,demo.objectId],['relatie',demo.buyer,null],['relatie',demo.partner,null]] as const){
  const r=await run({actie:'gekoppeld',scope,targetId,objectId,after:null});if(r.actie!=='gekoppeld')throw Error('wrong result');expect(r.items[0]).toMatchObject({revision:2,gross_cents:3750000,bito_share_bp:6000});
 }
 const h=await run({actie:'historie',objectId:demo.objectId,streamId:first.streamId,before:null});if(h.actie!=='historie')throw Error('wrong result');expect(h.items.map(r=>r.revision)).toEqual([2,1]);
 await expect(run({...next,expectedRevision:2,payload:{...payload,status:'akkoord_gecontroleerd',evidence_reference:'test'}})).rejects.toThrow();
 expect(await createBrokerageFixture()({actie:'lezen',objectId:demo.objectId,after:null})).toMatchObject({items:[]});
 expect(brokerageRoundedShare(99999999999999,9999)).toBe(Number((99999999999999n*9999n+5000n)/10000n));
});
