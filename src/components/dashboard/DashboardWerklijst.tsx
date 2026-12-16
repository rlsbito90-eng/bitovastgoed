import { useState } from 'react';
import type React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarCheck2, Plus, Redo2 } from 'lucide-react';
import type { Taak } from '@/data/mock-data';
import type { TodayWorkGroups } from '@/lib/tasks/workView';

/** Desktop (lg en breder): zoveel taken per groep, daarna "Bekijk alle (n) in Taken". */
export const WERKLIJST_MAX_PER_GROEP = 5;
/** Mobiel (smaller dan lg): standaard zoveel taken per groep, daarna "Toon meer". */
export const WERKLIJST_MAX_PER_GROEP_MOBIEL = 3;

/**
 * Zichtbaarheid van de taak op positie `index` (CSS, zodat mobiel en desktop dezelfde lijst delen):
 * - eerste 3: altijd;
 * - 4 en 5: desktop altijd, mobiel pas na "Toon meer";
 * - vanaf 6: desktop nooit (daar staat de link naar Taken), mobiel na "Toon meer".
 */
export function werklijstZichtbaarheid(index: number, uitgeklapt: boolean): string {
  if (index < WERKLIJST_MAX_PER_GROEP_MOBIEL) return '';
  if (index < WERKLIJST_MAX_PER_GROEP) return uitgeklapt ? '' : 'hidden lg:block';
  return uitgeklapt ? 'lg:hidden' : 'hidden';
}

interface Props {
  groups: TodayWorkGroups;
  renderTask: (task: Taak) => React.ReactNode;
  onNewTask: () => void;
  status?:'laden'|'klaar'|'onvolledig';
}

function Groep({ titel, icon, taken, danger, renderTask }: {
  titel: string;
  icon: React.ReactNode;
  taken: Taak[];
  danger?: boolean;
  renderTask: (task: Taak) => React.ReactNode;
}) {
  const [uitgeklapt, setUitgeklapt] = useState(false);
  if (taken.length === 0) return null;
  const restDesktop = taken.length - WERKLIJST_MAX_PER_GROEP;
  const restMobiel = taken.length - WERKLIJST_MAX_PER_GROEP_MOBIEL;
  return (
    <div data-testid={`werklijst-groep-${titel.toLowerCase()}`}>
      <div className={`flex items-center justify-between gap-2 px-4 sm:px-5 pt-3 pb-1.5 text-xs font-semibold ${danger ? 'text-destructive' : 'text-muted-foreground'}`}>
        <span className="inline-flex items-center gap-1.5">{icon}{titel}</span>
        <span className="tabular-nums">{taken.length}</span>
      </div>
      <div className="divide-y divide-border/60">
        {taken.map((taak, index) => (
          <div key={taak.id} data-testid="werklijst-taak" className={werklijstZichtbaarheid(index, uitgeklapt)}>{renderTask(taak)}</div>
        ))}
      </div>
      {restMobiel > 0 && (
        <button
          type="button"
          data-testid="werklijst-toon-meer"
          aria-expanded={uitgeklapt}
          onClick={() => setUitgeklapt(v => !v)}
          className="lg:hidden block w-full text-left px-4 sm:px-5 py-2.5 text-xs font-medium text-accent hover:underline"
        >
          {uitgeklapt ? 'Toon minder' : `Toon meer (${restMobiel})`}
        </button>
      )}
      {restDesktop > 0 && (
        <Link to="/taken" data-testid="werklijst-naar-taken" className="hidden lg:block px-4 sm:px-5 py-2.5 text-xs font-medium text-accent hover:underline">
          Bekijk alle ({taken.length}) in Taken
        </Link>
      )}
    </div>
  );
}

/**
 * Werklijst op het dashboard: achterstallig, doorgeschoven en vandaag, met dezelfde
 * indeling (groupTodayWork) en dezelfde taakrij (TaskRow) als de Taken-module.
 */
export default function DashboardWerklijst({ groups, renderTask, onNewTask, status='klaar' }: Props) {
  const { achterstallig, doorgeschoven, vandaag } = groups;
  const voorVandaag = doorgeschoven.length + vandaag.length;
  const leeg = achterstallig.length === 0 && voorVandaag === 0;

  return (
    <section data-testid="dashboard-werklijst" className="section-card overflow-hidden">
      <header className="section-header">
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2"><CalendarCheck2 className="h-4 w-4 text-accent" />Mijn werkzaamheden</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            <span>{status==='klaar'?`${voorVandaag} voor vandaag`:status==='laden'?'Werkzaamheden laden…':'Werkvoorraad onvolledig'}</span>
            {status==='klaar'&&achterstallig.length > 0 && <> · <span className="text-destructive">{`${achterstallig.length} achterstallig`}</span></>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={onNewTask}
            aria-label="Nieuwe taak aanmaken"
            title="Nieuwe taak"
            className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg border border-border/65 px-2 text-sm font-medium text-foreground hover:border-accent/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Plus className="h-4 w-4 text-accent" />
            <span className="hidden sm:inline">Taak</span>
          </button>
          <Link to="/taken" className="section-link inline-flex min-h-10 items-center gap-1">Alle taken <ArrowRight className="h-3 w-3" /></Link>
        </div>
      </header>

      {status!=='klaar'?<p className="px-4 py-4 text-sm text-muted-foreground" role="status">{status==='laden'?'Gegevens worden geladen.':'De volledige werkvoorraad is niet bevestigd. Open Taken of vernieuw de pagina.'}</p>:<><div className="grid grid-cols-3 gap-2 px-4 sm:px-5 pt-3 pb-2" aria-label="Verdeling werkzaamheden">
        {[
          { label: 'Achterstallig', aantal: achterstallig.length, danger: true },
          { label: 'Doorgeschoven', aantal: doorgeschoven.length, danger: false },
          { label: 'Vandaag', aantal: vandaag.length, danger: false },
        ].map(g => <div key={g.label} className="rounded-lg border border-border/50 bg-muted/25 px-2 py-2 text-center">
          <p className={`text-lg font-semibold tabular-nums ${g.danger && g.aantal > 0 ? 'text-destructive' : 'text-foreground'}`}>{g.aantal}</p>
          <p className="text-[11px] text-muted-foreground break-words">{g.label}</p>
        </div>)}
      </div>
      {leeg ? (
        <div className="px-4 sm:px-5 py-4 space-y-3">
          <p className="text-sm text-muted-foreground">Niets gepland voor vandaag.</p>
        </div>
      ) : (
        <div className="pb-1">
          <Groep titel="Achterstallig" icon={<AlertTriangle className="h-3.5 w-3.5" />} taken={achterstallig} danger renderTask={renderTask} />
          <Groep titel="Doorgeschoven" icon={<Redo2 className="h-3.5 w-3.5" />} taken={doorgeschoven} renderTask={renderTask} />
          <Groep titel="Vandaag" icon={<CalendarCheck2 className="h-3.5 w-3.5" />} taken={vandaag} renderTask={renderTask} />
        </div>
      )}</>}
    </section>
  );
}
