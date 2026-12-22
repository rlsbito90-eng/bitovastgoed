import { Link } from 'react-router-dom';
import { pipelineStageLink, UNASSIGNED_STAGE } from '@/lib/dashboard/pipelineDrilldown';
import { Activity, ChevronRight } from 'lucide-react';
import type { PipelineProjection } from '@/lib/dashboard/dashboardV2Projection';
import type { DashboardStatus } from '@/lib/dashboard/liveStatus';
import DashboardSourceNotice from './DashboardSourceNotice';

export default function DashboardObjectPipeline({projection,status}:{projection:PipelineProjection|null;status:DashboardStatus}){
  if(status!=='klaar'||!projection)return <DashboardSourceNotice title="Commerciële pipeline" status={status==='laden'?'laden':'fout'}/>;
  return <section className="section-card overflow-hidden" data-testid="dashboard-v2-object-pipeline">
    <header className="section-header"><div><h2 className="section-title flex items-center gap-2"><Activity className="h-4 w-4 text-accent"/>Commerciële pipeline</h2><p className="text-xs text-muted-foreground mt-0.5">Eén fase per actief object</p></div><Link to="/pipeline" className="section-link">Pipeline</Link></header>
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2 p-4">
      {projection.stages.map(stage=><Link key={stage.id} to={stage.id.startsWith('commercial:')?'/pipeline?phase='+stage.id.slice(11):pipelineStageLink(stage.id)} aria-label={`${stage.label}: ${stage.count} objecten bekijken`} className="rounded-lg border border-border p-3 min-w-0 hover:border-accent focus-visible:ring-2 focus-visible:ring-accent"><p className="text-xs text-muted-foreground break-words">{stage.label}</p><p className="text-xl font-semibold tabular-nums text-accent">{stage.count} <ChevronRight className="inline h-4 w-4" aria-hidden/></p></Link>)}
      {projection.unassigned>0&&<Link to={projection.stages[0]?.id.startsWith('commercial:')?'/pipeline?phase=review':pipelineStageLink(UNASSIGNED_STAGE)} className="rounded-lg border border-border p-3 min-w-0 hover:border-accent focus-visible:ring-2 focus-visible:ring-accent"><p className="text-xs text-muted-foreground">{projection.stages[0]?.id.startsWith('commercial:')?'Te beoordelen':'Niet ingedeeld'}</p><p className="text-xl font-semibold tabular-nums">{projection.unassigned} <ChevronRight className="inline h-4 w-4" aria-hidden/></p></Link>}
    </div>
  </section>;
}
