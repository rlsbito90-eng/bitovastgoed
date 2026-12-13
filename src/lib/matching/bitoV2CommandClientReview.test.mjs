import {describe,it,expect} from 'vitest';
import {createV2CommandClient} from './matchingV2CommandClient';
import {simulationDefaults,DirectoryUncertain} from './matchingDirectoryClient';
const o='11111111-1111-4111-8111-111111111111',r='22222222-2222-4222-8222-222222222222',p='33333333-3333-4333-8333-333333333333',next='44444444-4444-4444-8444-444444444444',ticket='55555555-5555-8555-8555-555555555555';
const now=1797119000000,weights={...simulationDefaults,locatie:10,aanvullend:25},q={object_id:o,weights,reason:'Nieuwe weging',restored_from:null,expected_policy:p};
const reply={object_id:o,weights,total:0,rows:[],persisted:false,read_only:true,expected_policy:p,global_effect:true,ticket,expires:now+100000,write_enabled:true};
const saved={revision:next,previous_revision:p,restored_from:null,weights};
function fixture({writeEnabled=true,mode='ok'}={}){
 let bearer='a.b.c',time=now;const calls=[];
 const client=createV2CommandClient({enabled:true,writeEnabled,objectId:o,getBearer:async()=>bearer,now:()=>time,fetcher:async(_url,init)=>{
  const raw=JSON.parse(init.body);calls.push(raw);
  if(raw.action==='prepare_weights')return new Response(JSON.stringify(mode==='bad'?{...reply,expected_policy:next}:reply));
  if(raw.action==='commit_weights'){if(mode==='uncertain')throw Error('network');return new Response(JSON.stringify({outcome:'confirmed',policy:saved}));}
  if(raw.action==='settings')return new Response(JSON.stringify({policy:mode==='badReadback'?{...saved,revision:p}:saved,can_write:true}));
  throw Error('unexpected');
 }});
 return {client,calls,changeBearer(){bearer='d.e.f';},expire(){time=now+120000;}};
}
describe('V2 ticket-bound client confirmations',()=>{
 it('requires explicit global acknowledgment and reads back the new policy',async()=>{const f=fixture(),i=await f.client.prepareWeights(q);await expect(f.client.confirm(i,{confirmed:true})).rejects.toThrow();expect(f.calls.length).toBe(1);await f.client.confirm(i,{confirmed:true,globalEffect:true});expect(f.calls.map(x=>x.action)).toEqual(['prepare_weights','commit_weights','settings']);expect(f.calls[1].query).toEqual({...q,ticket,confirmed:true});await expect(f.client.confirm(i,{confirmed:true,globalEffect:true})).rejects.toThrow();});
 it('never sends a commit for a cloned or unissued intent',async()=>{const f=fixture(),i=await f.client.prepareWeights(q);await expect(f.client.confirm({...i},{confirmed:true,globalEffect:true})).rejects.toThrow();expect(f.calls.length).toBe(1);});
 it('rejects a mismatched preview and does not trust a write-enabled response while closed',async()=>{await expect(fixture({mode:'bad'}).client.prepareWeights(q)).rejects.toThrow();await expect(fixture({writeEnabled:false}).client.prepareWeights(q)).rejects.toThrow();});
 it('rejects expired or changed bearer before dispatch',async()=>{for(const change of ['expire','changeBearer']){const f=fixture(),i=await f.client.prepareWeights(q);f[change]();await expect(f.client.confirm(i,{confirmed:true,globalEffect:true})).rejects.toThrow();expect(f.calls.length).toBe(1);}});
 it('blocks further prepares and writes after ambiguous result or bad readback',async()=>{for(const mode of ['uncertain','badReadback']){const f=fixture({mode}),i=await f.client.prepareWeights(q);await expect(f.client.confirm(i,{confirmed:true,globalEffect:true})).rejects.toBeInstanceOf(DirectoryUncertain);await expect(f.client.prepareWeights(q)).rejects.toBeInstanceOf(DirectoryUncertain);expect(f.calls.filter(x=>x.action==='commit_weights').length).toBe(1);}});
 it('requires exact acknowledgment of shared identities and qualification',async()=>{const shared='66666666-6666-4666-8666-666666666666',calls=[];const c=createV2CommandClient({enabled:true,writeEnabled:true,objectId:o,getBearer:async()=>'a.b.c',now:()=>now,fetcher:async(_u,init)=>{calls.push(JSON.parse(init.body));return new Response(JSON.stringify({object_id:o,relation_id:r,profile_id:null,revision:'a'.repeat(64),qualification:'afwijkend',manual_override_required:true,shared_relations:[{id:shared,name:'Fixture'}],ticket,expires:now+100000,write_enabled:true,read_only:true,controls:[]}));}});const i=await c.prepareLink({object_id:o,relation_id:r,profile_id:null});await expect(c.confirm(i,{confirmed:true,manualOverride:true,sharedRelations:[]})).rejects.toThrow();await expect(c.confirm(i,{confirmed:true,manualOverride:false,sharedRelations:[shared]})).rejects.toThrow();expect(calls.length).toBe(1);});
});

describe('V2 authorized weight history',()=>{
 it('retrieves an exact historical revision as a read without mutation',async()=>{
  const calls=[],history={revision:r,previous_revision:null,restored_from:null,weights};
  const c=createV2CommandClient({enabled:true,writeEnabled:false,objectId:o,getBearer:async()=>'a.b.c',fetcher:async(_u,i)=>{calls.push(JSON.parse(i.body));return new Response(JSON.stringify({policy:history,expected_policy:p}));}});
  expect(await c.weightVersion(r,p)).toEqual(history);
  expect(calls).toEqual([{action:'weight_version',query:{object_id:o,revision:r,expected_policy:p}}]);
  await expect(c.weightVersion(p,p)).rejects.toThrow();expect(calls.length).toBe(1);
 });
 it('rejects altered historical ID, active head and invalid weights',async()=>{
  for(const payload of [{policy:{...saved,revision:next},expected_policy:p},{policy:{...saved,revision:r},expected_policy:next},{policy:{...saved,revision:r,weights:{...weights,locatie:11}},expected_policy:p}]){
   const c=createV2CommandClient({enabled:true,writeEnabled:false,objectId:o,getBearer:async()=>'a.b.c',fetcher:async()=>new Response(JSON.stringify(payload))});
   await expect(c.weightVersion(r,p)).rejects.toThrow();
  }
 });
});
