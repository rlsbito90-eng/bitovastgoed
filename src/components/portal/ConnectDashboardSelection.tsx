import {useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '@/hooks/useAuth';
import {supabase} from '@/integrations/supabase/client';
import {maakSellerAdminReviewClient} from '@/lib/portal/sellerAdminReviewContract';
import {dashboardDrillPage,type DashboardDrillMetric,type DashboardDrillPage} from '@/lib/portal/connectDashboardSummary';
import {templateCatalog} from '@/lib/portal/agreementTemplateClient';
const labels:Record<DashboardDrillMetric,string>={objects:'Alle platformobjecten',objectsDraft:'Conceptpublicaties',objectsPublished:'Gepubliceerde objecten',objectsPaused:'Gepauzeerde publicaties',objectsArchived:'Gearchiveerde publicaties',interest:'Openstaande interesses',viewings:'Niet-afgesloten bezichtigingsverzoeken',bids:'Biedingen in behandeling',legal:'Documentconcepten zonder beoordeling'};
type Props={metric:DashboardDrillMetric;objects:readonly {id:string;label:string;detail?:string}[];loadingObjects:boolean;href:(key:string)=>string;clearHref:string};
export default function ConnectDashboardSelection({metric,objects,loadingObjects,href,clearHref}:Props){
 const auth=useAuth(),userId=auth.user?.id,allowed=!!userId&&auth.isAdmin&&auth.heeftToegang&&!auth.loading;
 const send=useMemo(()=>maakSellerAdminReviewClient(async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?.user.id===userId?data.session?.access_token??null:null}),[userId]);
 const [page,setPage]=useState<DashboardDrillPage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const active=useRef<AbortController|null>(null);
 async function load(cursor:string|null){active.current?.abort();const c=new AbortController();active.current=c;setPage(null);setBusy(true);setError(false);try{const p=dashboardDrillPage.parse(await send({actie:'dashboard_selectie',metric,cursor},c.signal));if(p.metric!==metric||p.items.some(r=>cursor!==null&&r.key<=cursor))throw Error('Invalid selection');if(!c.signal.aborted)setPage(p)}catch{if(!c.signal.aborted)setError(true)}finally{if(!c.signal.aborted)setBusy(false)}}
 useEffect(()=>{setPage(null);if(allowed)void load(null);return()=>active.current?.abort()},[send,allowed,metric]);
 if(!allowed)return null;
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Gefilterde dashboardselectie"><div className="flex flex-wrap justify-between gap-3"><h2 className="font-semibold">{labels[metric]}</h2><Link className="text-sm text-primary underline" to={clearHref}>Alle werkruimtedossiers</Link></div>
 <p className="text-xs text-muted-foreground">{metric==='legal'?'Open een documentconcept.':'De selectie toont platformdossiers, met het aantal bijbehorende items per dossier. Het dossier zelf bevat ook de overige beschikbare historie.'}</p>
 <button type="button" className="rounded-md border px-3 py-2 text-sm" disabled={busy} onClick={()=>void load(null)}>Selectie vernieuwen</button>
 {busy||loadingObjects&&metric!=='legal'?<p role="status">Selectie laden…</p>:error?<p role="alert">De actuele selectie is niet beschikbaar. Vernieuw de selectie.</p>:page&&<div className="divide-y">{!page.items.length&&<p className="text-sm text-muted-foreground py-3">Geen dossiers in deze selectie.</p>}{page.items.map(r=>{const entry=metric==='legal'?templateCatalog.find(x=>x.key===r.key):objects.find(x=>x.id===r.key);const label=entry&&('label' in entry?entry.label:entry.title);return label?<Link key={r.key} className="flex justify-between gap-3 py-3 text-sm hover:text-primary" to={href(r.key)}><span className="break-words">{label}</span><strong>{r.count}</strong></Link>:<div key={r.key} className="py-3 text-sm text-muted-foreground">Dossier niet beschikbaar in deze werkruimte · {r.count}</div>})}{page.nextCursor&&<button type="button" className="rounded-md border px-3 py-2 text-sm mt-3" onClick={()=>void load(page.nextCursor)}>Volgende selectiepagina</button>}</div>}
 </section>
}
