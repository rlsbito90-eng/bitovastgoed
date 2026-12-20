import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectObjectPipeline, projectSignalOwners } from '../../src/lib/dashboard/dashboardV2Projection.ts';
const f = JSON.parse(readFileSync(new URL('../../src/lib/dashboard/dashboardV2Projection.fixture.json', import.meta.url), 'utf8'));
test('one object per configured phase, including an explicit unassigned bucket', () => {
  assert.deepEqual(projectObjectPipeline(f.objects, f.stages), f.expectedPipeline);
  assert.deepEqual(projectObjectPipeline(f.objects, {...f.stages, rows:[...f.stages.rows].reverse()}), f.expectedPipeline);
});
test('incomplete or duplicate source fails closed, not zero', () => {
  assert.equal(projectObjectPipeline(null, f.stages), null);
  assert.equal(projectObjectPipeline(f.objects, null), null);
  assert.equal(projectObjectPipeline({...f.objects,exactCount:7}, f.stages), null);
  assert.equal(projectObjectPipeline(f.objects,{...f.stages,exactCount:5}), null);
  assert.equal(projectObjectPipeline({...f.objects,rows:[...f.objects.rows.slice(1),f.objects.rows[1]]}, f.stages), null);
  assert.equal(projectObjectPipeline(f.objects,{rows:[],exactCount:0}), null);
});
test('verified empty object source has real zero counts', () => {
  const x = projectObjectPipeline({rows:[],exactCount:0}, f.stages);
  assert.equal(x.activeObjects,0); assert.equal(x.unassigned,0); assert.ok(x.stages.every(s=>s.count===0));
});
test('lost and unconfigured stages never drop active objects', () => {
  const s = {...f.stages, rows:f.stages.rows.map(row => row.id==='bids'?{...row,isLost:true}:row)};
  const x = projectObjectPipeline(f.objects,s);
  assert.equal(x.activeObjects,4); assert.equal(x.unassigned,2); assert.equal(x.stages.some(a=>a.id==='bids'),false);
});
test('only exact proven visible task owns the signal; independent actions stay visible', () => {
  assert.deepEqual(projectSignalOwners(f.work,f.signals),f.expectedOwners);
});
test('link to hidden or missing task is not suppressed', () => {
  const x = projectSignalOwners({rows:[],exactCount:0},f.signals);
  assert.equal(x[0].primary,'signal'); assert.equal(x[0].verifyLink,true);
});
test('ambiguous identities or incomplete snapshot reject projection', () => {
  assert.equal(projectSignalOwners({...f.work,exactCount:3},f.signals),null);
  assert.equal(projectSignalOwners(f.work,{...f.signals,rows:[...f.signals.rows.slice(1),f.signals.rows[1]]}),null);
});
