import {z} from 'zod';
import {legalReferences,legalDocumentReferences,pilotLegalAcceptance,type PilotLegalDocuments} from './pilotLegalContract';

export const sellerLegalCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('bevestigen'),legal:pilotLegalAcceptance}).strict()
]);
export type SellerLegalCommand=z.infer<typeof sellerLegalCommand>;
export const sellerLegalResponse=z.object({accepted:z.boolean(),refs:legalReferences}).strict();
export type SellerLegalResponse=z.infer<typeof sellerLegalResponse>;
export function matchesSellerLegalResponse(raw:unknown,cmd:SellerLegalCommand,documents:PilotLegalDocuments){
 const value=sellerLegalResponse.parse(raw),expected=legalDocumentReferences(documents);
 if(value.refs.terms.releaseId!==expected.terms.releaseId||value.refs.terms.hash!==expected.terms.hash||value.refs.privacy.releaseId!==expected.privacy.releaseId||value.refs.privacy.hash!==expected.privacy.hash||cmd.actie==='bevestigen'&&value.accepted!==true)throw Error('Documentversie gewijzigd of akkoord niet bevestigd');
 return value;
}
export function maakSellerLegalClient(token:()=>Promise<string|null>,documents:PilotLegalDocuments,send:typeof fetch=fetch){
 return async(raw:SellerLegalCommand,signal?:AbortSignal)=>{
  const cmd=sellerLegalCommand.parse(raw),t=await token();
  if(!t||signal?.aborted)throw Error('Geen actuele sessie');
  const response=await send('/api/verkoper/toegang-aanvragen',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Juridische registratie niet beschikbaar');
  return matchesSellerLegalResponse(await response.json(),cmd,documents);
 };
}
