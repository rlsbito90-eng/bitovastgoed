// Server-only composition. This file must never be imported from React.
// No hosting provider API or secret is required for the disabled state.
import {createHttpsMatchingDirectory} from './matchingHttpsReadDirectory';
import {createMatchingSnapshotTicket} from './matchingSnapshotTicket';
import {MatchingDenied,MatchingStale} from './matchingReadService';
// Preview origin comes exclusively from Vercel system metadata, never client input.
const origin='https://'+(process.env.VERCEL_URL??'');
const unavailable=()=>new Response(JSON.stringify({error:'not_available'}),{status:404,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export type RuntimeDependencies={publishableKey:string;fetcher?:typeof fetch;directorySecret:Uint8Array};
export function createHttpsReadEndpoint(config:{enabled:boolean;sourceVersion?:'v1'|'v2'},dependencies:()=>Promise<RuntimeDependencies>){
 // Gate BEFORE loading pools, credentials or other server dependencies.
 if(!config.enabled)return async(_request:Request)=>unavailable();
 let handler:((request:Request)=>Promise<Response>)|undefined;
 let pending:Promise<(request:Request)=>Promise<Response>>|undefined;
 return async(request:Request)=>{
  const url=new URL(request.url);
  if(url.origin!==origin||url.search||url.hash||url.pathname!=='/api/mobile-matching/directory')return unavailable();
  try{
   if(!handler){
    pending??=dependencies().then(d=>{
     const directory=createHttpsMatchingDirectory({publishableKey:d.publishableKey,fetcher:d.fetcher,sourceVersion:config.sourceVersion??'v1',ticket:createMatchingSnapshotTicket(d.directorySecret,'bito-crm-https-read-v1')});
     return async(request:Request)=>{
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
      if(!raw||typeof raw!=='object'||Array.isArray(raw)||!['read','assess',...(config.sourceVersion==='v2'?['simulate_weights','prepare_link','prepare_decisions','preview_correction']:[])].includes(String((raw as Record<string,unknown>).action)))return reply({error:'access_denied'},403);
      const command=raw as Record<string,unknown>;
      if(command.action==='read'){
       const q=command.query as Record<string,unknown>|null;
       if(!q||q.page!==1||q.snapshot_id!==null)return reply({error:'refresh_required'},409);
      }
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
