import {describe,it,expect} from 'vitest';
import {komendeBodGeldigheid,gerealiseerdeCourtagePerMaand,lopendeFaseVerdeling} from './cockpit';
import {summarizeUnifiedFees,type UnifiedFeeRecord} from '@/lib/lifecycle/feeReporting';
import {bepaalLopendeTransacties} from './lopendeTransacties';
import type {Bieding} from '@/lib/biedingen/types';
const now=new Date('2026-12-16T22:00:00Z');
const objects=[{id:'a',titel:'A',status:'beschikbaar'},{id:'b',titel:'B',status:'beschikbaar',isArchived:true}];
const bid=(id:string,over:Partial<Bieding>={}):Parameters<typeof komendeBodGeldigheid>[0][number]=>({id,objectId:'a',relatieId:'r',status:'ontvangen',richting:'van_koper',geldigTot:'2026-12-17',...over});
describe('commerciële cockpit',()=>{
 it('seven calendar days include today and the sixth day, not the seventh',()=>{
  const r=komendeBodGeldigheid([bid('today',{geldigTot:'2026-12-16'}),bid('last',{geldigTot:'2026-12-22'}),bid('outside',{geldigTot:'2026-12-23'}),bid('past',{geldigTot:'2026-12-15'})],objects,now);
  expect(r.items.map(b=>b.id)).toEqual(['today','last']);
  expect(r.items[0].tijd).toBeNull();
 });
 it('does not count expired times, internal, accepted, draft or archived records; deduplicates IDs',()=>{
  const r=komendeBodGeldigheid([bid('ok'),bid('ok'),bid('expired',{geldigTot:'2026-12-16',geldigTotTijd:'22:00'}),bid('accepted',{status:'geaccepteerd'}),bid('draft',{status:'concept'}),bid('internal',{richting:'intern'}),bid('archive',{objectId:'b'}),bid('invalid',{geldigTotTijd:'29:00'})],objects,now);
  expect(r.items.map(b=>b.id)).toEqual(['ok']);
  expect(r.ongeldigeRegistraties).toBe(1);
 });
 it('uses Amsterdam day after UTC midnight boundary',()=>{
  const r=komendeBodGeldigheid([bid('old',{geldigTot:'2026-12-16'}),bid('new',{geldigTot:'2026-12-17'})],objects,new Date('2026-12-16T23:30:00Z'));
  expect(r.items.map(b=>b.id)).toEqual(['new']);
 });
 it('monthly amounts sum to the canonical realized KPI and exclude forecast',()=>{
  const rows:UnifiedFeeRecord[]=[{objectId:'a',feeSource:'deal',pipelineFee:0,realizedFee:500,realizedAt:'2026-02-01T12:00:00Z'},{objectId:'b',feeSource:'object',pipelineFee:9000,realizedFee:0},{objectId:'c',feeSource:'deal',pipelineFee:0,realizedFee:1000,realizedAt:'2025-02-01T12:00:00Z'}];
  const monthly=gerealiseerdeCourtagePerMaand(rows,2026);
  expect(monthly).toHaveLength(12);expect(monthly[1]).toBe(500);
  expect(monthly.reduce((a,b)=>a+b,0)).toBe(summarizeUnifiedFees(rows,2026).gerealiseerdBedrag);
 });
 it('phase distribution includes all objects rather than just the three visible deals',()=>{
  const objecten=Array.from({length:5},(_,i)=>({id:String(i),titel:String(i),status:'beschikbaar'}));
  const kandidaten=objecten.map(o=>({id:o.id,objectId:o.id,relatieId:'r',pipelineFase:'onderhandeling'}));
  kandidaten.push({id:'extra',objectId:'0',relatieId:'r2',pipelineFase:'indicatieve_bieding'});
  const args={objecten,kandidaten};
  expect(bepaalLopendeTransacties(args,now).items).toHaveLength(3);
  const all=bepaalLopendeTransacties(args,now,Number.POSITIVE_INFINITY);
  expect(lopendeFaseVerdeling(all.items)).toEqual([{fase:'onderhandeling',label:'Onderhandeling',aantal:5}]);
 });
});
