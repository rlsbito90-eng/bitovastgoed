import { COMMERCIELE_PRIORITEIT_LABELS } from '@/lib/commercielePrioriteit';
import { Link } from 'react-router-dom';
import { ChevronRight, Handshake } from 'lucide-react';
import { formatCurrency, PIPELINE_FASES } from '@/data/mock-data';
import { useState } from 'react';
import type { LopendeTransactie, LopendeTransactiesOverzicht } from '@/lib/dashboard/lopendeTransacties';

interface Props {
  overzicht: LopendeTransactiesOverzicht;
  status?:'laden'|'klaar'|'onvolledig';
}

const korteDatum = (sleutel: string) => {
  const [y, m, d] = sleutel.split('-').map(Number);
  const datum = new Date(y, m - 1, d);
  const ditJaar = y === new Date().getFullYear();
  return datum.toLocaleDateString('nl-NL', ditJaar ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
};

const BOD_STATUS: Record<string, string> = {
  ontvangen: 'ontvangen',
  in_behandeling: 'in behandeling',
  tegenvoorstel_gedaan: 'tegenvoorstel gedaan',
  aangepast_bod_gevraagd: 'aangepast bod gevraagd',
  geaccepteerd: 'geaccepteerd',
  afgewezen: 'afgewezen',
  ingetrokken: 'ingetrokken',
  verlopen: 'verlopen',
};

function Regel({ t }: { t: LopendeTransactie }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const fases = PIPELINE_FASES.slice(PIPELINE_FASES.findIndex(f => f.key === 'indicatieve_bieding'), PIPELINE_FASES.findIndex(f => f.key === 'transport_closing') + 1);
  const faseIndex = fases.findIndex(f => f.key === t.fase);
  const actie = t.volgendeActie;
  const opvolging = t.objectOpvolging;
  const datumTekst = (datum: string | null, verlopen: boolean) =>
    datum ? <span className={verlopen ? 'text-destructive' : 'text-muted-foreground'}>{` · ${korteDatum(datum)}${verlopen ? ' (verlopen)' : ''}`}</span> : null;
  return (
    <div data-testid="lopende-transactie" className="px-4 sm:px-5 py-3">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/objecten/${t.objectId}`} className="min-w-0 group inline-flex items-start gap-1">
          <span className="text-sm font-medium text-foreground break-words group-hover:underline">{t.objectTitel}</span>
          <ChevronRight className="h-3.5 w-3.5 mt-0.5 text-muted-foreground/60 shrink-0" />
        </Link>
        <span data-testid="transactie-fase" className="shrink-0 rounded-md bg-accent/10 px-1.5 py-0.5 text-[11px] font-semibold text-accent">{t.faseLabel}</span>
      </div>
      {faseIndex >= 0 && <div className="flex gap-1 my-2" role="img" aria-label={`Huidige fase: ${t.faseLabel}; fasevolgorde`}>
        {fases.map((fase, i) => <span key={fase.key} title={fase.label} className={`h-1.5 flex-1 rounded-full ${i <= faseIndex ? 'bg-accent' : 'bg-muted-foreground/20'}`}/>)}
      </div>}
      <p className="text-xs text-muted-foreground mt-0.5">
        {[t.koper, t.gewensteLevering ? `levering ${korteDatum(t.gewensteLevering)}` : null]
          .filter(Boolean).join(' · ') || 'Koper niet gekoppeld'}
      </p>
      {t.commercielePrioriteit&&t.commercielePrioriteit!=='normaal'&&<p className="text-xs text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[t.commercielePrioriteit]}</p>}
      {t.stilDagen != null && (
        <p data-testid="transactie-stil" className="text-xs font-semibold text-warning mt-0.5">{`Stil sinds ${t.stilDagen} dagen`}</p>
      )}
      <p className="text-xs text-foreground mt-1">
        <span className="text-muted-foreground">Volgende actie koper: </span>
        {actie ? <><span className={detailsOpen ? 'break-words' : 'line-clamp-2 break-words'}>{actie.tekst}</span>{datumTekst(actie.datum, actie.verlopen)}</> : <span className="text-muted-foreground">niet vastgelegd</span>}
      </p>
      {!actie && opvolging && (
        <p data-testid="transactie-objectopvolging" className="text-xs text-foreground mt-0.5">
          <span className="text-muted-foreground">Objectopvolging: </span>
          <span className={detailsOpen ? 'break-words' : 'line-clamp-2 break-words'}>{opvolging.tekst}</span>{datumTekst(opvolging.datum, opvolging.verlopen)}
          {opvolging.relatieNaam && (
            <span className="text-muted-foreground">{` · ${opvolging.relatieNaam}${opvolging.rol ? ` (${opvolging.rol})` : ''}`}</span>
          )}
        </p>
      )}
      {t.laatsteBod && (
        <p data-testid="transactie-bod" className="text-sm font-medium text-foreground mt-2 tabular-nums break-words">
          {`Laatste bod ${t.laatsteBod.bedrag != null ? formatCurrency(t.laatsteBod.bedrag) : 'zonder bedrag'} · ${korteDatum(t.laatsteBod.datum)}${BOD_STATUS[t.laatsteBod.status] ? ` · ${BOD_STATUS[t.laatsteBod.status]}` : ''}`}
        </p>
      )}
      {(actie || opvolging) && <button type="button" aria-expanded={detailsOpen} aria-label={`${detailsOpen ? 'Minder details' : 'Volledige actie'} voor ${t.objectTitel}`} onClick={() => setDetailsOpen(v => !v)} className="text-xs text-muted-foreground hover:text-foreground min-h-8">{detailsOpen ? 'Minder details' : 'Volledige actie'}</button>}
    </div>
  );
}

/**
 * Lopende transacties: maximaal drie trajecten die het verst richting overeenkomst of levering zijn,
 * één per object. Toont voortgang; knelpunten staan in Aandacht nodig.
 */
export default function DashboardLopendeTransacties({ overzicht, status='klaar' }: Props) {
  const { items, totaal } = overzicht;
  return (
    <section data-testid="dashboard-lopende-transacties" className="section-card overflow-hidden">
      <header className="section-header">
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2"><Handshake className="h-4 w-4 text-accent" />Lopende transacties</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {status!=='klaar'?(status==='laden'?'Trajecten laden…':'Trajecten onvolledig'):totaal === 0
              ? 'Vanaf Bieding / prijsvoorstel'
              : totaal > items.length
                ? `${items.length} van ${totaal} · verst gevorderd eerst`
                : `${totaal} ${totaal === 1 ? 'traject' : 'trajecten'} · verst gevorderd eerst`}
          </p>
        </div>
        <Link to="/pipeline" className="section-link inline-flex items-center gap-1">Pipeline <ChevronRight className="h-3 w-3" /></Link>
      </header>
      {status!=='klaar'?<p className="px-4 py-4 text-sm text-muted-foreground" role="status">{status==='laden'?'Gegevens worden geladen.':'De volledige transactieselectie is niet bevestigd. Open Pipeline of vernieuw de pagina.'}</p>:items.length === 0 ? (
        <p className="px-4 sm:px-5 py-4 text-sm text-muted-foreground">Geen lopende transacties vanaf Bieding / prijsvoorstel.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-border/60">
          {items.map(t => <Regel key={t.objectId} t={t} />)}
        </div>
      )}
    </section>
  );
}
