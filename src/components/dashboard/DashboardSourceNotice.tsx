import type { DashboardStatus } from '@/lib/dashboard/liveStatus';

export default function DashboardSourceNotice({ title, status }: { title: string; status: DashboardStatus }) {
  return <section className="section-card overflow-hidden">
    <header className="section-header"><h2 className="section-title">{title}</h2></header>
    <p role="status" className={`px-4 sm:px-5 py-4 text-sm ${status === 'fout' ? 'text-destructive' : 'text-muted-foreground'}`}>
      {status === 'fout' ? 'Gegevens niet volledig opgehaald. Gebruik Vernieuwen om opnieuw te proberen.' : 'Gegevens laden…'}
    </p>
  </section>;
}
