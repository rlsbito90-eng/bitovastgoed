import {roleDraftCommand,validateRoleDraftResult,type RoleDraftClient} from './brokerageRoleDraftContract';
/** Synthetic transport only; never accepts a real CRM origin. */
export function maakRoleDraftReviewClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):RoleDraftClient{
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return makeClient(origin,token,send);
}
export function maakRoleDraftProductionCandidateClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):RoleDraftClient{
 if(origin!=='https://bitovastgoed.vercel.app')throw Error('Onjuiste CRM-omgeving');
 return makeClient(origin,token,send);
}
function makeClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch):RoleDraftClient{
 return async(command,signal)=>{
  const c=roleDraftCommand.parse(command),t=await token();
  if(!t||signal?.aborted)throw Error('Geen interne sessie');
  const r=await send(origin+'/api/internal/connect/bemiddelingsrol',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Rolconcept niet bevestigd');
  return validateRoleDraftResult(c,await r.json());
 };
}
