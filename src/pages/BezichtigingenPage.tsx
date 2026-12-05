import {useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useDataStore} from '@/hooks/useDataStore';
import {useSearchParams} from 'react-router-dom';
import {getRelatieNaamCompact} from '@/lib/relatieNaam';
import {leesBezichtigingen,planBezichtiging,herplanBezichtiging,schrijfBezoek} from '@/lib/bezichtigingen/db';
import type {KandidaatOptie} from '@/lib/bezichtigingen/planning';
import BezichtigingPlanning from '@/components/bezichtigingen/BezichtigingPlanning';
import BezichtigingRondgang from '@/components/bezichtigingen/BezichtigingRondgang';
import BezichtigingenOverzicht from '@/components/bezichtigingen/BezichtigingenOverzicht';
/** Kept unregistered in routing until the draft DB contract passes isolated verification. */
export default function BezichtigingenPage(){
 const store=useDataStore();
 const [openId,setOpenId]=useState<string|null>(null);
 const [params]=useSearchParams();
 const qc=useQueryClient();
 const key=['bezichtigingen-v1'];
 const query=useQuery({queryKey:key,queryFn:leesBezichtigingen,retry:false,enabled:!store.loading});
 const kandidaten=useMemo<KandidaatOptie[]>(()=>{
   const objecten=new Map(store.objecten.map(o=>[o.id,o]));
   const relaties=new Map(store.relaties.map(r=>[r.id,r]));
   return store.pipelineKandidaten.flatMap(k=>{
     const o=objecten.get(k.objectId),r=relaties.get(k.relatieId);
     if(!o||!r)return [];
     return [{id:k.id,objectId:k.objectId,objectNaam:o.titel||o.adres||'Object zonder naam',relatieNaam:getRelatieNaamCompact(r,store.contactpersonen),fase:k.pipelineFase,feeAkkoord:k.feeAkkoord,vraagprijs:o.vraagprijs,vervolgactie:k.volgendeActieOmschrijving??k.volgendeActie,vervolgdatum:k.volgendeActieDatum}];
   });
 },[store.objecten,store.relaties,store.pipelineKandidaten,store.contactpersonen]);
 const refresh=async()=>{await qc.invalidateQueries({queryKey:key});};
 if(store.loading||query.isPending)return <p role="status">Bezichtigingen laden…</p>;
 if(query.isError)return <div role="alert" className="space-y-2"><p>Bezichtigingen konden niet worden geladen.</p><button className="underline" onClick={()=>query.refetch()}>Opnieuw proberen</button></div>;
 const openBezoek=query.data?.find(v=>v.id===openId);
 if(openBezoek)return <BezichtigingRondgang key={openBezoek.id} bezoek={openBezoek} kandidaat={kandidaten.find(k=>k.id===openBezoek.object_pipeline_id)} onClose={()=>setOpenId(null)} onSave={async(id,revisie,payload)=>{
   try {const saved=await schrijfBezoek(id,revisie,payload);await refresh();await store.refresh().catch(()=>undefined);return saved;}
   catch(e){await refresh();throw e;}
 }}/>;
 return <main className="space-y-4">
  <h1 className="text-xl font-semibold">Bezichtigingen</h1>
  <BezichtigingPlanning kandidaten={kandidaten} initialKandidaatId={params.get('kandidaat')??undefined} onPlan={async input=>{await planBezichtiging(input);await refresh();}}/>
  <BezichtigingenOverzicht kandidaten={kandidaten} bezoeken={query.data??[]} onOpen={setOpenId} onHerplan={async(id,tijd,revisie)=>{await herplanBezichtiging(id,tijd,revisie);await refresh();}}/>
 </main>;
}
