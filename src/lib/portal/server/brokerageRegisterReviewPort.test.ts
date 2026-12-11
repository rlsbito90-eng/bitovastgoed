// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakBrokerageReviewPort,maakBrokerageProductionCandidatePort,BROKERAGE_REVIEW_SQL} from './brokerageRegisterReviewPort';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
describe('isolated commercial review adapter',()=>{
 it('rejects real origins, shared transports and invalid actor before access',async()=>{
  const a={query:vi.fn(async()=>({rows:[{result:[]}]}))},b={query:vi.fn(async()=>({rows:[{result:[]}]}))};
  expect(()=>maakBrokerageReviewPort({reviewOrigin:'https://bito.nl',readDb:a,writeDb:b})).toThrow();
  expect(()=>maakBrokerageReviewPort({reviewOrigin:'https://review.invalid',readDb:a,writeDb:a})).toThrow();
  const run=maakBrokerageReviewPort({reviewOrigin:'https://review.invalid',readDb:a,writeDb:b});
  await expect(run('wrong',{actie:'lezen',objectId:id(1),after:null})).rejects.toThrow();expect(a.query).not.toHaveBeenCalled();
  await expect(run(id(2),{actie:'lezen',objectId:id(1),after:null})).resolves.toEqual({actie:'lezen',objectId:id(1),items:[]});
  expect(a.query).toHaveBeenCalledWith(BROKERAGE_REVIEW_SQL.list,[id(2),id(1),null]);expect(b.query).not.toHaveBeenCalled();
 });
});

it('production candidate port requires exact reviewed target and denies legal status before transport',async()=>{
 const identity=(await import('../../../../portal-server/production-boundary.mjs')).APPROVED_PRODUCTION_IDENTITY;
 const readDb={query:vi.fn(async()=>({rows:[{result:[]}]}))},writeDb={query:vi.fn(async()=>({rows:[]}))};
 expect(()=>maakBrokerageProductionCandidatePort({...identity,crmOrigin:'https://other.invalid',readDb,writeDb})).toThrow();
 const run=maakBrokerageProductionCandidatePort({...identity,readDb,writeDb});
 await expect(run(id(2),{actie:'lezen',objectId:id(1),after:null})).resolves.toEqual({actie:'lezen',objectId:id(1),items:[]});
 await expect(run(id(2),{actie:'registreren',objectId:id(1),streamId:id(4),payerId:id(3),side:'koper',expectedRevision:2,payload:{status:'akkoord_gecontroleerd',basis_kind:'vast_bedrag',basis_cents:null,basis_description:'Test',rate_bp:null,fixed_cents:10000,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:'Test akkoord',evidence_reference:'Test',change_reason:'Test'}})).rejects.toThrow();
 expect(writeDb.query).not.toHaveBeenCalled();
});
