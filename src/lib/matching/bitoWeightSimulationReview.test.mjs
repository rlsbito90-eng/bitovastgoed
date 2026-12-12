import {describe,it,expect} from 'vitest';
import {weights,validatePreviewWeights,assessBitoStandard} from './bitoStandardScoringReview.mjs';
import {MatchingReadService} from './matchingReadService';
const oid='11111111-1111-4111-8111-111111111111',a='22222222-2222-4222-8222-222222222222',b='33333333-3333-4333-8333-333333333333',s='44444444-4444-4444-8444-444444444444',pa='55555555-5555-4555-8555-555555555555',pb='66666666-6666-4666-8666-666666666666',actor='77777777-7777-4777-8777-777777777777';
const custom={...weights,locatie:10,aanvullend:25};
const ids=['bouwjaar','energielabel','verhuurstatus','leegstand','oppervlakte','walt'];
const make=status=>ids.map(id=>({id,status:id==='bouwjaar'?status:'niet_ingevuld'}));
function fixture(complete=true){
 const relation=id=>({id,bedrijfsnaam:'Relatie '+id,commercialRoles:['koper'],assetClasses:['residentieel'],regio:['Amsterdam']});
 const profile=(id,relatieId)=>({id,relatieId,status:'actief',naam:'Zoekprofiel',typeVastgoed:['residentieel'],regio:['Amsterdam'],...(complete?{prijsMax:500000,dealTypeIds:['fixture-belegging']}:{})});
 const input={object:{id:oid,status:'beschikbaar',type:'residentieel',plaats:'Amsterdam',vraagprijs:300000,...(complete?{dealTypeIds:['fixture-belegging']}:{}),verkoperRelatieId:s},relaties:[relation(a),relation(b),relation(s)],zoekprofielen:[profile(pa,a),profile(pb,b)],reedsGekoppeld:new Set(),besluiten:{},excludedSellerRelations:new Set([s]),weightedReview:true,supplementalReview:new Map([[pa,make('aansluiting')],[pb,make('afwijking')]])};
 const access={userId:actor,scopeRevision:'r1'},source={input,criteria:new Map(),names:new Map([[a,'A'],[b,'B'],[s,'S']]),complete:true,scopeRevision:'r1'};
 const ports={authorize:async()=>access,readAuthorized:async()=>({access,source}),readComplete:async()=>source,newId:()=>actor,now:()=>1};
 return {ports,source,access};
}
describe('nonpersistent weight simulation',()=>{
 it('accepts standard and custom exact totals',()=>{expect(validatePreviewWeights(weights)).toEqual(weights);expect(validatePreviewWeights(custom)).toEqual(custom);});
 it('rejects invalid totals, nonintegers and unknown fields',()=>{expect(()=>validatePreviewWeights({...weights,locatie:31})).toThrow();expect(()=>validatePreviewWeights({...weights,locatie:29.5,budget:15.5})).toThrow();expect(()=>validatePreviewWeights({...weights,x:0})).toThrow();});
 it('rejects unsupported groups and too few active groups',()=>{expect(()=>validatePreviewWeights({...weights,locatie:29,financiering:1})).toThrow();expect(()=>validatePreviewWeights({locatie:50,vastgoed:50,strategie:0,budget:0,rendement:0,aanvullend:0,financiering:0,transactiesnelheid:0})).toThrow();});
 it('preserves hard conflicts independent of zero weight',()=>{const r=assessBitoStandard([{id:'x',family:'financiering',status:'afwijkend',importance:'hard'}],custom);expect(r.hardConflicts).toEqual(['x']);});
 it('compares full authorized candidate population and excludes sellers without persisting',async()=>{const {ports,source}=fixture();const r=await new MatchingReadService(ports).simulateWeights('token',{object_id:oid,weights:custom});expect(r).toMatchObject({persisted:false,read_only:true,total:2,weights:custom});expect(r.rows.map(x=>x.relation_id)).toEqual([a,b]);expect(r.rows.every(x=>x.before_rank>=1)).toBe(true);expect(source.input.previewWeights).toBeUndefined();expect(r.rows[1]).toMatchObject({before_score:97,after_score:86,before_coverage:90,after_coverage:90});});
 it('does not fabricate scores when evidence coverage is below threshold',async()=>{const {ports}=fixture(false);const r=await new MatchingReadService(ports).simulateWeights('token',{object_id:oid,weights:custom});expect(r.rows[1]).toMatchObject({before_score:null,after_score:null,before_coverage:55,after_coverage:55});});
 it('rejects a changed authorization snapshot',async()=>{const {ports}=fixture();ports.authorize=async()=>({userId:actor,scopeRevision:'r2'});await expect(new MatchingReadService(ports).simulateWeights('token',{object_id:oid,weights:custom})).rejects.toThrow();});
 it('rejects extra client-supplied identity and V1-only sources',async()=>{const {ports,source}=fixture();const svc=new MatchingReadService(ports);await expect(svc.simulateWeights('token',{object_id:oid,weights:custom,actor})).rejects.toThrow();delete source.input.supplementalReview;await expect(svc.simulateWeights('token',{object_id:oid,weights:custom})).rejects.toThrow();});
});
