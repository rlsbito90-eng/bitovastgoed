import {describe,it,expect} from 'vitest';
import {matchingSourceFields} from './matchingSourceFields';
import {decodeExtendedMatchingSource,compareRecordedSupplemental} from './matchingExtendedHttpsSource';
const oid='11111111-1111-4111-8111-111111111111',rid='22222222-2222-4222-8222-222222222222',pid='33333333-3333-4333-8333-333333333333',actor='44444444-4444-4444-8444-444444444444';
const makeRow=(fields:readonly string[],values:Record<string,unknown>)=>({...Object.fromEntries(fields.map(k=>[k,null])),...values});
const fixture=()=>({
 schema:'bito-matching-extended-source-v2',area_basis:null,criteria_confirmation:null,
 base:{schema:'bito-matching-source-v1',actor,object_id:oid,complete:true,
 counts:{object:1,relations:1,profiles:1,contacts:0,criteria:0,risks:0,decisions:0,linked:0},
 object:[makeRow(matchingSourceFields.object,{id:oid,status:'beschikbaar',leegstand_pct:10})],
 relations:[makeRow(matchingSourceFields.relations,{id:rid,bedrijfsnaam:'Testrelatie'})],
 profiles:[makeRow(matchingSourceFields.profiles,{id:pid,relatie_id:rid,status:'actief'})],
 contacts:[],criteria:[],risks:[],decisions:[],linked:[]},
 object_extra:{id:oid,bouwjaar:1980,oppervlakte:100,oppervlakte_gbo:90,oppervlakte_bvo:110,oppervlakte_vvo:null,energielabel_v2:'B',verhuurstatus:'verhuurd',leegstand_pct:10},
 profile_extra:[{id:pid,relatie_id:rid,status:'actief',bouwjaar_min:1970,bouwjaar_max:2000,oppervlakte_min:80,oppervlakte_max:120,energielabel_min:'C',verhuur_voorkeur:'leeg',leegstand_max_pct:5,walt_min:3}]
});
describe('extended HTTPS source closed review',()=>{
 it('decodes the complete V2 scope and compares recorded values without inferring criteria confirmation',()=>{
  const v=decodeExtendedMatchingSource(fixture(),oid);
  expect(v.source.actor).toBe(actor);
  expect(compareRecordedSupplemental(v.object,v.profiles.get(pid))).toEqual([
   {id:'bouwjaar',status:'aansluiting'},{id:'energielabel',status:'aansluiting'},{id:'verhuurstatus',status:'afwijking'},
   {id:'leegstand',status:'afwijking'},{id:'oppervlakte',status:'onbekend'},{id:'walt',status:'onbekend'}]);
 });
 it('rejects an incomplete or foreign base',()=>{const v=fixture();v.base.complete=false;expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();});
 it('rejects a foreign object',()=>{const v=fixture();v.object_extra.id=rid;expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();});
 it('rejects a mismatched profile owner',()=>{const v=fixture();v.profile_extra[0].relatie_id=actor;expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();});
 it('rejects missing and duplicate supplemental rows',()=>{const v=fixture();v.profile_extra=[];expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();const w=fixture();w.profile_extra.push(w.profile_extra[0]);expect(()=>decodeExtendedMatchingSource(w,oid)).toThrow();});
 it('rejects conflicting vacancy across source layers',()=>{const v=fixture();v.object_extra.leegstand_pct=11;expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();});
 it('rejects unknown enum, nonfinite numeric and extra fields',()=>{const v=fixture();v.object_extra.energielabel_v2='X';expect(()=>decodeExtendedMatchingSource(v,oid)).toThrow();const w=fixture();w.object_extra.oppervlakte=Infinity;expect(()=>decodeExtendedMatchingSource(w,oid)).toThrow();expect(()=>decodeExtendedMatchingSource({...fixture(),extra:true},oid)).toThrow();});
 it('rejects unsolicited confirmation or area basis',()=>{expect(()=>decodeExtendedMatchingSource({...fixture(),area_basis:'gbo'},oid)).toThrow();expect(()=>decodeExtendedMatchingSource({...fixture(),criteria_confirmation:{}},oid)).toThrow();});
 it('keeps reversed ranges and unknown measurements unknown',()=>{const v=fixture();v.profile_extra[0].bouwjaar_min=2000;v.profile_extra[0].bouwjaar_max=1970;v.object_extra.energielabel_v2='onbekend';const d=decodeExtendedMatchingSource(v,oid);expect(compareRecordedSupplemental(d.object,d.profiles.get(pid)).slice(0,2)).toEqual([{id:'bouwjaar',status:'onbekend'},{id:'energielabel',status:'onbekend'}]);});
 it('does not fabricate criteria for a general route',()=>{const v=decodeExtendedMatchingSource(fixture(),oid);expect(compareRecordedSupplemental(v.object,undefined)).toEqual([]);});
});
