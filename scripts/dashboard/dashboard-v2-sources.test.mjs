import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDashboardObjects,parseDashboardStages,projectDashboardFees } from '../../src/lib/dashboard/dashboardV2SourceProof.ts';
import { projectObjectPipeline } from '../../src/lib/dashboard/dashboardV2Projection.ts';
const f=JSON.parse(readFileSync(new URL('../../src/lib/dashboard/dashboardV2Sources.fixture.json',import.meta.url),'utf8'));
const objects=parseDashboardObjects(f.objects),now=new Date(f.now);
const read=(data)=>({data,count:data.length,error:null});
const editFee=(changes)=>read(f.fees.data.map((r,i)=>i===2?{...r,...changes}:r));
test('exact object, pipeline and fee projections, Amsterdam midnight and cents',()=>{
  assert.deepEqual(projectObjectPipeline(objects,parseDashboardStages(f.definitions,f.stages)),f.expectedPipeline);
  assert.deepEqual(projectDashboardFees(objects,f.fees,now),f.expectedFees);
});
test('count mismatch, missing count, failed source or duplicate ID fails closed',()=>{
  for(const r of [{...f.objects,count:1001},{...f.objects,count:null},{...f.objects,error:{message:'unavailable'}},read([f.objects.data[0],f.objects.data[0]])])assert.equal(parseDashboardObjects(r),null);
  assert.equal(parseDashboardStages(f.definitions,{...f.stages,count:99}),null);
  assert.equal(projectDashboardFees(objects,{...f.fees,count:99},now),null);
});
test('equal number of fee rows with wrong object IDs is not complete',()=>{
  assert.equal(projectDashboardFees(objects,editFee({object_id:'unknown'}),now),null);
  assert.equal(projectDashboardFees(objects,editFee({object_id:'a'}),now),null);
  assert.equal(projectDashboardFees(objects,read(f.fees.data.slice(0,3)),now),null);
});
test('no arbitrary default selection or candidate phase mixing',()=>{
  const data=f.definitions.data.map(x=>({...x,entity_type:'object'}));
  assert.equal(parseDashboardStages(read(data),f.stages),null);
  assert.equal(parseDashboardStages(read(data.map(x=>({...x,is_default:false}))),f.stages),null);
  assert.equal(parseDashboardStages(f.definitions,f.stages).rows.length,2);
});
test('malformed, future, ambiguous and nonpositive fee data fails closed',()=>{
  for(const changes of [{realized_at:null},{realized_at:'2026-02-30T00:00:00Z'},{realized_at:'2026-04-01T00:00:00Z'},{realized_at:'2026-01-01'},{realized_fee:'bad'},{realized_fee:-1},{pipeline_fee:5},{fee_source:'object'}])assert.equal(projectDashboardFees(objects,editFee(changes),now),null,JSON.stringify(changes));
});
test('verified zero differs from missing data',()=>{
  const empty=parseDashboardObjects(read([]));
  assert.deepEqual(projectDashboardFees(empty,read([]),now),{version:1,year:2026,throughMonth:3,expectedCents:0,realizedCents:0,monthlyCents:Array(12).fill(0),realizedMissing:0,activeWithoutFee:0});
  assert.equal(projectDashboardFees(empty,null,now),null);
});

test('closed deal with missing fee reference hides realized total but keeps verified expected amount',()=>{
  const x=projectDashboardFees(objects,editFee({realized_fee:0,deal_fee_reference:null}),now);
  assert.equal(x.expectedCents,1000001);assert.equal(x.realizedCents,null);assert.equal(x.monthlyCents,null);assert.equal(x.realizedMissing,1);
});
