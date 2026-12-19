import { COMMERCIELE_PRIORITEIT_LABELS } from '@/lib/commercielePrioriteit';
import { Link } from 'react-router-dom';
import { ChevronRight, Handshake } from 'lucide-react';
import { formatCurrency } from '@/data/mock-data';
import type { LopendeTransactie, LopendeTransactiesOverzicht } from '@/lib/dashboard/lopendeTransacties';

interface Props {
  overzicht: LopendeTransactiesOverzicht;
  dealFor?: (t: LopendeTransactie) => { id: string } | undefined;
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

function Regel({ t, deal }: { t: LopendeTransactie; deal?: { id: string } }) {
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
        <span data-testid="transactie-fase" title="Geregistreerde kandidatenfase" className="max-w-[48%] shrink-0 break-words rounded-md bg-accent/10 px-1.5 py-0.5 text-[11px] font-semibold text-accent">{t.faseLabel}</span>
      </div>
      <p className="text-xs text-muted-foreground mt-0.5">
        {[t.koper, t.gewensteLevering ? `gewenste levering ${korteDatum(t.gewensteLevering)}` : null]
          .filter(Boolean).join(' · ') || 'Koper niet gekoppeld'}
      </p>
      {deal && <Link className="inline-flex items-center gap-1 text-xs text-accent hover:underline mt-1" to={`/deals/${deal.id}`}>Dealdossier <ChevronRight className="h-3 w-3" /></Link>}
      {t.commercielePrioriteit&&t.commercielePrioriteit!=='normaal'&&<p className="text-xs text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[t.commercielePrioriteit]}</p>}
      {t.stilDagen != null && (
        <p data-testid="transactie-stil" className="text-xs font-semibold text-warning mt-0.5">{`Stil sinds ${t.stilDagen} dagen`}</p>
      )}
      <p className="text-xs text-foreground mt-1">
        <span className="text-muted-foreground">Volgende actie koper: </span>
        {actie ? <span>{actie.tekst}{datumTekst(actie.datum, actie.verlopen)}</span> : <span className="text-muted-foreground">niet vastgelegd</span>}
      </p>
      {!actie && opvolging && (
        <p data-testid="transactie-objectopvolging" className="text-xs text-foreground mt-0.5">
          <span className="text-muted-foreground">Objectopvolging: </span>
          <span>{opvolging.tekst}{datumTekst(opvolging.datum, opvolging.verlopen)}</span>
          {opvolging.relatieNaam && (
            <span className="text-muted-foreground">{` · ${opvolging.relatieNaam}${opvolging.rol ? ` (${opvolging.rol})` : ''}`}</span>
          )}
        </p>
      )}
      {t.laatsteBod && (
        <p data-testid="transactie-bod" className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
          {`Laatste bod ${t.laatsteBod.bedrag != null ? formatCurrency(t.laatsteBod.bedrag) : 'zonder bedrag'} · ${korteDatum(t.laatsteBod.datum)}${BOD_STATUS[t.laatsteBod.status] ? ` · ${BOD_STATUS[t.laatsteBod.status]}` : ''}`}
        </p>
      )}
    </div>
  );
}

/**
 * Lopende transacties: maximaal drie trajecten die het verst richting overeenkomst of levering zijn,
 * één per object. Toont voortgang; knelpunten staan in Aandacht nodig.
 */
export default function DashboardLopendeTransacties({ overzicht, dealFor }: Props) {
  const { items, totaal } = overzicht;
  return (
    <section data-testid="dashboard-lopende-transacties" className="section-card overflow-hidden">
      <header className="section-header">
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2"><Handshake className="h-4 w-4 text-accent" />Lopende transacties</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {totaal === 0
              ? 'Vanaf Bieding / prijsvoorstel'
              : totaal > items.length
                ? `${items.length} van ${totaal} · verst gevorderd eerst`
                : `${totaal} ${totaal === 1 ? 'traject' : 'trajecten'} · verst gevorderd eerst`}
          </p>
          <p className="text-xs text-muted-foreground">Fase volgens kandidatenpipeline</p>
        </div>
        <Link to="/pipeline" className="section-link inline-flex items-center gap-1">Pipeline <ChevronRight className="h-3 w-3" /></Link>
      </header>
      {items.length === 0 ? (
        <p className="px-4 sm:px-5 py-4 text-sm text-muted-foreground">Geen lopende transacties vanaf Bieding / prijsvoorstel.</p>
      ) : (
        <div className="divide-y divide-border/60">
          {items.map(t => <Regel key={t.objectId} t={t} deal={dealFor?.(t)} />)}
        </div>
      )}
    </section>
  );
}
