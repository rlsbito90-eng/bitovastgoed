// Synthetic review transport only; no live origin, credentials or route registration.
import {operatorCommand,validateOperatorResult,type OperatorPort} from './legalDraftBundleOperatorProfile';
export function maakOperatorProfileReviewClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):OperatorPort{
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return makeClient(origin,token,send);
}
export function maakOperatorProfileProductionCandidateClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):OperatorPort{
 if(origin!=='https://bitovastgoed.vercel.app')throw Error('Onjuiste CRM-omgeving');
 return makeClient(origin,token,send);
}
function makeClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch):OperatorPort{
 return async(raw,signal)=>{
  const c=operatorCommand.parse(raw);
  if(signal.aborted)throw Error('operator_cancelled');
  const t=await token();
  if(!t||signal.aborted)throw Error('Geen interne sessie');
  const r=await send(origin+'/api/internal/connect/bedrijfsconcept',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(signal.aborted||!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Bedrijfsconcept niet bevestigd');
  const data=await r.json();
  if(signal.aborted)throw Error('operator_cancelled');
  return validateOperatorResult(c,data);
 };
}
