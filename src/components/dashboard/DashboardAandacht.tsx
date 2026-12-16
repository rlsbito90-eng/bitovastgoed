import { COMMERCIELE_PRIORITEIT_LABELS } from '@/lib/commercielePrioriteit';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarPlus, ChevronDown, ChevronRight, PauseCircle, MoreHorizontal } from 'lucide-react';
import type { AandachtBod, AandachtItem, AandachtOverzicht, AandachtSignaal } from '@/lib/dashboard/aandacht';
import type { BeheerstItem } from '@/lib/dashboard/aandachtReview';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { formatCurrency } from '@/data/mock-data';

export const AANDACHT_MAX_ZICHTBAAR = 5;

interface Props {
  overzicht: AandachtOverzicht;
  /** Opent het plannen van een opvolging (plandatum) voor dit object, vooraf ingevuld met de vervolgstap. */
  onPlanOpvolging?: (item: AandachtItem) => void;
  onContact?: (item:AandachtItem)=>void;
  onReview?: (item:AandachtItem,mode:'wachten'|'uitgesteld')=>void;
  onReopen?: (item:AandachtItem)=>void;
  beheerst?:BeheerstItem[];
  reviewError?:boolean;
  /** Laadstatus van de biedingen; zonder biedingen is het overzicht nog niet betrouwbaar. */
  status?: 'laden' | 'fout' | 'klaar';
}

const SIGNAAL_KLEUR: Record<AandachtSignaal, string> = {
  bieding_geldigheid_verstreken: 'text-warning',
  open_bieding: 'text-accent',
  opvolging_kandidaat_achterstallig: 'text-warning',
  geen_activiteit: 'text-warning',
  geen_kandidaat: 'text-muted-foreground',
  on_hold: 'text-muted-foreground',
};

/** Vervolgstap zonder de toevoeging "(gepland …)", "(achterstallig …)" of "(deadline verstreken …)", met hoofdletter. */
export function taakTitelVoor(item: AandachtItem): string {
  const kaal = item.volgendeActie.replace(/ \((gepland|achterstallig|deadline verstreken)[^)]*\)$/, '');
  return kaal.charAt(0).toUpperCase() + kaal.slice(1);
}

const korteDatum = (sleutel: string) => {
  const [y, m, d] = sleutel.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
};

/** Bekende gegevens van het bod op één regel; onbekende velden worden weggelaten. */
export function bodRegel(bod: AandachtBod): string | null {
  const delen: string[] = [];
  if (bod.bedrag != null) delen.push(formatCurrency(bod.bedrag));
  if (bod.partij) delen.push(bod.partij);
  if (bod.bieddatum) delen.push(`bod ${korteDatum(bod.bieddatum)}`);
  if (bod.geldigTot) delen.push(`geldig tot ${korteDatum(bod.geldigTot)}`);
  return delen.length > 0 ? delen.join(' · ') : null;
}

function Regel({ item, onPlanOpvolging, onContact, onReview }: { item: AandachtItem; onPlanOpvolging?: Props['onPlanOpvolging']; onContact?:Props['onContact']; onReview?:Props['onReview'] }) {
  const [extraOpen, setExtraOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const bod = item.bod ? bodRegel(item.bod) : null;
  return (
    <div data-testid="aandacht-regel" className="flex items-start gap-3 px-4 sm:px-5 py-3">
      <div className="min-w-0 flex-1">
        <Link to={`/objecten/${item.objectId}`} className="block text-sm font-medium text-foreground truncate hover:underline">{item.titel}</Link>
        <p className={`text-xs font-semibold mt-0.5 ${SIGNAAL_KLEUR[item.signaal]}`}>
          <span>{item.label}</span>
          {item.commercielePrioriteit&&item.commercielePrioriteit!=='normaal'&&<span className="font-normal text-muted-foreground"> · Prioriteit {COMMERCIELE_PRIORITEIT_LABELS[item.commercielePrioriteit].toLowerCase()}</span>}
          {item.extraSignalen > 0 && (
            <button
              type="button"
              onClick={() => setExtraOpen(v => !v)}
              aria-expanded={extraOpen}
              aria-label={`${item.extraSignalen} ${item.extraSignalen === 1 ? 'ander signaal' : 'andere signalen'}: ${item.overigeSignalen.join(', ')}`}
              title={`Ook: ${item.overigeSignalen.join(', ')}`}
              className="group/extra ml-0.5 -my-3 inline-flex items-center justify-center align-middle min-w-[32px] px-1 bg-transparent"
            >
              {/* Ruim tikvlak (mobiel), compact label. */}
              <span className="rounded-full bg-muted px-1.5 py-px text-[10px] font-semibold leading-4 text-muted-foreground group-hover/extra:bg-muted/70">{`+${item.extraSignalen}`}</span>
            </button>
          )}
        </p>
        {extraOpen && item.extraSignalen > 0 && (
          <p data-testid="aandacht-extra" className="text-xs text-muted-foreground mt-0.5">{`Ook: ${item.overigeSignalen.join(', ')}`}</p>
        )}
        <p hidden={!detailsOpen} className="text-xs text-muted-foreground mt-1 break-words">{item.toelichting}</p>
        {bod && <p data-testid="aandacht-bod" className="text-xs text-foreground mt-0.5 tabular-nums break-words">{bod}</p>}
        <p className={`text-xs text-foreground mt-1 break-words ${detailsOpen ? '' : 'line-clamp-2'}`}>
          <span className="text-muted-foreground">Volgende actie: </span>
          <span>{item.volgendeActie}</span>
        </p>
        <button type="button" aria-expanded={detailsOpen} aria-label={`${detailsOpen ? 'Minder details' : 'Details'} voor ${item.titel}`} onClick={() => setDetailsOpen(v => !v)} className="text-xs text-muted-foreground hover:text-foreground min-h-8 inline-flex items-center gap-1">
          {detailsOpen ? 'Minder details' : 'Details'}<ChevronDown className={`h-3 w-3 ${detailsOpen ? 'rotate-180' : ''}`}/>
        </button>
      </div>
      {(onContact||onReview) ? <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" className="shrink-0 rounded-md border border-border px-2 py-1.5 min-h-9 text-xs inline-flex items-center gap-1" aria-label={'Afhandelen '+item.titel}>Afhandelen <MoreHorizontal className="h-4 w-4"/></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><Link to={'/objecten/'+item.objectId}>Oorzaak oplossen · dossier openen</Link></DropdownMenuItem>
          {onContact&&<DropdownMenuItem onSelect={()=>onContact(item)}>Contactmoment registreren</DropdownMenuItem>}
          {onPlanOpvolging&&<DropdownMenuItem onSelect={()=>onPlanOpvolging(item)}>Opvolging plannen</DropdownMenuItem>}
          {onReview&&item.beoordeling&&!item.beoordeling.blokkade&&item.beoordeling.sleutel.length<=8000&&<>
            <DropdownMenuItem onSelect={()=>onReview(item,'wachten')}>Wachten op reactie</DropdownMenuItem>
            <DropdownMenuItem onSelect={()=>onReview(item,'uitgesteld')}>Tijdelijk uitstellen</DropdownMenuItem>
          </>}
        </DropdownMenuContent>
      </DropdownMenu> : onPlanOpvolging && (
        <button
          type="button"
          onClick={() => onPlanOpvolging(item)}
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs font-medium text-foreground hover:bg-muted min-h-[32px]"
          aria-label={`Opvolging plannen voor ${item.titel}`}
        >
          <CalendarPlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Plannen</span>
        </button>
      )}
    </div>
  );
}

/**
 * Aandacht nodig: per object één regel met het belangrijkste signaal en een concrete vervolgstap.
 * Objecten die on hold staan, staan apart en ingeklapt.
 */
export default function DashboardAandacht({ overzicht, onPlanOpvolging, onContact, onReview, onReopen, beheerst=[], reviewError, status = 'klaar' }: Props) {
  const [alles, setAlles] = useState(false);
  const [onHoldOpen, setOnHoldOpen] = useState(false);
  const [beheerstOpen,setBeheerstOpen]=useState(false);
  const { items, onHold } = overzicht;
  const zichtbaar = alles ? items : items.slice(0, AANDACHT_MAX_ZICHTBAAR);

  return (
    <section data-testid="dashboard-aandacht" className="section-card overflow-hidden">
      <header className="section-header">
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2"><BellRing className="h-4 w-4 text-accent" />Aandacht nodig</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {status === 'laden'
              ? 'Biedingen laden…'
              : status==='fout'?'Signalen onvolledig':items.length === 0 ? 'Geen objecten die nu aandacht vragen' : `${items.length} ${items.length === 1 ? 'object' : 'objecten'}`}
          </p>
        </div>
        <Link to="/objecten" className="section-link inline-flex items-center gap-1">Objecten <ChevronRight className="h-3 w-3" /></Link>
      </header>

      {reviewError&&<p role="status" className="px-4 py-2 text-xs text-warning">Beoordelingen niet beschikbaar; signalen blijven zichtbaar.</p>}
      {status === 'fout' && (
        <p data-testid="aandacht-fout" className="px-4 sm:px-5 py-2 text-xs text-destructive border-b border-border/60">
          Niet alle bronnen konden volledig worden geladen. Getoonde signalen zijn voorlopig; uitstellen is niet beschikbaar.
        </p>
      )}

      {status !== 'laden' && items.length > 0 && (
        <div className="divide-y divide-border/60">
          {zichtbaar.map(item => <Regel key={item.objectId} item={item} onPlanOpvolging={onPlanOpvolging} onContact={onContact} onReview={onReview} />)}
        </div>
      )}
      {status !== 'laden' && items.length > AANDACHT_MAX_ZICHTBAAR && (
        <button
          type="button"
          onClick={() => setAlles(v => !v)}
          className="block w-full text-left px-4 sm:px-5 py-2.5 text-xs font-medium text-accent hover:underline border-t border-border/60"
        >
          {alles ? 'Toon minder' : `Toon alle (${items.length})`}
        </button>
      )}

      {status==='klaar'&&beheerst.length>0&&<div className="border-t border-border/60">
        <button type="button" aria-expanded={beheerstOpen} onClick={()=>setBeheerstOpen(v=>!v)} className="w-full flex items-center justify-between px-4 py-3 text-xs font-medium text-muted-foreground"><span>Opvolging gepland / wachten / uitgesteld ({beheerst.length})</span><ChevronDown className="h-4 w-4"/></button>
        {beheerstOpen&&<div className="divide-y divide-border/60">{beheerst.map(({item,mode,reviewOn,reason})=><div key={item.objectId} className="px-4 py-2.5 flex items-start gap-2"><div className="min-w-0 flex-1"><Link className="text-sm font-medium hover:underline" to={'/objecten/'+item.objectId}>{item.titel}</Link><p className="text-xs text-muted-foreground break-words">{mode==='gepland'?'Opvolging gepland':mode==='wachten'?'Wachten op reactie':'Uitgesteld'} · {korteDatum(reviewOn)}{reason?' · '+reason:''}</p></div>{mode!=='gepland'&&onReopen&&<button type="button" onClick={()=>onReopen(item)} className="text-xs text-accent min-h-8">Heropenen</button>}</div>)}</div>}
      </div>}
      {status !== 'laden' && onHold.length > 0 && (
        <div className="border-t border-border/60">
          <button
            type="button"
            onClick={() => setOnHoldOpen(v => !v)}
            aria-expanded={onHoldOpen}
            className="flex w-full items-center justify-between gap-2 px-4 sm:px-5 py-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted/50"
          >
            <span className="inline-flex items-center gap-1.5"><PauseCircle className="h-3.5 w-3.5" />{`On hold (${onHold.length})`}</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${onHoldOpen ? 'rotate-180' : ''}`} />
          </button>
          {onHoldOpen && (
            <div data-testid="aandacht-on-hold" className="divide-y divide-border/60">
              {onHold.map(item => <Regel key={item.objectId} item={item} onPlanOpvolging={onPlanOpvolging} />)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
