// Candidate-only housekeeping. Never enumerate or delete from a CRM bucket.
// The only deletable objects are generated snapshots in one dedicated bucket.
// The durable claim MUST irreversibly fence the exact snapshot ID from future
// registry insertion and protect every historical reference, even if inactive.
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const keyPattern=new RegExp('^snapshots/('+uuid+')/('+uuid+')/([a-f0-9]{64})$');
export const MIN_ORPHAN_AGE_MS=24*60*60*1000;
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===fields.slice().sort().join(',');
export function planSnapshotGc({bucket,inventory,nowMs=Date.now(),minAgeMs=MIN_ORPHAN_AGE_MS}){
 if(typeof bucket!=='string'||!/^bito-connect-[a-z0-9-]{1,48}$/.test(bucket)||!Array.isArray(inventory)||inventory.length>1000||!Number.isSafeInteger(nowMs)||!Number.isSafeInteger(minAgeMs)||minAgeMs<MIN_ORPHAN_AGE_MS)throw Error('Invalid GC inventory boundary');
 const seen=new Set(), candidates=[];
 for(const item of inventory){
  if(!exact(item,['key','createdAt','protected'])||typeof item.key!=='string'||typeof item.createdAt!=='string'||typeof item.protected!=='boolean')throw Error('Invalid GC inventory record');
  const match=keyPattern.exec(item.key),created=Date.parse(item.createdAt);
  if(!match||!Number.isFinite(created)||created>nowMs||seen.has(item.key))throw Error('Untrusted GC inventory record');
  seen.add(item.key);
  if(!item.protected&&nowMs-created>=minAgeMs)candidates.push(Object.freeze({bucket,key:item.key,objectId:match[1],snapshotId:match[2],sha256:match[3],createdAt:item.createdAt}));
 }
 return Object.freeze(candidates);
}
/** Deliberately CI-only destructive rehearsal. No production entry point.
 * claim must commit a permanent deletion fence before returning true.
 * complete must record success; a failure leaves the fence in place.
 * Never retry a failed deletion by un-fencing the snapshot.
 */
export function createCiSnapshotGc({storage,bucket,claim,complete}){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_HEAD_REF!=='feat/investeerdersportal-fundering'||typeof bucket!=='string'||!/^bito-connect-ci-[a-z0-9-]{1,44}$/.test(bucket)||typeof storage?.from!=='function'||typeof claim!=='function'||typeof complete!=='function')throw Error('CI snapshot GC only');
 const store=storage.from(bucket);
 if(typeof store?.remove!=='function')throw Error('Missing private deletion port');
 return async({inventory,execute=false,nowMs=Date.now()})=>{
  const candidates=planSnapshotGc({bucket,inventory,nowMs});
  if(execute!==true)return {mode:'dry-run',candidates,deleted:[],skipped:[]};
  const deleted=[],skipped=[];
  for(const candidate of candidates){
   if(await claim(candidate)!==true){skipped.push(candidate.key);continue;}
   const response=await store.remove([candidate.key]);
   if(response?.error||!Array.isArray(response?.data)||response.data.length!==1||response.data[0]?.name!==candidate.key)throw Error('Snapshot deletion not confirmed; fence retained');
   await complete(candidate);
   deleted.push(candidate.key);
  }
  return {mode:'execute',candidates,deleted,skipped};
 };
}
