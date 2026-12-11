import {brokerageCommand,validateBrokerageResult,type BrokerageClient} from './brokerageRegisterContract';
/** Review only; no route or live configuration is enabled by this adapter.
 * Browser supplies no actor identity field. Host resolves actor from bearer. */
export function maakBrokerageReviewClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):BrokerageClient{
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return makeClient(origin,token,send,false);
}
// Future opt-in provider must be reviewed separately. No production provider mounted.
export function maakBrokerageProductionCandidateClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch=fetch):BrokerageClient{
 if(origin!=='https://bitovastgoed.vercel.app')throw Error('Onjuiste CRM-omgeving');
 return makeClient(origin,token,send,true);
}
function makeClient(origin:string,token:()=>Promise<string|null>,send:typeof fetch,production:boolean):BrokerageClient{
 return async(command,signal)=>{
  const c=brokerageCommand.parse(command);
  if(production&&c.actie==='registreren'&&(!['concept','voorgesteld'].includes(c.payload.status)||c.payload.evidence_reference!==null))throw Error('Definitieve akkoordregistratie nog niet vrijgegeven');
  const t=await token();
  if(!t||signal?.aborted)throw Error('Geen interne sessie');
  const r=await send(origin+'/api/internal/connect/commerciele-afspraken',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Commerciële registratie niet bevestigd');
  return validateBrokerageResult(c,await r.json());
 };
}
