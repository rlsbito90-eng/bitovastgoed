import {describe,it,expect} from 'vitest';
import {projectPipelineFinance,projectObjectFees,DEFAULT_PIPELINE_WEIGHTS,validPipelineWeights} from './pipelineV2Finance';
const a={id:'a',vraagprijs:1000000},b={id:'b',vraagprijs:500000};
const fee=(id:string,v:number)=>({objectId:id,feeSource:'object' as const,pipelineFee:v,realizedFee:0,objectForecastFeeReference:v});
const base={selection:[{id:'a',objectId:'a',projection:{lane:'intake'}},{id:'a2',objectId:'a',projection:{lane:'intake'}},{id:'b',objectId:'b',projection:{lane:'bidding'}},{id:'h',objectId:'h',projection:{lane:'hold'}}],
 objects:[a,b],deals:[],offers:[],fees:[fee('a',20000),fee('b',10000)],weights:{...DEFAULT_PIPELINE_WEIGHTS},complete:true};
describe('Pipeline V2 object finance',()=>{
 it('uses the approved weights and counts each object once; no hold/history',()=>{
  const r=projectPipelineFinance(base);expect(r.total).toMatchObject({count:2,dealValue:1500000,potentialFee:30000,weightedFee:6000,missingFee:0});
  expect(r.lanes.intake.weightedFee).toBe(1000);expect(r.lanes.bidding.weightedFee).toBe(5000);
 });
 it('does not silently fill missing fees or incomplete source with zero',()=>{
  const r=projectPipelineFinance({...base,fees:[fee('a',20000)]});expect(r.total.missingFee).toBe(1);
  expect(projectPipelineFinance({...base,complete:false}).ready).toBe(false);
 });
 it('selects only the exact accepted formal EUR bid; not indicative or unrelated proposal',()=>{
  const d={id:'d',objectId:'a',relatieId:'r',fase:'onderhandeling'};
  const bid={id:'offer',objectId:'a',relatieId:'r',dealId:'d',bedrag:900000,currency:'EUR',status:'geaccepteerd' as const,richting:'van_koper' as const,offerType:'schriftelijk' as const,bodKarakter:'formeel' as const};
  const r=projectPipelineFinance({...base,deals:[d],offers:[bid]});
  expect(r.total.dealValue).toBe(1400000);
  expect(projectPipelineFinance({...base,deals:[d],offers:[{...bid,bodKarakter:'indicatief'}]}).total.missingValue).toBe(1);
  expect(projectPipelineFinance({...base,deals:[{...d,relatieId:'other'}],offers:[bid]}).total.reviewCount).toBe(1);
 });
 it('refuses to double count unresolved portfolio or deal-object package',()=>{
  expect(projectPipelineFinance({...base,objects:[a,{...b,parentObjectId:'a'}]}).total).toMatchObject({missingValue:2,missingFee:2,reviewCount:2});
  expect(projectPipelineFinance({...base,deals:[{id:'d',objectId:'a',relatieId:'r',fase:'closing'}],links:[{dealId:'d',objectId:'b'}]}).total.reviewCount).toBe(2);
 });
 it('reserves 100% for delivery and validates monotonic settings',()=>{
  expect(validPipelineWeights(DEFAULT_PIPELINE_WEIGHTS)).toBe(true);
  expect(validPipelineWeights({...DEFAULT_PIPELINE_WEIGHTS,notary:100})).toBe(false);
  expect(validPipelineWeights({...DEFAULT_PIPELINE_WEIGHTS,matching:2})).toBe(false);
  expect(validPipelineWeights({...DEFAULT_PIPELINE_WEIGHTS,extra:99})).toBe(false);
 });
});

describe('Individual fee cards',()=>{
 it('uses the exact same gross potential (excluding VAT) as the pipeline calculation, not weighted amounts',()=>{
  const fees=projectObjectFees(base);
  expect(fees.get('a')?.potential).toBe(20000);
  expect(fees.get('b')?.potential).toBe(10000);
  expect(projectPipelineFinance(base).total.potentialFee).toBe((fees.get('a')?.potential??0)+(fees.get('b')?.potential??0));
 });
 it('does not display invented or doubled fees for missing/ambiguous sources or realized transactions',()=>{
  expect(projectObjectFees({...base,complete:false}).size).toBe(0);
  expect(projectObjectFees({...base,fees:[fee('a',10000),fee('a',20000)]}).get('a')?.potential).toBeNull();
  expect(projectObjectFees({...base,fees:[{...fee('a',10000),realizedAt:'2026-12-01'}]}).get('a')?.potential).toBeNull();
  expect(projectObjectFees({...base,objects:[a,{...b,parentObjectId:'a'}]}).get('a')?.potential).toBeNull();
  expect(projectObjectFees({...base,fees:[{...fee('a',10000),objectForecastFeeReference:999}]}).get('a')?.potential).toBeNull();
  expect(projectObjectFees({...base,fees:[{...fee('a',10000),feeSource:'deal',dealFeeReference:10000}]}).get('a')?.potential).toBe(10000);
 });
});
