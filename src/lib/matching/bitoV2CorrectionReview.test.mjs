import {describe,it,expect} from 'vitest';
import {projectV2Correction,correctionKey} from './matchingV2CorrectionOverlay';
import {appendV2Correction,readV2CorrectionHeads} from './matchingV2CorrectionStore';
const a='11111111-1111-4111-8111-111111111111',o='22222222-2222-4222-8222-222222222222',r='33333333-3333-4333-8333-333333333333',p='44444444-4444-4444-8444-444444444444',v='55555555-5555-4555-8555-555555555555',i='66666666-6666-4666-8666-666666666666',j='77777777-7777-4777-8777-777777777777';
const scope={objectId:o,relationId:r,profileId:p,actorId:a,policyRevision:v,sourceRevision:'a'.repeat(64)};
const record={id:i,previous_id:null,object_id:o,relation_id:r,profile_id:p,actor_id:a,policy_revision:v,source_revision:scope.sourceRevision,original_score:90,proposed_score:75,coverage:95,qualification:'passend',reason:'Commerciële beoordeling',recorded_at:'2026-12-13T10:00:00.000Z'};
const score={score:90,coverage:95,legacyQualification:'passend'};
const allowed=new Set([correctionKey(r,p)]);
function fixture(initial=[]){let rows=[...initial],inserts=0;return {get inserts(){return inserts},db:{async query(sql,params){if(sql.startsWith('SELECT'))return {rows:rows.filter(x=>x.actor_id===params[0]&&x.object_id===params[1]&&!rows.some(y=>y.previous_id===x.id))};if(sql.startsWith('INSERT')){inserts++;const saved=Object.fromEntries(Object.keys(record).map((k,n)=>[k,params[n]]));rows.push(saved);return {rows:[saved]};}throw Error('unexpected query');}}};}
describe('V2 correction history and projection',()=>{
 it('preserves original and exposes corrected score',()=>{expect(projectV2Correction(record,scope,score)).toMatchObject({original_score:90,effective_score:75,requires_review:false});expect(score.score).toBe(90);});
 it('requires review after source or policy or evidence changes',()=>{for(const s of [{...scope,sourceRevision:'b'.repeat(64)},{...scope,policyRevision:j}])expect(projectV2Correction(record,s,score)).toMatchObject({effective_score:90,requires_review:true});expect(projectV2Correction(record,scope,{...score,coverage:80}).requires_review).toBe(true);});
 it('never fabricates score on insufficient evidence',()=>{expect(projectV2Correction(record,scope,{...score,score:null}).effective_score).toBeNull();});
 it('rejects other actor or route',()=>{expect(()=>projectV2Correction(record,{...scope,actorId:j},score)).toThrow();expect(()=>projectV2Correction(record,{...scope,profileId:null},score)).toThrow();});
 it('appends a new revision and confirms head',async()=>{const f=fixture();expect(await appendV2Correction(f.db,record,null,allowed)).toEqual(record);const next={...record,id:j,previous_id:i,proposed_score:82};expect(await appendV2Correction(f.db,next,i,allowed)).toEqual(next);expect((await readV2CorrectionHeads(f.db,a,o,allowed)).get(correctionKey(r,p))).toEqual(next);});
 it('rejects stale head and excluded route before insert',async()=>{const f=fixture([record]);await expect(appendV2Correction(f.db,{...record,id:j},null,allowed)).rejects.toThrow();await expect(appendV2Correction(f.db,{...record,id:j,previous_id:i},i,new Set())).rejects.toThrow();expect(f.inserts).toBe(0);});
 it('keeps actor scopes separate and omits unauthorized route',async()=>{const f=fixture([record]);expect((await readV2CorrectionHeads(f.db,j,o,allowed)).size).toBe(0);expect((await readV2CorrectionHeads(f.db,a,o,new Set())).size).toBe(0);});
});
