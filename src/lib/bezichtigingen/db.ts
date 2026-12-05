import { supabase } from '@/integrations/supabase/client';
import type { Bezoek, PlanInput } from './planning';
/** The schema is not migrated yet; keep the temporary type bridge local to this module. */
const bezoeken = () => supabase.from('bezichtigingen' as any);
export async function leesBezichtigingen():Promise<Bezoek[]> {
  const pageSize=250;
  const rows:Bezoek[]=[];
  for(let offset=0;;offset+=pageSize){
    const {data,error}=await bezoeken().select('*').order('gepland_op',{ascending:true}).order('id',{ascending:true}).range(offset,offset+pageSize-1);
    if(error) throw new Error(error.message);
    const page=(data??[]) as unknown as Bezoek[];
    rows.push(...page);
    if(page.length<pageSize)return rows;
  }
}
export async function planBezichtiging(input:PlanInput):Promise<void>{
  const {error}=await bezoeken().insert(input as any);
  if(!error)return;
  // Same client-generated ID permits safe retry after lost acknowledgement.
  if(error.code==='23505'){
    const existing=await bezoeken().select('id,object_pipeline_id,gepland_op,vastgoedtype,doel,checklist_snapshot').eq('id',input.id).maybeSingle();
    if(existing.error)throw new Error(existing.error.message);
    const row=existing.data as unknown as PlanInput|null;
    if(row&&row.object_pipeline_id===input.object_pipeline_id&&Date.parse(row.gepland_op)===Date.parse(input.gepland_op)&&row.vastgoedtype===input.vastgoedtype&&row.doel===input.doel)return;
    throw new Error('Deze planning is mogelijk al opgeslagen met andere gegevens. Controleer het overzicht voordat je opnieuw plant.');
  }
  throw new Error(error.message);
}
export async function herplanBezichtiging(id:string,geplandOp:string,revisie:number):Promise<void>{
  const {data,error}=await bezoeken().update({gepland_op:geplandOp} as any).eq('id',id).eq('status','gepland').eq('revisie',revisie).select('id').maybeSingle();
  if(error)throw new Error(error.message);
  if(!data)throw new Error('De bezichtiging is intussen gewijzigd. Vernieuw het overzicht.');
}

/** One update, including completion; trigger creates the canonical timeline entry atomically. */
export async function schrijfBezoek(id:string,revisie:number,payload:import('./rondgang').BezoekWijziging):Promise<Bezoek>{
  const {data,error}=await bezoeken().update(payload as any).eq('id',id).eq('revisie',revisie).in('status',['gepland','in_uitvoering']).select('*').maybeSingle();
  if(error)throw new Error(error.message);
  if(!data)throw new Error('De registratie is intussen gewijzigd of afgerond. Sluit de bezichtiging en open de actuele versie opnieuw.');
  return data as unknown as Bezoek;
}
