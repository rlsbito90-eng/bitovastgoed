// Closed V2 browser command adapter. A server-issued intent is usable once,
// for the exact object, request and live bearer that produced it.
import {createMatchingDirectoryClient,simulationDefaults,type SimulationWeights,type DirectoryRoute,type DirectoryIntent,type DecisionRequest,type DecisionIntent,type CorrectionRequest,type CorrectionPreview,type WeightSimulation,DirectoryReview,DirectoryUncertain} from './matchingDirectoryClient';
type Dict=Record<string,unknown>;
type Kind='weights'|'link'|'decisions'|'correction';
export type V2WeightPolicy={revision:string;previous_revision:string|null;restored_from:string|null;weights:SimulationWeights};
type Policy=V2WeightPolicy;
type Settings={policy:Policy;can_write:boolean};
type WeightRequest={object_id:string;weights:SimulationWeights;reason:string;restored_from:string|null;expected_policy:string};
type CorrectionInput=CorrectionRequest&{expected_head:string|null};
type WithTicket={ticket:string;expires:number;write_enabled:boolean};
type WeightIntent=WeightSimulation&WithTicket&{expected_policy:string;global_effect:true};
type LinkIntent=DirectoryIntent&WithTicket;
type RejectionIntent=DecisionIntent&WithTicket;
type ScoreIntent=Omit<CorrectionPreview,'write_enabled'>&WithTicket&{expected_head:string|null};
export type V2CommandIntent=WeightIntent|LinkIntent|RejectionIntent|ScoreIntent;
type Intent=V2CommandIntent;
export type V2Confirmation={confirmed:boolean;globalEffect?:boolean;manualOverride?:boolean;sharedRelations?:string[]};
type Confirmation=V2Confirmation;
const invalid=()=>new DirectoryReview('Matchingvoorstel niet geldig. Vernieuw het dossier.');
const uncertain=()=>new DirectoryUncertain('Opslag niet bevestigd. Controleer het dossier; niet opnieuw uitvoeren.');
const obj=(x:unknown):x is Dict=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Dict,keys:string)=>Object.keys(x).sort().join(',')===keys.split(',').sort().join(',');
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const nullableId=(x:unknown)=>x===null||uuid(x);
const pct=(x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<=100;
const maybePct=(x:unknown)=>x===null||pct(x);
const str=(x:unknown,n=1000):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!x.includes('\0');
const qualify=(x:unknown)=>['passend','te_verifieren','afwijkend','onvoldoende'].includes(String(x));
const revision=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const keys=Object.keys(simulationDefaults) as (keyof SimulationWeights)[];
const weightsOK=(v:unknown):v is SimulationWeights=>obj(v)&&exact(v,keys.join(','))&&keys.every(k=>pct(v[k]))&&keys.reduce((s,k)=>s+Number(v[k]),0)===100&&v.financiering===0&&v.transactiesnelheid===0&&keys.filter(k=>Number(v[k])>0).length>=3;
const sameWeights=(a:SimulationWeights,b:SimulationWeights)=>keys.every(k=>a[k]===b[k]);
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const ids=(x:unknown,max=25):x is string[]=>Array.isArray(x)&&x.length<=max&&x.every(uuid)&&new Set(x).size===x.length;
const sameRoute=(x:Dict,r:DirectoryRoute)=>x.object_id===r.object_id&&x.relation_id===r.relation_id&&x.profile_id===r.profile_id;
const freeze=<T>(v:T):T=>{if(v&&typeof v==='object'){for(const k of Object.values(v))freeze(k);Object.freeze(v);}return v;};
const policyOK=(v:unknown):v is Policy=>obj(v)&&exact(v,'revision,previous_revision,restored_from,weights')&&uuid(v.revision)&&nullableId(v.previous_revision)&&nullableId(v.restored_from)&&v.previous_revision!==v.revision&&weightsOK(v.weights);
function settings(v:unknown):Settings{if(!obj(v)||!exact(v,'policy,can_write')||!policyOK(v.policy)||typeof v.can_write!=='boolean')throw invalid();return v as unknown as Settings;}
export function createV2CommandClient(config:{enabled:boolean;writeEnabled:boolean;objectId:string;getBearer:()=>Promise<string|null>;fetcher?:typeof fetch;now?:()=>number}){
 const now=config.now??Date.now;
 let pending=false,blocked=false;
 const issued=new WeakMap<object,{kind:Kind;query:Dict;bearer:string}>();
 const token=async()=>{if(!config.enabled||!uuid(config.objectId))throw invalid();const b=await config.getBearer();if(!b||b.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(b))throw invalid();return b;};
 const call=async(action:string,query:Dict,bearer:string):Promise<unknown>=>{
  if(query.object_id!==config.objectId)throw invalid();
  const response=await (config.fetcher??fetch)('/api/mobile-matching/directory',{method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify({action,query}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw invalid();
  const reader=response.body?.getReader();if(!reader)throw invalid();
  try{const chunks:Uint8Array[]=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1048576){await reader.cancel();throw invalid();}chunks.push(value);}const result=new Uint8Array(size);let offset=0;for(const c of chunks){result.set(c,offset);offset+=c.byteLength;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result));}finally{reader.releaseLock();}
 };
 const ticketOK=(v:Dict)=>uuid(v.ticket)&&/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.ticket)&&typeof v.expires==='number'&&Number.isSafeInteger(v.expires)&&v.expires>now()&&v.expires<=now()+120000&&typeof v.write_enabled==='boolean';
 const routeOK=(q:DirectoryRoute)=>q.object_id===config.objectId&&uuid(q.relation_id)&&nullableId(q.profile_id);
 const prepare=async<T extends Intent>(kind:Kind,query:Dict,verify:(v:Dict)=>boolean):Promise<T>=>{
  if(pending||blocked)throw blocked?uncertain():invalid();
  const q=freeze(structuredClone(query)),bearer=await token(),v=await call('prepare_'+kind,q,bearer);
  if(!obj(v)||!ticketOK(v)||!verify(v)||(!config.writeEnabled&&v.write_enabled))throw invalid();
  const intent=freeze(v) as unknown as T;
  issued.set(intent,{kind,query:q,bearer});return intent;
 };
 const readWith=(b:string)=>createMatchingDirectoryClient({enabled:config.enabled,objectId:config.objectId,getBearer:async()=>b,fetcher:(input,init)=>(config.fetcher??fetch)(input,{...init,credentials:'same-origin'})});
 return {
  async settings(){return settings(await call('settings',{object_id:config.objectId},await token()));},
  async weightVersion(id:string,expected:string):Promise<V2WeightPolicy>{
   if(!uuid(id)||!uuid(expected)||id===expected)throw invalid();
   const v=await call('weight_version',{object_id:config.objectId,revision:id,expected_policy:expected},await token());
   if(!obj(v)||!exact(v,'policy,expected_policy')||v.expected_policy!==expected||!policyOK(v.policy)||v.policy.revision!==id)throw invalid();
   return freeze(v.policy);
  },
  async prepareWeights(q:WeightRequest){
   if(q.object_id!==config.objectId||!weightsOK(q.weights)||!str(q.reason)||!nullableId(q.restored_from)||!uuid(q.expected_policy))throw invalid();
   const request={object_id:q.object_id,weights:{...q.weights},reason:q.reason.trim(),restored_from:q.restored_from,expected_policy:q.expected_policy};
   return prepare<WeightIntent>('weights',request,v=>exact(v,'object_id,weights,total,rows,persisted,read_only,expected_policy,global_effect,ticket,expires,write_enabled')&&v.object_id===q.object_id&&weightsOK(v.weights)&&sameWeights(v.weights,q.weights)&&v.expected_policy===q.expected_policy&&v.global_effect===true&&v.persisted===false&&v.read_only===true&&typeof v.total==='number'&&Number.isSafeInteger(v.total)&&v.total>=0&&v.total<=50000&&Array.isArray(v.rows)&&v.rows.length===Math.min(v.total,25)&&new Set(v.rows.map(r=>obj(r)?r.relation_id:null)).size===v.rows.length&&v.rows.every((r,i)=>obj(r)&&exact(r,'relation_id,company,before_rank,after_rank,before_score,after_score,before_coverage,after_coverage,profile_changed')&&uuid(r.relation_id)&&str(r.company,250)&&r.after_rank===i+1&&typeof r.before_rank==='number'&&Number.isSafeInteger(r.before_rank)&&r.before_rank>=1&&r.before_rank<=Number(v.total)&&[r.before_score,r.after_score,r.before_coverage,r.after_coverage].every(maybePct)&&typeof r.profile_changed==='boolean'));
  },
  async prepareLink(q:DirectoryRoute){
   if(!routeOK(q))throw invalid();
   return prepare<LinkIntent>('link',{object_id:q.object_id,relation_id:q.relation_id,profile_id:q.profile_id},v=>exact(v,'object_id,relation_id,profile_id,revision,qualification,manual_override_required,shared_relations,ticket,expires,write_enabled,read_only,controls')&&sameRoute(v,q)&&revision(v.revision)&&qualify(v.qualification)&&v.manual_override_required===(v.qualification==='afwijkend')&&v.read_only===true&&Array.isArray(v.controls)&&v.controls.length<=200&&v.controls.every(x=>str(x,16000))&&Array.isArray(v.shared_relations)&&v.shared_relations.length<=200&&new Set(v.shared_relations.map(x=>obj(x)?x.id:null)).size===v.shared_relations.length&&v.shared_relations.every(x=>obj(x)&&exact(x,'id,name')&&uuid(x.id)&&x.id!==q.relation_id&&str(x.name)));
  },
  async prepareDecisions(q:DecisionRequest){
   if(q.object_id!==config.objectId||!ids(q.relation_ids)||!q.relation_ids.length||q.status!=='afgewezen'||!['type','locatie','budget','rendement','strategie','huursituatie','staat','overig'].includes(String(q.reason)))throw invalid();
   const request={object_id:q.object_id,relation_ids:[...q.relation_ids],status:q.status,reason:q.reason};
   return prepare<RejectionIntent>('decisions',request,v=>exact(v,'object_id,relation_ids,status,reason,revision,companies,ticket,expires,write_enabled,read_only')&&v.object_id===q.object_id&&equal(v.relation_ids,request.relation_ids)&&v.status===q.status&&v.reason===q.reason&&revision(v.revision)&&v.read_only===true&&Array.isArray(v.companies)&&v.companies.length===request.relation_ids.length&&v.companies.every((c,i)=>obj(c)&&exact(c,'id,name')&&c.id===request.relation_ids[i]&&str(c.name)));
  },
  async prepareCorrection(q:CorrectionInput){
   if(!routeOK(q)||!pct(q.score)||!str(q.reason)||!nullableId(q.expected_head))throw invalid();
   const request={object_id:q.object_id,relation_id:q.relation_id,profile_id:q.profile_id,score:q.score,reason:q.reason.trim(),expected_head:q.expected_head};
   return prepare<ScoreIntent>('correction',request,v=>exact(v,'object_id,relation_id,profile_id,revision,original_score,proposed_score,coverage,qualification,reason,write_enabled,read_only,persisted,expected_head,ticket,expires')&&sameRoute(v,q)&&revision(v.revision)&&pct(v.original_score)&&v.original_score!==q.score&&v.proposed_score===q.score&&pct(v.coverage)&&qualify(v.qualification)&&v.reason===request.reason&&v.expected_head===q.expected_head&&v.read_only===true&&v.persisted===false);
  },
  async confirm(intent:Intent,confirmation:Confirmation){
   if(blocked)throw uncertain();
   const state=issued.get(intent);
   if(pending||!config.writeEnabled||!state||!intent.write_enabled||!confirmation.confirmed||intent.expires<=now())throw invalid();
   const q:Dict={...state.query,ticket:intent.ticket,confirmed:true};
   if(state.kind==='weights'&&confirmation.globalEffect!==true)throw invalid();
   if(state.kind==='link'){
    const link=intent as LinkIntent,shared=confirmation.sharedRelations;
    if(confirmation.manualOverride!==link.manual_override_required||!ids(shared,200)||!equal([...shared].sort(),link.shared_relations.map(x=>x.id).sort()))throw invalid();
    q.manual_override=confirmation.manualOverride;q.shared_relations=[...shared].sort();
   }
   pending=true;issued.delete(intent);let dispatched=false;
   try{
    const b=await token();if(b!==state.bearer||intent.expires<=now())throw invalid();
    dispatched=true;const result=await call('commit_'+state.kind,q,b);
    if(!obj(result)||result.outcome!=='confirmed')throw uncertain();
    const read=readWith(b);
    if(state.kind==='weights'){
     const p=result.policy;
     if(!exact(result,'outcome,policy')||!policyOK(p)||p.previous_revision!==q.expected_policy||p.restored_from!==q.restored_from||!weightsOK(q.weights)||!sameWeights(p.weights,q.weights))throw uncertain();
     const fresh=settings(await call('settings',{object_id:config.objectId},b));
     if(fresh.policy.revision!==p.revision||!sameWeights(fresh.policy.weights,p.weights))throw uncertain();
    }else if(state.kind==='correction'){
     const c=result.correction,expected=intent as ScoreIntent;
     if(!exact(result,'outcome,correction')||!obj(c)||!uuid(c.id)||c.object_id!==q.object_id||c.relation_id!==q.relation_id||c.profile_id!==q.profile_id||c.previous_id!==q.expected_head||c.original_score!==expected.original_score||c.proposed_score!==q.score||c.reason!==q.reason)throw uncertain();
     const assessment=await read.assess(expected.relation_id);
     if(!assessment.routes.some(r=>r.profile_id===q.profile_id&&r.score_correction?.id===c.id&&r.score_correction.proposed_score===q.score))throw uncertain();
    }else if(state.kind==='link'){
     const link=intent as LinkIntent;
     if(!sameRoute(result,link)||!uuid(result.id)||!str(result.updated_at,100))throw uncertain();
     if(!(await read.assess(link.relation_id)).already_linked)throw uncertain();
    }else{
     if(result.object_id!==q.object_id||!equal(result.relation_ids,q.relation_ids)||result.status!==q.status||result.reason!==q.reason)throw uncertain();
     // Exact per-row persisted readback is verified in the SQL transaction.
     // Refresh the directory once; never automatically redispatch.
     await read.read();
    }
    return result;
   }catch(e){if(dispatched){blocked=true;throw uncertain();}throw e;}finally{pending=false;}
  }
 };
}
