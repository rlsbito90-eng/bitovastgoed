import type {Bezoek,KandidaatOptie} from './planning';
import type {Bieding} from '@/lib/biedingen/types';
import {amsterdamInvoer} from './planning';
/** Descriptive proxy: unique object/buyer pairs with an actual buyer offer on a later calendar day. No causal attribution. */
export function meetConversie(bezoeken:readonly Bezoek[],kandidaten:readonly KandidaatOptie[],biedingen:readonly Bieding[]){
 const eerste=new Map<string,string>();
 for(const v of bezoeken){
  if(v.status!=='afgerond'||!v.afgerond_op)continue;
  const dag=amsterdamInvoer(v.afgerond_op).slice(0,10);
  if(!eerste.has(v.object_pipeline_id)||dag<eerste.get(v.object_pipeline_id)!)eerste.set(v.object_pipeline_id,dag);
 }
 const kandidaatMap=new Map(kandidaten.map(k=>[k.id,k]));
 let meetbaar=0,metBod=0;
 for(const [id,dag] of eerste){
  const k=kandidaatMap.get(id);
  if(!k?.relatieId)continue;
  meetbaar++;
  if(biedingen.some(b=>b.richting==='van_koper'&&b.status!=='concept'&&b.bedrag!=null&&b.bedrag>0&&b.bieddatum>dag&&b.objectId===k.objectId&&b.relatieId===k.relatieId))metBod++;
 }
 return {afgerondeKandidaten:eerste.size,meetbaar,metBod,percentage:meetbaar?metBod/meetbaar*100:null};
}
