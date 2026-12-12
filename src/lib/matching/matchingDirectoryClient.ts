// V91C candidate: browser transport to the SAME directory as native iOS.
// Disabled by default at caller. No local scoring, token persistence, fallback
// writes, automatic retry or service-role credentials.
type MatchingPageQuery={object_id:string;page:number;snapshot_id:string|null};
type Dict=Record<string,unknown>;
export type DirectoryRoute={object_id:string;relation_id:string;profile_id:string|null};
export type DirectoryIntent=DirectoryRoute&{revision:string;qualification:string;controls:string[];manual_override_required:boolean;shared_relations:{id:string;name:string}[];write_enabled:boolean;read_only:true};
export type DecisionStatus='interessant'|'afgewezen';
export type DecisionRequest={object_id:string;relation_ids:string[];status:DecisionStatus;reason:string|null};
export type DecisionIntent=DecisionRequest&{revision:string;write_enabled:boolean;read_only:true;companies:{id:string;name:string}[]};
export const rankingFamilies=['vastgoed','strategie','locatie','budget','rendement'] as const;
export type RankingWeights=Record<typeof rankingFamilies[number],number>;
export type RankingSettings={policy_revision:string;settings_revision:string;weights:RankingWeights;effective_weights:RankingWeights;minimum:number;write_enabled:boolean};
export type RankingPreview={object_id:string;policy_revision:string;weights:RankingWeights;preview:{relation_id:string;company:string;before_rank:number;after_rank:number}[];total:number;ticket:string;expires:number;persisted:false;global_effect:true;all_existing_exceptions_require_review:true};
export type CorrectionRequest=DirectoryRoute&{score:number;reason:string};
export type CorrectionPreview=DirectoryRoute&{revision:string;original_score:number;proposed_score:number;coverage:number|null;qualification:string;reason:string;write_enabled:false;read_only:true;persisted:false};
export type DirectoryReceipt=DirectoryRoute&{outcome:'confirmed';id:string;updated_at:string};
export type SimulationWeights=Record<'locatie'|'vastgoed'|'strategie'|'budget'|'rendement'|'aanvullend'|'financiering'|'transactiesnelheid',number>;
export const simulationDefaults:SimulationWeights={locatie:30,vastgoed:20,strategie:20,budget:15,rendement:10,aanvullend:5,financiering:0,transactiesnelheid:0};
export type WeightSimulation={object_id:string;weights:SimulationWeights;total:number;persisted:false;read_only:true;rows:{relation_id:string;company:string;before_rank:number;after_rank:number;before_score:number|null;after_score:number|null;before_coverage:number|null;after_coverage:number|null;profile_changed:boolean}[]};
export type SupplementalReview={id:string;status:'aansluiting'|'afwijking'|'onbekend'|'niet_ingevuld'};
export type WeightedReview={score:number|null;coverage:number|null;positive:number;knownWeight:number;supplementalPoints?:number|null;provisional:true};
export type ScoreCorrection={id:string;original_score:number;proposed_score:number;reason:string;recorded_at:string;requires_review:boolean;effective_score:number|null};
export type DirectoryRow={rank:number;relation_id:string;profile_id:string|null;company:string;profile:string;priority:string;qualification:string;shortlisted:boolean;evidence:string[];review:string[];differences:string[];yield_status:string;yield_explanation:string;weighted_review?:WeightedReview;supplemental_review?:SupplementalReview[];score_correction?:ScoreCorrection};
export type DirectoryPage={engine:'r2-object-read-v1';snapshot_id:string;object_id:string;page:number;total:number;complete:true;more:boolean;source_version?:'v2';policy_revision?:string;active_weights?:SimulationWeights;rows:DirectoryRow[]};
export type DirectoryAssessment={engine:'r2-manual-assessment-v1';object_id:string;relation_id:string;status:string;already_linked:boolean;decision:unknown;read_only:true;source_version?:'v2';policy_revision?:string;active_weights?:SimulationWeights;routes:{profile_id:string|null;profile:string;priority:string;qualification:string;evidence:string[];review:string[];differences:string[];yield_status:string;yield_explanation:string;quality:unknown;weighted_review?:WeightedReview;supplemental_review?:SupplementalReview[];score_correction?:ScoreCorrection}[]};
const obj=(x:unknown):x is Dict=>!!x&&typeof x==='object'&&!Array.isArray(x);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const str=(x:unknown,n=16000):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!x.includes('\0');
const texts=(x:unknown,n=200)=>Array.isArray(x)&&x.length<=n&&x.every(s=>str(s));
const exact=(x:Dict,keys:string)=>Object.keys(x).sort().join(',')===keys.split(',').sort().join(',');
const route=(x:Dict,r:DirectoryRoute)=>x.object_id===r.object_id&&x.relation_id===r.relation_id&&x.profile_id===r.profile_id;
const validRoute=(r:DirectoryRoute)=>uuid(r.object_id)&&uuid(r.relation_id)&&(r.profile_id===null||uuid(r.profile_id));
const qualify=(x:unknown)=>['passend','te_verifieren','afwijkend','onvoldoende'].includes(String(x));
const percent=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const weighted=(v:unknown)=>v===undefined||obj(v)&&v.provisional===true&&(v.score===null||percent(v.score))&&(v.coverage===null||percent(v.coverage))&&percent(v.positive)&&percent(v.knownWeight)&&Number(v.positive)<=Number(v.knownWeight)&&(v.supplementalPoints===undefined||v.supplementalPoints===null||percent(v.supplementalPoints)&&Number(v.supplementalPoints)<=Number(v.positive));
const supplemental=(v:unknown)=>Array.isArray(v)&&(v.length===0||v.length===6)&&new Set(v.map(x=>obj(x)?x.id:null)).size===v.length&&v.every(x=>obj(x)&&exact(x,'id,status')&&['bouwjaar','energielabel','verhuurstatus','leegstand','oppervlakte','walt'].includes(String(x.id))&&['aansluiting','afwijking','onbekend','niet_ingevuld'].includes(String(x.status)));
const activePolicyOK=(v:Dict)=>{if(v.policy_revision===undefined&&v.active_weights===undefined)return true;const w=v.active_weights,keys=Object.keys(simulationDefaults);return v.source_version==='v2'&&uuid(v.policy_revision)&&obj(w)&&exact(w,keys.join(','))&&keys.every(k=>Number.isInteger(w[k])&&percent(w[k]))&&keys.reduce((s,k)=>s+Number(w[k]),0)===100&&w.financiering===0&&w.transactiesnelheid===0&&keys.filter(k=>Number(w[k])>0).length>=3;};
const correctionOK=(r:Dict,hasPolicy:boolean)=>{const c=r.score_correction;if(c===undefined)return true;if(!hasPolicy||!obj(c)||!exact(c,'id,original_score,proposed_score,reason,recorded_at,requires_review,effective_score')||!uuid(c.id)||!Number.isInteger(c.original_score)||!percent(c.original_score)||!Number.isInteger(c.proposed_score)||!percent(c.proposed_score)||c.original_score===c.proposed_score||!str(c.reason,1000)||typeof c.recorded_at!=='string'||!Number.isFinite(Date.parse(c.recorded_at))||typeof c.requires_review!=='boolean'||!obj(r.weighted_review))return false;return c.requires_review?c.effective_score===r.weighted_review.score:c.original_score===r.weighted_review.score&&c.effective_score===c.proposed_score;};
const sourceOK=(v:Dict,rows:unknown[])=>activePolicyOK(v)&&rows.every(r=>obj(r)&&correctionOK(r,v.policy_revision!==undefined))&&(v.source_version===undefined?rows.every(r=>obj(r)&&r.supplemental_review===undefined):v.source_version==='v2'&&rows.every(r=>obj(r)&&supplemental(r.supplemental_review)&&(r.profile_id===null?(r.supplemental_review as unknown[]).length===0:(r.supplemental_review as unknown[]).length===6)));
const evidence=(x:Dict)=>weighted(x.weighted_review)&&texts(x.evidence,100)&&texts(x.review,100)&&texts(x.differences,100)&&str(x.yield_status,100)&&str(x.yield_explanation)&&str(x.priority,100)&&qualify(x.qualification)&&str(x.profile,250)&&(x.profile_id===null||uuid(x.profile_id));
export class DirectoryReview extends Error {}
export class DirectoryUncertain extends Error {}
const invalid=()=>new DirectoryReview('Matching niet geverifieerd. Vernieuw het dossier.');
const uncertain=()=>new DirectoryUncertain('Opslag niet bevestigd. Controleer het dossier; niet opnieuw uitvoeren.');
export function createMatchingDirectoryClient(config:{enabled:boolean;linkEnabled?:boolean;decisionEnabled?:boolean;rankingAdminEnabled?:boolean;objectId:string;getBearer:()=>Promise<string|null>;fetcher?:typeof fetch;readback?:(receipt:DirectoryReceipt,bearer:string)=>Promise<unknown>}){
 const objectId=config.objectId;
 let writePending=false,writeUncertain=false;
 const issued=new WeakSet<DirectoryIntent>();
 const issuedDecisions=new WeakSet<DecisionIntent>();
 const issuedRanking=new WeakSet<RankingPreview>();
 const validDecision=(q:DecisionRequest)=>q.object_id===objectId&&Array.isArray(q.relation_ids)&&q.relation_ids.length>=1&&q.relation_ids.length<=25&&q.relation_ids.every(uuid)&&new Set(q.relation_ids).size===q.relation_ids.length&&(q.status==='interessant'&&q.reason===null||q.status==='afgewezen'&&typeof q.reason==='string'&&['type','locatie','budget','rendement','strategie','huursituatie','staat','overig'].includes(q.reason));
 const sameDecision=(v:Dict,q:DecisionRequest)=>v.object_id===q.object_id&&v.status===q.status&&v.reason===q.reason&&Array.isArray(v.relation_ids)&&JSON.stringify(v.relation_ids)===JSON.stringify(q.relation_ids);
 const send=async(action:string,query:unknown,bearer?:string):Promise<unknown>=>{
  if(!config.enabled||!uuid(objectId))throw invalid();
  const token=bearer??await config.getBearer();
  if(!token||!(/^[A-Za-z0-9_.-]+$/).test(token)||token.length>8192)throw invalid();
  const response=await (config.fetcher??fetch)('/api/mobile-matching/directory',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify({action,query}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){if([400,401,403,404,409].includes(response.status))throw invalid();throw Error('Matching niet beschikbaar');}
  const reader=response.body?.getReader();if(!reader)throw invalid();
  try{const chunks:Uint8Array[]=[];let size=0;for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1048576){await reader.cancel();throw invalid();}chunks.push(value);}const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}finally{reader.releaseLock();}
 };
 const validWeights=(v:unknown):v is RankingWeights=>obj(v)&&exact(v,rankingFamilies.join(','))&&rankingFamilies.every(f=>typeof v[f]==='number'&&Number.isFinite(v[f])&&(v[f] as number)>=0&&(v[f] as number)<=100);
 const sameWeights=(a:RankingWeights,b:RankingWeights)=>rankingFamilies.every(f=>a[f]===b[f]);
 const decodeSettings=(v:unknown):RankingSettings=>{
  if(!obj(v)||!exact(v,'policy_revision,settings_revision,weights,effective_weights,minimum,write_enabled')||!str(v.policy_revision,250)||!str(v.settings_revision,250)||!validWeights(v.weights)||!validWeights(v.effective_weights)||typeof v.minimum!=='number'||!Number.isSafeInteger(v.minimum)||v.minimum<2||v.minimum>13||typeof v.write_enabled!=='boolean')throw invalid();
  const weights=v.weights,effective=v.effective_weights;
  if(!rankingFamilies.every(f=>effective[f]===0||effective[f]===weights[f]))throw invalid();
  return v as unknown as RankingSettings;
 };
 const checkRoute=(r:DirectoryRoute)=>{if(!validRoute(r)||r.object_id!==objectId)throw invalid();};
 return {
  async read(page=1,snapshot_id:string|null=null):Promise<DirectoryPage>{
   if(!Number.isSafeInteger(page)||page<1||page>2000||(snapshot_id!==null&&!uuid(snapshot_id))||(page!==1&&snapshot_id===null))throw invalid();
   const q:MatchingPageQuery={object_id:objectId,page,snapshot_id};
   const v=await send('read',q);
   if(!obj(v)||v.engine!=='r2-object-read-v1'||v.object_id!==objectId||v.page!==page||!uuid(v.snapshot_id)||(snapshot_id!==null&&v.snapshot_id!==snapshot_id)||v.complete!==true||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<0||v.total>50000||!Array.isArray(v.rows)||!sourceOK(v,v.rows))throw invalid();
   const offset=(page-1)*25;
   if((page>1&&offset>=v.total)||v.rows.length!==Math.min(25,Math.max(0,v.total-offset))||v.more!==(offset+v.rows.length<v.total)||v.rows.some((r,i)=>!obj(r)||r.rank!==offset+i+1||!uuid(r.relation_id)||!str(r.company,250)||typeof r.shortlisted!=='boolean'||!evidence(r))||new Set(v.rows.map(r=>r.relation_id)).size!==v.rows.length)throw invalid();
   return v as unknown as DirectoryPage;
  },
  async simulateWeights(weights:SimulationWeights):Promise<WeightSimulation>{
   const keys=Object.keys(simulationDefaults) as (keyof SimulationWeights)[];
   if(!config.enabled||keys.some(k=>!Number.isInteger(weights[k])||weights[k]<0||weights[k]>100)||keys.reduce((s,k)=>s+weights[k],0)!==100||weights.financiering!==0||weights.transactiesnelheid!==0||keys.filter(k=>weights[k]>0).length<3)throw invalid();
   const v=await send('simulate_weights',{object_id:objectId,weights});
   if(!obj(v)||!exact(v,'object_id,weights,total,rows,persisted,read_only')||v.object_id!==objectId||v.persisted!==false||v.read_only!==true||!obj(v.weights)||!exact(v.weights,keys.join(','))||keys.some(k=>(v.weights as Dict)[k]!==weights[k])||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<0||v.total>50000||!Array.isArray(v.rows)||v.rows.length!==Math.min(25,v.total)||new Set(v.rows.map(r=>obj(r)?r.relation_id:null)).size!==v.rows.length||v.rows.some((r,i)=>!obj(r)||!exact(r,'relation_id,company,before_rank,after_rank,before_score,after_score,before_coverage,after_coverage,profile_changed')||!uuid(r.relation_id)||!str(r.company,250)||r.after_rank!==i+1||typeof r.before_rank!=='number'||!Number.isSafeInteger(r.before_rank)||r.before_rank<1||r.before_rank>(v.total as number)||typeof r.profile_changed!=='boolean'||[r.before_score,r.after_score,r.before_coverage,r.after_coverage].some(x=>x!==null&&!percent(x))))throw invalid();
   return v as unknown as WeightSimulation;
  },
  async assess(relation_id:string):Promise<DirectoryAssessment>{
   if(!uuid(relation_id))throw invalid();
   const v=await send('assess',{object_id:objectId,relation_id});
   if(!obj(v)||v.engine!=='r2-manual-assessment-v1'||v.object_id!==objectId||v.relation_id!==relation_id||v.read_only!==true||!str(v.status,100)||typeof v.already_linked!=='boolean'||!Array.isArray(v.routes)||!sourceOK(v,v.routes)||v.routes.length>200||v.routes.some(r=>!obj(r)||!evidence(r)))throw invalid();
   return v as unknown as DirectoryAssessment;
  },
  async previewCorrection(q:CorrectionRequest):Promise<CorrectionPreview>{
   checkRoute(q);
   if(!Number.isInteger(q.score)||!percent(q.score)||!str(q.reason,1000))throw invalid();
   const v=await send('preview_correction',{object_id:q.object_id,relation_id:q.relation_id,profile_id:q.profile_id,score:q.score,reason:q.reason.trim()});
   if(!obj(v)||!exact(v,'object_id,relation_id,profile_id,revision,original_score,proposed_score,coverage,qualification,reason,write_enabled,read_only,persisted')||!route(v,q)||typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision)||!percent(v.original_score)||v.proposed_score!==q.score||v.original_score===v.proposed_score||!(v.coverage===null||percent(v.coverage))||!qualify(v.qualification)||v.reason!==q.reason.trim()||v.write_enabled!==false||v.read_only!==true||v.persisted!==false)throw invalid();
   return v as unknown as CorrectionPreview;
  },
  async prepare(r:DirectoryRoute):Promise<DirectoryIntent>{
   checkRoute(r);
   const v=await send('prepare_link',{object_id:r.object_id,relation_id:r.relation_id,profile_id:r.profile_id});
   if(!obj(v)||!exact(v,'object_id,relation_id,profile_id,revision,qualification,controls,manual_override_required,shared_relations,write_enabled,read_only')||!route(v,r)||v.read_only!==true||typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision)||!qualify(v.qualification)||v.manual_override_required!==(v.qualification==='afwijkend')||!texts(v.controls)||typeof v.write_enabled!=='boolean'||!Array.isArray(v.shared_relations)||v.shared_relations.length>200||v.shared_relations.some(x=>!obj(x)||!uuid(x.id)||x.id===r.relation_id||!str(x.name,1000))||new Set(v.shared_relations.map(x=>x.id)).size!==v.shared_relations.length)throw invalid();
   const intent=v as unknown as DirectoryIntent;
   for(const s of intent.shared_relations)Object.freeze(s);Object.freeze(intent.shared_relations);Object.freeze(intent.controls);Object.freeze(intent);issued.add(intent);return intent;
  },
  async rankingSettings():Promise<RankingSettings>{
   if(!config.rankingAdminEnabled)throw invalid();
   return decodeSettings(await send('ranking_settings',{object_id:objectId}));
  },
  async previewRanking(weights:RankingWeights,expectedPolicy:string):Promise<RankingPreview>{
   if(!config.rankingAdminEnabled||!validWeights(weights)||!str(expectedPolicy,250))throw invalid();
   const v=await send('ranking_preview',{object_id:objectId,weights});
   if(!obj(v)||!exact(v,'object_id,policy_revision,weights,preview,total,ticket,expires,persisted,global_effect,all_existing_exceptions_require_review')||v.object_id!==objectId||v.policy_revision!==expectedPolicy||!validWeights(v.weights)||!sameWeights(v.weights,weights)||!uuid(v.ticket)||typeof v.expires!=='number'||!Number.isSafeInteger(v.expires)||v.expires<=Date.now()||v.expires>Date.now()+180000||v.persisted!==false||v.global_effect!==true||v.all_existing_exceptions_require_review!==true||typeof v.total!=='number'||!Number.isSafeInteger(v.total)||v.total<0||v.total>50000||!Array.isArray(v.preview)||v.preview.length!==Math.min(v.total,25)||v.preview.some((row,i)=>!obj(row)||!uuid(row.relation_id)||!str(row.company,1000)||row.after_rank!==i+1||typeof row.before_rank!=='number'||!Number.isSafeInteger(row.before_rank)||row.before_rank<1||row.before_rank>(v.total as number))||new Set(v.preview.map(x=>x.relation_id)).size!==v.preview.length)throw invalid();
   const preview=v as unknown as RankingPreview;
   for(const row of preview.preview)Object.freeze(row);Object.freeze(preview.preview);Object.freeze(preview.weights);Object.freeze(preview);issuedRanking.add(preview);return preview;
  },
  async activateRanking(preview:RankingPreview,confirmed:boolean):Promise<RankingSettings>{
   if(writeUncertain)throw uncertain();
   if(writePending||!config.rankingAdminEnabled||!confirmed||!issuedRanking.has(preview)||preview.object_id!==objectId||preview.expires<=Date.now())throw invalid();
   issuedRanking.delete(preview);writePending=true;let dispatched=false;
   try{
    const token=await config.getBearer();if(!token||!(/^[A-Za-z0-9_.-]+$/).test(token)||token.length>8192)throw invalid();
    dispatched=true;
    const v=await send('ranking_activate',{object_id:objectId,weights:preview.weights,ticket:preview.ticket,acknowledge_global_effect:true},token);
    if(!obj(v)||!exact(v,'outcome,previous_policy_revision,settings,all_existing_exceptions_require_review')||v.outcome!=='confirmed'||v.previous_policy_revision!==preview.policy_revision||v.all_existing_exceptions_require_review!==true)throw uncertain();
    const settings=decodeSettings(v.settings);
    if(settings.policy_revision===preview.policy_revision||!sameWeights(settings.weights,preview.weights))throw uncertain();
    const fresh=decodeSettings(await send('ranking_settings',{object_id:objectId},token));
    if(fresh.policy_revision!==settings.policy_revision||fresh.settings_revision!==settings.settings_revision||fresh.minimum!==settings.minimum||!sameWeights(fresh.weights,settings.weights)||!sameWeights(fresh.effective_weights,settings.effective_weights))throw uncertain();
    return fresh;
   }catch(e){if(dispatched){writeUncertain=true;throw uncertain();}throw e;}finally{writePending=false;}
  },
  async prepareDecisions(q:DecisionRequest):Promise<DecisionIntent>{
   if(!validDecision(q))throw invalid();
   const request={object_id:q.object_id,relation_ids:[...q.relation_ids],status:q.status,reason:q.reason};
   const v=await send('prepare_decisions',request);
   if(!obj(v)||!exact(v,'object_id,relation_ids,status,reason,revision,write_enabled,read_only,companies')||!sameDecision(v,request)||typeof v.revision!=='string'||!/^[a-f0-9]{64}$/.test(v.revision)||typeof v.write_enabled!=='boolean'||v.read_only!==true||!Array.isArray(v.companies)||v.companies.length!==request.relation_ids.length||v.companies.some((c,i)=>!obj(c)||c.id!==request.relation_ids[i]||!str(c.name,1000)))throw invalid();
   const intent=v as unknown as DecisionIntent;
   for(const c of intent.companies)Object.freeze(c);
   Object.freeze(intent.companies);Object.freeze(intent.relation_ids);Object.freeze(intent);issuedDecisions.add(intent);return intent;
  },
  async decide(intent:DecisionIntent,confirmed:boolean):Promise<void>{
   if(writeUncertain)throw uncertain();
   if(writePending||!config.decisionEnabled||!confirmed||!validDecision(intent)||!issuedDecisions.has(intent)||!intent.write_enabled)throw invalid();
   issuedDecisions.delete(intent);writePending=true;let dispatched=false;
   try{
    const token=await config.getBearer();if(!token||!(/^[A-Za-z0-9_.-]+$/).test(token)||token.length>8192)throw invalid();
    dispatched=true;
    const v=await send('decide',{object_id:intent.object_id,relation_ids:intent.relation_ids,status:intent.status,reason:intent.reason,revision:intent.revision},token);
    if(!obj(v)||!exact(v,'outcome,object_id,relation_ids,status,reason')||v.outcome!=='confirmed'||!sameDecision(v,intent))throw uncertain();
   }catch(e){if(dispatched){writeUncertain=true;throw uncertain();}throw e;}finally{writePending=false;}
  },
  async link(intent:DirectoryIntent,override:boolean,confirmedShared:readonly string[]):Promise<DirectoryReceipt>{
   checkRoute(intent);
   if(writeUncertain)throw uncertain();
   if(writePending||!config.linkEnabled||!config.readback||!issued.has(intent)||!intent.write_enabled||override!==intent.manual_override_required||new Set(confirmedShared).size!==confirmedShared.length||JSON.stringify([...confirmedShared].sort())!==JSON.stringify(intent.shared_relations.map(s=>s.id).sort()))throw invalid();
   issued.delete(intent);writePending=true;
   let dispatched=false;
   try{
    const token=await config.getBearer();if(!token||!(/^[A-Za-z0-9_.-]+$/).test(token)||token.length>8192)throw invalid();
    dispatched=true;
    const v=await send('link',{object_id:intent.object_id,relation_id:intent.relation_id,profile_id:intent.profile_id,revision:intent.revision,manual_override:override,shared_relations:[...confirmedShared].sort()},token);
    if(obj(v)&&exact(v,'outcome')&&['stale','duplicate','historical_review','shared_review','invalid','unsupported'].includes(String(v.outcome)))throw invalid();
    if(!obj(v)||!exact(v,'outcome,id,object_id,relation_id,profile_id,updated_at')||v.outcome!=='confirmed'||!uuid(v.id)||!route(v,intent)||!str(v.updated_at,64)||!Number.isFinite(Date.parse(v.updated_at)))throw uncertain();
    const receipt=v as unknown as DirectoryReceipt;
    const rows=await config.readback(receipt,token);
    if(!Array.isArray(rows)||rows.length!==1||!obj(rows[0]))throw uncertain();
    const k=rows[0];if(k.id!==receipt.id||k.object_id!==receipt.object_id||k.relatie_id!==receipt.relation_id||k.zoekprofiel_id!==receipt.profile_id||k.updated_at!==receipt.updated_at||k.pipeline_fase!=='match_gevonden'||k.interesse_niveau!=='lauw'||k.matchscore!==null||['teaser_verstuurd','nda_verstuurd','nda_getekend','informatie_gedeeld','fee_akkoord'].some(key=>k[key]!==false))throw uncertain();
    return receipt;
   }catch(e){if(dispatched){writeUncertain=true;throw uncertain();}throw e;}finally{writePending=false;}
  }
 };
}
