import {describe,it,expect} from 'vitest';
import {readV2WeightHead,saveV2WeightRevision} from './matchingV2WeightStore';
import {createV2CommandService} from './matchingV2CommandService';
import {weights} from './bitoStandardScoringReview.mjs';
const actor='11111111-1111-4111-8111-111111111111',a='22222222-2222-4222-8222-222222222222',b='33333333-3333-4333-8333-333333333333',c='44444444-4444-4444-8444-444444444444';
const custom={...weights,locatie:10,aanvullend:25};
function fixture({admin=true,stale=false,readback=true}={}){
 let head=a;const records=new Map([[a,{revision:a,previous_revision:null,restored_from:null,...weights}],[c,{revision:c,previous_revision:a,restored_from:null,...custom}]]),calls=[];
 const db={async query(sql,p=[]){calls.push(sql);
 if(sql.includes('ranking_admins'))return {rows:admin?[{actor_id:actor}]:[]};
 if(sql.startsWith('SELECT')&&sql.includes('v2_weight_head'))return {rows:head?[records.get(head)]:[]};
 if(sql.startsWith('SELECT')&&sql.includes('v2_weight_revisions'))return {rows:records.has(p[0])?[records.get(p[0])]:[]};
 if(sql.startsWith('INSERT')){const [revision,previous_revision,restored_from,_actor,_reason,...v]=p;records.set(revision,{revision,previous_revision,restored_from,...Object.fromEntries(Object.keys(weights).map((k,i)=>[k,v[i]]))});return {rows:[{revision}]};}
 if(sql.startsWith('UPDATE')){if(stale||head!==p[0])return {rows:[]};if(readback)head=p[1];return {rows:[{revision:p[1]}]};}
 throw Error('unexpected SQL');
 }};
 return {db,calls,records};
}
const input={expected:a,weights:custom,reason:'Nieuwe weging',restoredFrom:null};
describe('V2 versioned persistence candidate',()=>{
 it('reads and appends exactly one revision, then compares and reads back head',async()=>{const f=fixture();expect((await readV2WeightHead(f.db)).weights).toEqual(weights);expect(await saveV2WeightRevision(f.db,actor,b,input)).toEqual({revision:b,previous_revision:a,restored_from:null,weights:custom});expect(f.calls.filter(x=>x.startsWith('INSERT')).length).toBe(1);expect(f.calls.filter(x=>x.startsWith('UPDATE')).length).toBe(1);});
 it('requires an administrator before writing',async()=>{const f=fixture({admin:false});await expect(saveV2WeightRevision(f.db,actor,b,input)).rejects.toThrow();expect(f.calls.some(x=>x.startsWith('INSERT'))).toBe(false);});
 it('rejects invalid totals or stale expected revisions before insert',async()=>{const f=fixture();await expect(saveV2WeightRevision(f.db,actor,b,{...input,weights:{...custom,locatie:11}})).rejects.toThrow();await expect(saveV2WeightRevision(f.db,actor,b,{...input,expected:c})).rejects.toThrow();expect(f.calls.some(x=>x.startsWith('INSERT'))).toBe(false);});
 it('throws on stale compare-and-swap so caller must roll back',async()=>{const f=fixture({stale:true});await expect(saveV2WeightRevision(f.db,actor,b,input)).rejects.toThrow('policy head changed');});
 it('rejects an unconfirmed readback',async()=>{const f=fixture({readback:false});await expect(saveV2WeightRevision(f.db,actor,b,input)).rejects.toThrow('policy readback unconfirmed');});
 it('restores as a new immutable revision and validates exact historical weights',async()=>{const f=fixture();expect(await saveV2WeightRevision(f.db,actor,b,{...input,restoredFrom:c})).toMatchObject({revision:b,previous_revision:a,restored_from:c,weights:custom});const other=fixture();await expect(saveV2WeightRevision(other.db,actor,b,{...input,restoredFrom:a})).rejects.toThrow();});
 it('never accesses transaction port while disabled',async()=>{let called=false;const svc=createV2CommandService({transaction:async()=>{called=true;}},{});await expect(svc('token',{action:'settings',query:{object_id:a}})).rejects.toThrow('closed');expect(called).toBe(false);});
});
