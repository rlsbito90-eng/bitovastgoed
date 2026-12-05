import type {Bezoek,KandidaatOptie} from './planning';
import type {Deal} from '@/data/mock-data';
import type {Bieding} from '@/lib/biedingen/types';
import {amsterdamInvoer} from './planning';
/** Descriptive proxy: unique object/buyer pairs with an actual buyer offer on a later calendar day. No causal attribution. */
export function meetConversie(bezoeken:readonly Bezoek[],kandidaten:readonly KandidaatOptie[],biedingen:readonly Bieding[],deals:readonly Deal[]=[]){
 const eerste=new Map<string,string>();
 for(const v of bezoeken){
  if(v.status!=='afgerond'||!v.afgerond_op)continue;
  const dag=amsterdamInvoer(v.afgerond_op).slice(0,10);
  if(!eerste.has(v.object_pipeline_id)||dag<eerste.get(v.object_pipeline_id)!)eerste.set(v.object_pipeline_id,dag);
 }
 const kandidaatMap=new Map(kandidaten.map(k=>[k.id,k]));
 let meetbaar=0,metBod=0,metAfgerondeDeal=0;
 const dealIds=new Set<string>();
 for(const [id,dag] of eerste){
  const k=kandidaatMap.get(id);
  if(!k?.relatieId)continue;
  meetbaar++;
  const completed=deals.filter(d=>d.objectId===k.objectId&&d.relatieId===k.relatieId&&d.fase==='afgerond'&&!d.softDeletedAt&&d.closedAt&&Number.isFinite(Date.parse(d.closedAt))&&amsterdamInvoer(d.closedAt).slice(0,10)>dag);
  if(completed.length){metAfgerondeDeal++;for(const d of completed)dealIds.add(d.id);}
  if(biedingen.some(b=>b.richting==='van_koper'&&b.status!=='concept'&&b.bedrag!=null&&b.bedrag>0&&b.bieddatum>dag&&b.objectId===k.objectId&&b.relatieId===k.relatieId))metBod++;
 }
 return {afgerondeKandidaten:eerste.size,meetbaar,metBod,metAfgerondeDeal,afgerondeDeals:dealIds.size,dealPercentage:meetbaar?metAfgerondeDeal/meetbaar*100:null,percentage:meetbaar?metBod/meetbaar*100:null};
}
