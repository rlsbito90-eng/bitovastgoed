// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakBrokerageReviewPort,BROKERAGE_REVIEW_SQL} from './brokerageRegisterReviewPort';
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
