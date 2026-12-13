// Server-only V2 transport. Closed by default; no database credentials are
// loaded until explicit activation. Both clients use this exact contract.
import {createV2CommandService} from './matchingV2CommandService';
import {createMatchingSnapshotTicket} from './matchingSnapshotTicket';
import {createRuntimeDatabase,type RuntimePool} from './matchingRuntimeDatabase';
import {createRuntimeAuth} from './matchingRuntimeAuth';
import {MatchingDenied,MatchingStale} from './matchingReadService';
type Dependencies={transactionPool:RuntimePool;sessionPool:RuntimePool;publishableKey:string;directorySecret:Uint8Array;fetcher?:typeof fetch};
type Config={enabled:boolean;writeEnabled:boolean;origin:string};
const reply=(body:unknown,status:number)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function createV2CommandHandler(config:Config,command:(token:string,raw:unknown)=>Promise<unknown>){
 return async(request:Request)=>{
  if(!config.enabled)return reply({error:'not_available'},404);
  const url=new URL(request.url);
  if(url.origin!==config.origin||url.search||url.hash||url.pathname!=='/api/mobile-matching/directory')return reply({error:'not_available'},404);
  if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
  const from=request.headers.get('origin');
  if(from!==null&&from!==config.origin)return reply({error:'access_denied'},403);
  const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
  if(!token||token.length>8192)return reply({error:'access_denied'},401);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return reply({error:'invalid_request'},400);
  const reader=request.body?.getReader();if(!reader)return reply({error:'invalid_request'},400);
  let raw:unknown;
  try{
   const chunks:Uint8Array[]=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();return reply({error:'invalid_request'},413);}chunks.push(value);}
   const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}
   raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
  }catch{return reply({error:'invalid_request'},400);}finally{reader.releaseLock();}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return reply({error:'invalid_request'},400);
  const r=raw as Record<string,unknown>,action=r.action;
  if(Object.keys(r).sort().join(',')!=='action,query'||typeof action!=='string'||!r.query||typeof r.query!=='object'||Array.isArray(r.query))return reply({error:'invalid_request'},400);
  if(!['read','assess','simulate_weights','settings','weight_version','prepare_weights','commit_weights','prepare_link','commit_link','prepare_decisions','commit_decisions','preview_correction','prepare_correction','commit_correction'].includes(action))return reply({error:'access_denied'},403);
  if(action.startsWith('commit_')&&!config.writeEnabled)return reply({error:'access_denied'},403);
  try{
   const result=await command(token,raw);
   const payload=JSON.stringify(result);
   if(typeof payload!=='string'||new TextEncoder().encode(payload).byteLength>1048576)throw Error('response too large');
   return new Response(payload,{status:200,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch(e){if(e instanceof MatchingDenied)return reply({error:'access_denied'},403);if(e instanceof MatchingStale)return reply({error:'refresh_required'},409);return reply({error:'verify_dossier_no_retry'},503);}
 };
}
export function createV2RuntimeEndpoint(config:Config,dependencies:()=>Promise<Dependencies>){
 if(!config.enabled)return async(_request:Request)=>reply({error:'not_available'},404);
 if(!/^https:\/\/[a-z0-9.-]+$/.test(config.origin))throw Error('invalid configured origin');
 let pending:Promise<ReturnType<typeof createV2CommandService>>|undefined;
 // Validate the request boundary before constructing credential-bearing pools.
 return createV2CommandHandler(config,async(token,raw)=>{
  pending??=dependencies().then(d=>{
   if(d.transactionPool===d.sessionPool)throw Error('independent auth pool required');
   const auth=createRuntimeAuth({publishableKey:d.publishableKey,sessionPool:d.sessionPool,fetcher:d.fetcher});
   const db=createRuntimeDatabase(d.transactionPool,auth);
   const ticket=createMatchingSnapshotTicket(d.directorySecret,'bito-v2-runtime-directory-command-v1:'+config.origin);
   return createV2CommandService(db,ticket,true,config.writeEnabled);
  }).catch(e=>{pending=undefined;throw e;});
  const run=await pending;
  return run(token,raw);
 });
}
