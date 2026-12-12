// V89E shared transport candidate; NOT a deployed route.
// Mount only with the authenticated transactional MatchingEditPort.
import {MatchingEditService,type DirectRequest,type Route} from './matchingEditService';
import {isCriterion} from './matchingCriteriaCatalog';
const path='/api/mobile-matching/editor';
const reply=(body:unknown,status:number)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const stamp=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=250&&v.trim()===v&&!v.includes('\0');
function route(v:unknown):v is Route{
 return exact(v,['objectId','relationId','profileId'])&&uuid(v.objectId)&&uuid(v.relationId)&&(v.profileId===null||uuid(v.profileId));
}
function direct(v:unknown):v is DirectRequest{
 if(!exact(v,['expected','change'])||!exact(v.expected,['scope','policyRevision','settingsRevision','editRevision']))return false;
 const e=v.expected,s=e.scope,c=v.change;
 if(!exact(s,['objectId','relationId','profileId','sourceRevision'])||!route({objectId:s.objectId,relationId:s.relationId,profileId:s.profileId})||!stamp(s.sourceRevision)||![e.policyRevision,e.settingsRevision,e.editRevision].every(stamp))return false;
 if(exact(c,['kind','priority'])&&c.kind==='commercial')return ['hoog','normaal','laag','niet_benaderen'].includes(c.priority as string);
 if(exact(c,['kind','criterion','exceptionId'])&&c.kind==='withdraw_range')return typeof c.criterion==='string'&&isCriterion(c.criterion)&&stamp(c.exceptionId);
 if(!(exact(c,['kind','criterion','min','max'])&&c.kind==='range')&&!(exact(c,['kind','criterion','exceptionId','min','max'])&&c.kind==='revise_range'&&stamp(c.exceptionId)))return false;
 if(typeof c.criterion!=='string'||!isCriterion(c.criterion))return false;
 const num=(n:unknown):n is number|null=>n===null||typeof n==='number'&&Number.isFinite(n);
 return num(c.min)&&num(c.max)&&(c.min!==null||c.max!==null)&&(c.min===null||c.max===null||c.min<=c.max);
}
export function createMatchingEditorHandler(service:MatchingEditService,config:{enabled:boolean;writeEnabled:boolean;origin:string}){
 const origin=new URL(config.origin);
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('invalid editor origin');
 return async(request:Request):Promise<Response>=>{
  const u=new URL(request.url);
  if(!config.enabled||u.origin!==origin.origin||u.pathname!==path||u.search||u.hash)return reply({error:'not_available'},404);
  if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
  const browserOrigin=request.headers.get('origin');
  if(browserOrigin!==null&&browserOrigin!==origin.origin)return reply({error:'access_denied'},403);
  const bearer=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
  if(!bearer||bearer.length>8192)return reply({error:'access_denied'},401);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return reply({error:'invalid_request'},400);
  const reader=request.body?.getReader();
  if(!reader)return reply({error:'invalid_request'},400);
  let raw:unknown;
  try{
   const chunks:Uint8Array[]=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({error:'invalid_request'},413);}chunks.push(value);}
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
   raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch{return reply({error:'invalid_request'},400);}finally{reader.releaseLock();}
  if(exact(raw,['action','route','mode'])&&raw.action==='load'&&route(raw.route)&&(raw.mode==='manual'||raw.mode==='suggestion')){
   try{
    const result=await service.editor(bearer,raw.route,raw.mode);
    return reply(config.writeEnabled?result:{...result,canWrite:false,ranges:[]},200);
   }catch{return reply({error:'matching_unavailable'},503);}
  }
  if(exact(raw,['action','request'])&&raw.action==='save'&&direct(raw.request)){
   if(!config.writeEnabled)return reply({error:'write_disabled'},403);
   // No internal exception text, no claim of noncommit after uncertain failure.
   try{return reply(await service.commitDirect(bearer,raw.request),200);}
   catch{return reply({error:'verify_dossier_no_retry'},503);}
  }
  return reply({error:'invalid_request'},400);
 };
}
export const matchingEditorPath=path;
