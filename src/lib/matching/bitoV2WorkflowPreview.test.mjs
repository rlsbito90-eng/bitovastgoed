import {describe,it,expect} from 'vitest';
import {previewV2Decision,previewV2Correction} from './matchingV2WorkflowPreview';
import {berekenObjectKandidaatReadModel} from './objectCandidateReadModel';
const oid='11111111-1111-4111-8111-111111111111',a='22222222-2222-4222-8222-222222222222',b='33333333-3333-4333-8333-333333333333',s='44444444-4444-4444-8444-444444444444',pa='55555555-5555-4555-8555-555555555555',pb='66666666-6666-4666-8666-666666666666';
const ids=['bouwjaar','energielabel','verhuurstatus','leegstand','oppervlakte','walt'];
const make=status=>ids.map(id=>({id,status:id==='bouwjaar'?status:'niet_ingevuld'}));
function fixture(){
 const relation=id=>({id,bedrijfsnaam:'Relatie '+id,commercialRoles:['koper'],assetClasses:['residentieel'],regio:['Amsterdam']});
 const profile=(id,relatieId)=>({id,relatieId,status:'actief',naam:'Zoekprofiel',typeVastgoed:['residentieel'],regio:['Amsterdam'],prijsMax:500000,dealTypeIds:['fixture-belegging']});
 const input={object:{id:oid,status:'beschikbaar',type:'residentieel',plaats:'Amsterdam',vraagprijs:300000,dealTypeIds:['fixture-belegging'],verkoperRelatieId:s},relaties:[relation(a),relation(b),relation(s)],zoekprofielen:[profile(pa,a),profile(pb,b)],reedsGekoppeld:new Set(),besluiten:{},excludedSellerRelations:new Set([s]),weightedReview:true,supplementalReview:new Map([[pa,make('aansluiting')],[pb,make('afwijking')]])};
 return {input,criteria:new Map(),names:new Map([[a,'A'],[b,'B'],[s,'S']])};
}
const dec={object_id:oid,relation_ids:[a,b],status:'afgewezen',reason:'budget'};
const cor={object_id:oid,relation_id:a,profile_id:pa,score:85,reason:'Commerciële beoordeling'};
describe('combined read-only workflow',()=>{
 it('returns exact authorized candidates without mutation',()=>{const f=fixture();const x=previewV2Decision(f,dec,'rev');expect(x).toMatchObject({read_only:true,write_enabled:false,relation_ids:[a,b],companies:[{id:a,name:'A'},{id:b,name:'B'}]});expect(f.input.besluiten).toEqual({});});
 it('rejects seller and linked candidate',()=>{const f=fixture();expect(()=>previewV2Decision(f,{...dec,relation_ids:[s]},'rev')).toThrow();f.input.reedsGekoppeld.add(b);expect(()=>previewV2Decision(f,dec,'rev')).toThrow();});
 it('rejects invalid reason, duplicates and extra identity',()=>{const f=fixture();for(const q of [{...dec,reason:'unknown'},{...dec,relation_ids:[a,a]},{...dec,actor_id:a}])expect(()=>previewV2Decision(f,q,'rev')).toThrow();});
 it('retains the original computed score and qualification',()=>{const f=fixture();const orig=berekenObjectKandidaatReadModel(f.input,f.criteria).find(r=>r.relatieId===a);const x=previewV2Correction(f,cor,'rev');expect(x).toMatchObject({original_score:orig.weighted.score,proposed_score:85,coverage:orig.weighted.coverage,qualification:orig.besteRoute.kwalificatie,persisted:false,write_enabled:false});expect(berekenObjectKandidaatReadModel(f.input,f.criteria).find(r=>r.relatieId===a).weighted).toEqual(orig.weighted);});
 it('rejects foreign profile, seller, no reason or out-of-range score',()=>{const f=fixture();for(const q of [{...cor,profile_id:pb},{...cor,relation_id:s,profile_id:null},{...cor,reason:' '},{...cor,score:101}])expect(()=>previewV2Correction(f,q,'rev')).toThrow();});
 it('rejects correction of an unscored route',()=>{const f=fixture();f.input.zoekprofielen[0].prijsMax=null;f.input.zoekprofielen[0].dealTypeIds=[];expect(()=>previewV2Correction(f,cor,'rev')).toThrow();});
});
