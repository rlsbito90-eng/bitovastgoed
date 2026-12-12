// Server-only composition. This file must never be imported from React.
// No hosting provider API or secret is required for the disabled state.
import {createMatchingEditorHandler} from './matchingEditorHandler';
import {MatchingEditService} from './matchingEditService';
import {createMatchingCRMEditPort} from './matchingCRMEditPort';
import {createRuntimeDatabase,type RuntimePool} from './matchingRuntimeDatabase';
import {createRuntimeAuth} from './matchingRuntimeAuth';
import {createMatchingRuntimeDirectory} from './matchingRuntimeDirectory';
import {createMatchingSnapshotTicket} from './matchingSnapshotTicket';
import {MatchingDenied,MatchingStale} from './matchingReadService';
const origin='https://bitovastgoed.vercel.app';
const unavailable=()=>new Response(JSON.stringify({error:'not_available'}),{status:404,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export type RuntimeDependencies={transactionPool:RuntimePool;sessionPool:RuntimePool;publishableKey:string;fetcher?:typeof fetch;directorySecret?:Uint8Array};
export function createRuntimeEndpoint(config:{enabled:boolean;writeEnabled:boolean;directoryEnabled?:boolean;linkEnabled?:boolean;decisionEnabled?:boolean;weightedRankingEnabled?:boolean;rankingAdminEnabled?:boolean},dependencies:()=>Promise<RuntimeDependencies>){
 // Gate BEFORE loading pools, credentials or other server dependencies.
 if(!config.enabled)return async(_request:Request)=>unavailable();
 let handler:ReturnType<typeof createMatchingEditorHandler>|undefined;
 let pending:Promise<ReturnType<typeof createMatchingEditorHandler>>|undefined;
 return async(request:Request)=>{
  const url=new URL(request.url);
  if(url.origin!==origin||url.search||url.hash||!(url.pathname==='/api/mobile-matching/editor'||(config.directoryEnabled===true&&url.pathname==='/api/mobile-matching/directory')))return unavailable();
  try{
   if(!handler){
    pending??=dependencies().then(d=>{
     if(d.transactionPool===d.sessionPool)throw Error('independent auth pool required');
     const auth=createRuntimeAuth({publishableKey:d.publishableKey,sessionPool:d.sessionPool,fetcher:d.fetcher});
     const database=createRuntimeDatabase(d.transactionPool,auth);
     const service=new MatchingEditService(createMatchingCRMEditPort(database));
     const editor=createMatchingEditorHandler(service,{enabled:true,writeEnabled:config.writeEnabled,origin});
     const directory=config.directoryEnabled===true&&d.directorySecret?createMatchingRuntimeDirectory(database,createMatchingSnapshotTicket(d.directorySecret,'bito-crm-v91b-directory-v1'),config.linkEnabled===true,config.decisionEnabled===true,config.weightedRankingEnabled===true,config.rankingAdminEnabled===true):null;
     return async(request:Request)=>{
      if(new URL(request.url).pathname==='/api/mobile-matching/editor')return editor(request);
      if(!directory)return unavailable();
      const reply=(body:unknown,status:number)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
      if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
      const from=request.headers.get('origin');
      if(from!==null&&from!==origin)return reply({error:'access_denied'},403);
      const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
      if(!token||token.length>8192)return reply({error:'access_denied'},401);
      if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return reply({error:'invalid_request'},400);
      const reader=request.body?.getReader();if(!reader)return reply({error:'invalid_request'},400);
      let raw:unknown;
      try{
       const chunks:Uint8Array[]=[];let size=0;
       for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();return reply({error:'invalid_request'},413);}chunks.push(value);}
       const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
       raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      }catch{return reply({error:'invalid_request'},400);}finally{reader.releaseLock();}
      try{return reply(await directory(token,raw),200);}
      catch(e){
       if(e instanceof MatchingDenied)return reply({error:'access_denied'},403);
       if(e instanceof MatchingStale)return reply({error:'refresh_required'},409);
       return reply({error:'verify_dossier_no_retry'},503);
      }
     };
    });
    try{handler=await pending;}catch{pending=undefined;throw Error('runtime unavailable');}
   }
   return await handler(request);
  }catch{
   // Never expose connection strings, SQL, tokens or exception internals.
   return new Response(JSON.stringify({error:'matching_unavailable'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
 };
}
