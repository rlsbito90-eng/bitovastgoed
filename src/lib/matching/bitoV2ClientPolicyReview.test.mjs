import {describe,it,expect} from 'vitest';
import {createMatchingDirectoryClient,simulationDefaults} from './matchingDirectoryClient';
const o='11111111-1111-4111-8111-111111111111',r='22222222-2222-4222-8222-222222222222',p='33333333-3333-4333-8333-333333333333',c='44444444-4444-4444-8444-444444444444';
const make=()=>({engine:'r2-object-read-v1',snapshot_id:p,object_id:o,page:1,total:1,complete:true,more:false,source_version:'v2',policy_revision:p,active_weights:{...simulationDefaults,locatie:10,aanvullend:25},rows:[{rank:1,relation_id:r,profile_id:null,company:'Fixture',profile:'Algemeen',priority:'kansrijk',qualification:'passend',shortlisted:false,evidence:[],review:[],differences:[],yield_status:'controle',yield_explanation:'Onbekend',weighted_review:{score:90,coverage:95,positive:85.5,knownWeight:95,supplementalPoints:12.5,provisional:true},supplemental_review:[],score_correction:{id:c,original_score:90,proposed_score:75,reason:'Fixture',recorded_at:'2026-12-13T10:00:00.000Z',requires_review:false,effective_score:75}}]});
const client=v=>createMatchingDirectoryClient({enabled:true,objectId:o,getBearer:async()=>'a.b.c',fetcher:async()=>new Response(JSON.stringify(v),{status:200})});
describe('V2 web policy and correction contract',()=>{
 it('decodes current policy and variable supplemental weights',async()=>{expect(await client(make()).read()).toEqual(make());});
 it('requires active policy for a correction',async()=>{const v=make();delete v.policy_revision;delete v.active_weights;await expect(client(v).read()).rejects.toThrow();});
 it('rejects invalid current weights and a false corrected score',async()=>{const a=make();a.active_weights.aanvullend=26;await expect(client(a).read()).rejects.toThrow();const b=make();b.rows[0].score_correction.effective_score=88;await expect(client(b).read()).rejects.toThrow();});
 it('accepts stale correction only with original current effective score',async()=>{const a=make();a.rows[0].score_correction.requires_review=true;a.rows[0].score_correction.effective_score=90;expect(await client(a).read()).toEqual(a);a.rows[0].score_correction.effective_score=75;await expect(client(a).read()).rejects.toThrow();});
});
