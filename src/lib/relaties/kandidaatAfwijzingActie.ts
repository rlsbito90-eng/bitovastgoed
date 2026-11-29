import { supabase } from '@/integrations/supabase/client';
import { datumVandaagNL } from './aanbiedingRegistreren';
import { controleerReactie, formatteerAfwijsredenen, maakReactieMoment, type ReactieInvoer } from './aanbiedingsReacties';

export type AfwijzingActieResultaat='afwijzing_actueel'|'afwijzing_historisch'|'heractivatie';

async function voerActieUit(args:{
  p_request_id:string;p_object_id:string;p_relatie_id:string;
  p_action:'afwijzen'|'heractiveren';p_datum:string;
  p_details:Record<string,unknown>|null;p_description:string|null;p_reason:string|null;
}):Promise<AfwijzingActieResultaat>{
  // New database RPC; no fallback to partial client-side writes.
  const {data,error}=await supabase.rpc('crm_kandidaat_afwijzing_actie' as never,args as never);
  if(error)throw new Error(error.message);
  if(data!=='afwijzing_actueel'&&data!=='afwijzing_historisch'&&data!=='heractivatie')
    throw new Error('Onbekend resultaat. Vernieuw het dossier voordat je opnieuw registreert.');
  return data;
}

export async function registreerAfwijzingAtomair(invoer:ReactieInvoer,requestId:string){
  if(invoer.status!=='afgewezen')throw new Error('Dit is geen afwijzing.');
  const fout=controleerReactie(invoer,datumVandaagNL());
  if(fout)throw new Error(fout);
  const moment=maakReactieMoment(invoer);
  return voerActieUit({
    p_request_id:requestId,p_object_id:invoer.objectId,p_relatie_id:invoer.relatieId,
    p_action:'afwijzen',p_datum:invoer.datum,
    p_details:{...moment.aanbiedingReactie},p_description:moment.description??null,
    p_reason:formatteerAfwijsredenen(invoer),
  });
}
export async function heractiveerKandidaatAtomair(input:{objectId:string;relatieId:string;reden:string;requestId:string;datum:string}){
  if(!input.reden.trim())throw new Error('Geef een reden voor heractivatie.');
  return voerActieUit({
    p_request_id:input.requestId,p_object_id:input.objectId,p_relatie_id:input.relatieId,
    p_action:'heractiveren',p_datum:input.datum,p_details:null,
    p_description:input.reden.trim(),p_reason:null,
  });
}
