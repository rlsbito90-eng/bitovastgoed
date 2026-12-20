import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import type { PipelineProjection } from '@/lib/dashboard/dashboardV2Projection';
import type { DashboardStatus } from '@/lib/dashboard/liveStatus';
import DashboardSourceNotice from './DashboardSourceNotice';

export default function DashboardObjectPipeline({projection,status}:{projection:PipelineProjection|null;status:DashboardStatus}){
  if(status!=='klaar'||!projection)return <DashboardSourceNotice title="Commerciële pipeline" status={status==='laden'?'laden':'fout'}/>;
  return <section className="section-card overflow-hidden" data-testid="dashboard-v2-object-pipeline">
    <header className="section-header"><div><h2 className="section-title flex items-center gap-2"><Activity className="h-4 w-4 text-accent"/>Commerciële pipeline</h2><p className="text-xs text-muted-foreground mt-0.5">Eén fase per actief object</p></div><Link to="/pipeline" className="section-link">Pipeline</Link></header>
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 p-4">
      {projection.stages.map(stage=><div key={stage.id} className="rounded-lg border border-border p-3 min-w-0"><p className="text-xs text-muted-foreground break-words">{stage.label}</p><p className="text-xl font-semibold tabular-nums text-accent">{stage.count}</p></div>)}
      {projection.unassigned>0&&<div className="rounded-lg border border-border p-3 min-w-0"><p className="text-xs text-muted-foreground">Niet ingedeeld</p><p className="text-xl font-semibold tabular-nums">{projection.unassigned}</p></div>}
    </div>
  </section>;
}
