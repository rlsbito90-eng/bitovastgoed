import {useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useBiedingen} from '@/hooks/useBiedingen';
import {meetConversie} from '@/lib/bezichtigingen/conversie';
import {useAuth} from '@/hooks/useAuth';
import {CalendarPlus} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Link} from 'react-router-dom';
import {useDataStore} from '@/hooks/useDataStore';
import {useSearchParams} from 'react-router-dom';
import {getRelatieNaamCompact} from '@/lib/relatieNaam';
import {leesBezichtigingen,planBezichtiging,herplanBezichtiging,schrijfBezoek} from '@/lib/bezichtigingen/db';
import type {KandidaatOptie} from '@/lib/bezichtigingen/planning';
import BezichtigingPlanning from '@/components/bezichtigingen/BezichtigingPlanning';
import BezichtigingRondgang from '@/components/bezichtigingen/BezichtigingRondgang';
import BezichtigingenOverzicht from '@/components/bezichtigingen/BezichtigingenOverzicht';
/** Route is registered only when the release flag is enabled. */
export default function BezichtigingenPage(){
 const store=useDataStore();
 const [planningOverride,setPlanningOverride]=useState<boolean|null>(null);
 const biedingen=useBiedingen({all:true});
 const [params,setParams]=useSearchParams();
 const planningOpen=planningOverride??!!params.get('kandidaat');
 const {user}=useAuth();
 const openId=params.get('bezoek');
 const setOpenId=(id:string|null)=>setParams(old=>{const next=new URLSearchParams(old);if(id)next.set('bezoek',id);else next.delete('bezoek');return next;});
 const qc=useQueryClient();
 const key=['bezichtigingen-v1',user?.id];
 const query=useQuery({queryKey:key,queryFn:leesBezichtigingen,retry:false,enabled:!store.loading&&!!user});
 const kandidaten=useMemo<KandidaatOptie[]>(()=>{
   const objecten=new Map(store.objecten.map(o=>[o.id,o]));
   const relaties=new Map(store.relaties.map(r=>[r.id,r]));
   return store.pipelineKandidaten.flatMap(k=>{
     const o=objecten.get(k.objectId),r=relaties.get(k.relatieId);
     if(!o||!r)return [];
     return [{id:k.id,objectId:k.objectId,relatieId:k.relatieId,objectNaam:o.titel||o.adres||'Object zonder naam',relatieNaam:getRelatieNaamCompact(r,store.contactpersonen),fase:k.pipelineFase,feeAkkoord:k.feeAkkoord,vraagprijs:o.vraagprijs,vervolgactie:k.volgendeActieOmschrijving??k.volgendeActie,vervolgdatum:k.volgendeActieDatum}];
   });
 },[store.objecten,store.relaties,store.pipelineKandidaten,store.contactpersonen]);
 const scoped=kandidaten.filter(k=>(!params.get('object')||k.objectId===params.get('object'))&&(!params.get('relatie')||k.relatieId===params.get('relatie'))&&(!params.get('kandidaat')||k.id===params.get('kandidaat')));
 const scopedIds=new Set(scoped.map(k=>k.id));
 const isScoped=!!(params.get('object')||params.get('relatie')||params.get('kandidaat'));
 const zichtbaar=(query.data??[]).filter(v=>!isScoped||scopedIds.has(v.object_pipeline_id));
 const conversie=meetConversie(zichtbaar,kandidaten,biedingen.items,store.deals);
 const refresh=async()=>{await qc.invalidateQueries({queryKey:key});};
 if(store.loading||query.isPending)return <p role="status">Bezichtigingen laden…</p>;
 if(query.isError)return <div role="alert" className="space-y-2"><p>Bezichtigingen konden niet worden geladen.</p><button className="underline" onClick={()=>query.refetch()}>Opnieuw proberen</button></div>;
 const openBezoek=zichtbaar.find(v=>v.id===openId);
 if(openBezoek)return <BezichtigingRondgang key={openBezoek.id} bezoek={openBezoek} contactpersonen={store.contactpersonen.map(c=>({id:c.id,naam:c.naam}))} relaties={store.relaties.map(r=>({id:r.id,naam:getRelatieNaamCompact(r,store.contactpersonen)}))} kandidaat={kandidaten.find(k=>k.id===openBezoek.object_pipeline_id)} onClose={()=>setOpenId(null)} onSave={async(id,revisie,payload)=>{
   try {const saved=await schrijfBezoek(id,revisie,payload);await refresh();await store.refresh().catch(()=>undefined);return saved;}
   catch(e){await refresh();throw e;}
 }}/>;
 return <main className="mx-auto max-w-6xl min-w-0 space-y-5">
  <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-5"><div><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Commerciële opvolging</p><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Bezichtigingen</h1><p className="mt-1 text-sm text-muted-foreground">Beheer afspraken, bereid gesprekken voor en leg het vervolg vast.</p></div><Button className="min-h-11 shadow-sm" aria-expanded={planningOpen} onClick={()=>setPlanningOverride(!planningOpen)}><CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true"/>{planningOpen?'Planning sluiten':'Nieuwe bezichtiging'}</Button></header>
  {isScoped&&<Link className="text-sm underline" to="/bezichtigingen">Alle bezichtigingen bekijken</Link>}
  {openId&&!openBezoek&&<p role="alert" className="text-sm">Bezichtiging niet beschikbaar binnen deze selectie.</p>}
  <details className="rounded-xl border bg-card p-4"><summary className="cursor-pointer text-sm font-medium">Commerciële resultaten</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">
  {!biedingen.loading&&!biedingen.error&&biedingen.items.length<1000&&<section className="section-card p-3 text-sm space-y-1">
    <p className="font-medium">Kandidaattrajecten met bod na bezichtiging</p>
    <p>{conversie.metBod} van {conversie.meetbaar} meetbare trajecten {conversie.percentage!=null&&'· '+Math.round(conversie.percentage)+'%'}</p>
    <p className="text-xs text-muted-foreground">Unieke object-kopercombinaties, met geregistreerd kopersbod op een latere kalenderdag. Indicatie op basis van opgehaalde biedingen; geen bewijs van causaliteit. Biedingen op dezelfde dag tellen niet mee. {conversie.afgerondeKandidaten-conversie.meetbaar} niet meetbaar.</p>
  </section>}
  {store.deals.length<1000&&<section className="section-card p-3 text-sm space-y-1">
    <p className="font-medium">Kandidaattrajecten met later afgeronde deal</p>
    <p>{conversie.metAfgerondeDeal} van {conversie.meetbaar} meetbare trajecten {conversie.dealPercentage!=null&&'· '+Math.round(conversie.dealPercentage)+'%'}</p>
    <p className="text-xs text-muted-foreground">Afgeronde CRM-deals met daadwerkelijke sluitdatum op een latere kalenderdag. Geen zelfstandig bewijs van notarieel transport of causaliteit. Primaire object-koperkoppeling; portefeuille-nevenobjecten niet meegerekend.</p>
  </section>}
  {!biedingen.loading&&!biedingen.error&&biedingen.items.length>=1000&&<p className="text-sm text-muted-foreground">Conversie niet beschikbaar: biedingenbereik mogelijk onvolledig.</p>}
  </div></details>
  {planningOpen&&<BezichtigingPlanning key={params.toString()} kandidaten={scoped} initialKandidaatId={params.get('kandidaat')??undefined} onPlan={async input=>{await planBezichtiging(input);await refresh();}}/>}
  <BezichtigingenOverzicht kandidaten={kandidaten} bezoeken={zichtbaar} onOpen={setOpenId} onHerplan={async(id,tijd,revisie)=>{await herplanBezichtiging(id,tijd,revisie);await refresh();}}/>
 </main>;
}
