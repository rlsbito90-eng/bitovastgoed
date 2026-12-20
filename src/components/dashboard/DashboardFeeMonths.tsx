import { Link } from 'react-router-dom';
import type { FeeProjection } from '@/lib/dashboard/dashboardV2SourceProof';
import type { DashboardStatus } from '@/lib/dashboard/liveStatus';
import DashboardSourceNotice from './DashboardSourceNotice';
import { formatCurrencyCompact } from '@/data/mock-data';
const months=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
export default function DashboardFeeMonths({projection,status}:{projection:FeeProjection|null;status:DashboardStatus}){
  if(status!=='klaar'||!projection)return <DashboardSourceNotice title="Courtageontwikkeling" status={status==='laden'?'laden':'fout'}/>;
  const monthsData=projection.monthlyCents;
  const max=Math.max(1,...(monthsData??[]));
  return <section className="section-card overflow-hidden" data-testid="dashboard-v2-fee-months">
    <header className="section-header"><div><h2 className="section-title">Courtageontwikkeling {projection.year}</h2><p className="text-xs text-muted-foreground">Gerealiseerd in CRM · niet hetzelfde als ontvangen</p></div><Link to="/rapportage" className="section-link">Rapportage</Link></header>
    {monthsData===null?<p className="p-4 text-sm text-muted-foreground" role="status">{projection.realizedMissing} afgesloten dossier(s) zonder geregistreerde courtage. Maandtotalen niet bevestigd.</p>:<div className="p-4 space-y-2">{monthsData.slice(0,projection.throughMonth).map((amount,i)=><div key={i} className="grid grid-cols-[2.4rem_minmax(0,1fr)_auto] items-center gap-2 text-xs"><span className="text-muted-foreground">{months[i]}</span><div className="h-2 rounded-full bg-muted" aria-hidden="true"><div className="h-2 rounded-full bg-accent" style={{width:amount/max*100+'%'}}/></div><span className="tabular-nums text-right">{formatCurrencyCompact(amount/100)}</span></div>)}</div>}
  </section>;
}
