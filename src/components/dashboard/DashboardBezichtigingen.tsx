import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {useAuth} from '@/hooks/useAuth';
import {useDataStore} from '@/hooks/useDataStore';
import {leesBezichtigingen} from '@/lib/bezichtigingen/db';
import {filterBezoeken,toonBezoektijd} from '@/lib/bezichtigingen/planning';
import {bezichtigingenHref} from '@/lib/bezichtigingen/feature';
export default function DashboardBezichtigingen(){
 const {user}=useAuth();
 const store=useDataStore();
 const q=useQuery({queryKey:['bezichtigingen-v1',user?.id],queryFn:leesBezichtigingen,enabled:!!user&&!store.loading,retry:false});
 const now=new Date().toISOString();
 const komende=filterBezoeken(q.data??[],'aankomend',now);
 const aandacht=filterBezoeken(q.data??[],'aandacht',now);
 return <section className="section-card p-3 space-y-2">
  <div className="flex items-center justify-between gap-2"><h2 className="section-title">Bezichtigingen</h2><Link className="text-sm underline" to={bezichtigingenHref()}>Alle bekijken</Link></div>
  {q.isPending?<p className="text-sm text-muted-foreground">Laden…</p>:q.isError?<p role="alert" className="text-sm">Bezichtigingen niet beschikbaar.</p>:<>
   <p className="text-sm tabular-nums"><strong>{komende.length}</strong> aankomend · <strong className={aandacht.length>0?"text-warning":""}>{aandacht.length}</strong> aandacht nodig</p>
   {[...aandacht,...komende].slice(0,4).map(v=>{
    const k=store.pipelineKandidaten.find(k=>k.id===v.object_pipeline_id);
    const o=k&&store.getObjectById(k.objectId);
    return <Link key={v.id} to={bezichtigingenHref({bezoek:v.id})} className="block border rounded-md p-2 text-sm"><span className="font-medium">{o?.titel??'Object niet beschikbaar'}</span><span className="block text-muted-foreground">{toonBezoektijd(v.gepland_op)}</span></Link>;
   })}
  </>}
 </section>;
}
