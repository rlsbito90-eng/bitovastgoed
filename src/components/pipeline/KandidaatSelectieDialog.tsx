import { maakEenduidigePersoonIndex, vindDubbelePersoonSelecties } from '@/lib/relaties/ondernemingsKoppelingen';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { KandidaatTerugkeer } from '@/lib/matching/kandidaatSelectieTerugkeer';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Search, ArrowUpDown, ArrowUp, ArrowDown, X, UserPlus } from 'lucide-react';
import { useDataStore } from '@/hooks/useDataStore';
import {
  ASSET_CLASS_LABELS,
  type AssetClass, type LeadStatus, type PartijType, type Relatie,
} from '@/data/mock-data';
import { LeadStatusBadge } from '@/components/StatusBadges';
import { getRelatieDropdownLabel } from '@/lib/relatieNaam';
import { format } from 'date-fns';
import { nl } from 'date-fns/locale';
import { toast } from 'sonner';
import { parseDutchNumber } from '@/lib/format/nl';
import { QuickCreateRelationDialog } from '@/components/forms/QuickCreateRelationDialog';
import {
  beschrijfKandidaatFout,
  vatKandidaatResultatenSamen,
  type KandidaatResultaat,
} from '@/lib/pipeline/kandidaatFouten';
import { maakBasisKandidaat } from '@/lib/pipeline/basisKandidaat';
import { useObjectMatchBesluiten } from '@/hooks/useObjectMatchBesluiten';
import { useMatchingRisicovoorkeuren } from '@/hooks/useRelatieRisicovoorkeuren';
import { supabase } from '@/integrations/supabase/client';
import { KandidaatVoorstellenR2 } from '@/components/pipeline/KandidaatVoorstellenR2';
import { MATCH_R2_PREVIEW_ENABLED } from '@/lib/matching/featureFlags';
import { useModalScrollContainment } from '@/hooks/useModalScrollContainment';
import { isAanbiedbaar, maakKandidaatConcept, maakKandidaatVoorstellen } from '@/lib/matching/rolMandaatAdapter';
import { isObjectAanbiederRelatie } from '@/lib/matching/objectAanbiederUitsluiting';


interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  objectId: string;
  focusRelatieId?: string | null;
  terugkeer?: KandidaatTerugkeer | null;
  /** relatieIds die al gekoppeld zijn (worden uitgesloten) */
  reedsGekoppeld: Set<string>;
  /** Wordt aangeroepen na succesvol toevoegen */
  onToegevoegd?: () => void;
}

const PARTIJ_LABELS: Record<PartijType, string> = {
  belegger: 'Belegger',
  ontwikkelaar: 'Ontwikkelaar',
  eigenaar: 'Eigenaar',
  makelaar: 'Makelaar',
  partner: 'Partner',
  overig: 'Overig',
};

const LEAD_LABELS: Record<LeadStatus, string> = {
  koud: 'Koud', lauw: 'Lauw', warm: 'Warm', actief: 'Actief',
};

type SortKey = 'naam' | 'contact' | 'type' | 'status' | 'plaats' | 'budget' | 'laatsteContact';
type SortDir = 'asc' | 'desc';

const fmtBedrag = (n?: number) =>
  n != null ? new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n) : '—';

const fmtCompactEur = (n: number): string => {
  if (n >= 1_000_000) {
    const v = n / 1_000_000;
    const s = (Math.round(v * 10) / 10).toString().replace('.', ',');
    return `€ ${s}m`;
  }
  if (n >= 1_000) {
    const v = Math.round(n / 1_000);
    return `€ ${v}k`;
  }
  return `€ ${n}`;
};
const fmtBudgetRange = (min?: number, max?: number): string => {
  if (min != null && max != null) return `${fmtCompactEur(min)} – ${fmtCompactEur(max)}`;
  if (min != null) return `Vanaf ${fmtCompactEur(min)}`;
  if (max != null) return `Tot ${fmtCompactEur(max)}`;
  return '—';
};
const fmtDatum = (d?: string) => d ? format(new Date(d), 'd MMM yyyy', { locale: nl }) : '—';

export default function KandidaatSelectieDialog({ open, onOpenChange, objectId, reedsGekoppeld, onToegevoegd, focusRelatieId, terugkeer }: Props) {
  const navigate = useNavigate();
  const {
    relaties, contactpersonen, getObjectById,
    addPipelineKandidaat, getPipelineVoorObject, zoekprofielen,
  } = useDataStore();

  const object = getObjectById(objectId);
  const persoonPerRelatie=useMemo(()=>maakEenduidigePersoonIndex(contactpersonen),[contactpersonen]);
  const relatieLabel=(id:string)=>{const r=relaties.find(x=>x.id===id);return r?getRelatieDropdownLabel(r,contactpersonen):'Relatie';};
  const bevestigGedeeldePersoon=(ids:string[])=>{
    const groepen=vindDubbelePersoonSelecties(ids,getPipelineVoorObject(objectId).filter(k=>k.pipelineFase!=='afgevallen'&&k.pipelineFase!=='afgerond').map(k=>k.relatieId),persoonPerRelatie);
    if(!groepen.length)return true;
    return window.confirm('Dezelfde contactpersoon vertegenwoordigt meerdere geselecteerde of al gekoppelde ondernemingen:\n'+groepen.map(g=>g.map(relatieLabel).join(' / ')).join('\n')+'\n\nWil je deze ondernemingen bewust als afzonderlijke kandidaten registreren?');
  };
  const risicoData = useMatchingRisicovoorkeuren(open && MATCH_R2_PREVIEW_ENABLED);
  // Neem ook de losse contactpersoonrecords mee: een aanbieder kan in het CRM
  // onder zijn makelaarskantoor staan, niet onder zijn persoonlijke naam.
  const matchingRelaties = useMemo(() => {
    const contactPerRelatie = new Map<string, typeof contactpersonen>();
    for (const contact of contactpersonen) {
      const lijst = contactPerRelatie.get(contact.relatieId) ?? [];
      lijst.push(contact);
      contactPerRelatie.set(contact.relatieId, lijst);
    }
    const risicoPerRelatie = new Map<string, typeof risicoData.voorkeuren>();
    for (const v of risicoData.voorkeuren) {
      const lijst = risicoPerRelatie.get(v.relatieId) ?? [];
      lijst.push(v);
      risicoPerRelatie.set(v.relatieId,lijst);
    }
    return relaties.map(relatie => {
      const contacten = contactPerRelatie.get(relatie.id) ?? [];
      return {
        ...relatie,
        risicovoorkeuren: risicoPerRelatie.get(relatie.id) ?? [],
        contactpersoonNamen: contacten.map(c => c.naam).filter(Boolean),
        contactEmails: contacten.map(c => c.email).filter((e): e is string => !!e),
      };
    });
  }, [relaties, contactpersonen, risicoData.voorkeuren]);
  const aanbiederRelatieIds = useMemo(() => new Set(object
    ? matchingRelaties.filter(relatie => isObjectAanbiederRelatie(object, relatie)).map(r => r.id)
    : []), [object, matchingRelaties]);

  const [zoek, setZoek] = useState('');
  const [filterType, setFilterType] = useState<PartijType | ''>('');
  const [filterStatus, setFilterStatus] = useState<LeadStatus | ''>('');
  const [filterAssetClass, setFilterAssetClass] = useState<AssetClass | ''>('');
  const [filterPlaats, setFilterPlaats] = useState('');
  const [budgetMinFilter, setBudgetMinFilter] = useState('');
  const [budgetMaxFilter, setBudgetMaxFilter] = useState('');
  const [alleenActief, setAlleenActief] = useState(false);
  const [geselecteerd, setGeselecteerd] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>('naam');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [bezig, setBezig] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [toonR2, setToonR2] = useState(MATCH_R2_PREVIEW_ENABLED);
  type R2Concept = Extract<ReturnType<typeof maakKandidaatConcept>, { ok: true }>['concept'];
  const [r2Concept, setR2Concept] = useState<R2Concept | null>(null);
  const r2Actief = MATCH_R2_PREVIEW_ENABLED && toonR2;
  const zoekRef = useRef<HTMLInputElement>(null);
  const r2ScrollRef = useRef<HTMLDivElement>(null);
  const alleRelatiesScrollRef = useRef<HTMLDivElement>(null);
  useModalScrollContainment(r2ScrollRef, open && r2Actief);
  useModalScrollContainment(alleRelatiesScrollRef, open && !r2Actief);
  const matchingBesluiten = useObjectMatchBesluiten(objectId,open);
  const afgewezenRelaties = useMemo(()=>new Set(
    Object.entries(matchingBesluiten.besluiten)
      .filter(([,b])=>b.status==='afgewezen').map(([id])=>id),
  ),[matchingBesluiten.besluiten]);

  // Reset bij open
  useEffect(() => {
    if (open) {
      setZoek(''); setFilterType(''); setFilterStatus(''); setFilterAssetClass('');
      setFilterPlaats(''); setBudgetMinFilter(''); setBudgetMaxFilter('');
      setAlleenActief(false); setGeselecteerd(new Set()); setQuickOpen(false);
      setSortKey('naam'); setSortDir('asc');
      setToonR2(MATCH_R2_PREVIEW_ENABLED); setR2Concept(null);
    }
  }, [open]);

  // Handmatige selectie kent geen automatisch berekende matchscore of zoekroute.
  const verrijkt = useMemo(() => {
    return relaties
      .filter(r => !reedsGekoppeld.has(r.id) && !afgewezenRelaties.has(r.id) && !aanbiederRelatieIds.has(r.id))
      .map(r => {
        const cps = contactpersonen.filter(c => c.relatieId === r.id);
        const primair = cps.find(c => c.isPrimair) ?? cps[0];
        const contactNaam = primair?.naam?.trim() || r.contactpersoon?.trim() || '';
        const email = r.email?.trim() || primair?.email?.trim() || '';
        const telefoon = r.telefoon?.trim() || primair?.telefoon?.trim() || primair?.telefoonMobiel?.trim() || '';
        const plaats = r.vestigingsplaats?.trim() || (r.regio?.[0] ?? '');

        // 'Alle relaties' is een bewuste handmatige selectie zonder
        // automatische routekeuze op basis van de oude matchscore.
        // Via 'Voorstellen' kan een specifieke zoekroute worden gekozen.

        return {
          relatie: r,
          contactNaam,
          email,
          telefoon,
          plaats,
          alleContacten: cps,
        };
      });
  }, [relaties, contactpersonen, reedsGekoppeld, afgewezenRelaties, aanbiederRelatieIds]);

  // Filter
  const gefilterd = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    const plaatsQ = filterPlaats.trim().toLowerCase();
    const minF = parseDutchNumber(budgetMinFilter) ?? undefined;
    const maxF = parseDutchNumber(budgetMaxFilter) ?? undefined;

    return verrijkt.filter(item => {
      const r = item.relatie;

      if (q) {
        const haystack = [
          r.bedrijfsnaam,
          ...(r.handelsnamen??[]),
          item.contactNaam,
          item.email,
          item.telefoon,
          item.plaats,
          PARTIJ_LABELS[r.type],
          r.notities ?? '',
          r.aankoopcriteria ?? '',
          r.verkoopintentie ?? '',
          ...item.alleContacten.flatMap(c => [c.naam, c.email ?? '', c.telefoon ?? '', c.telefoonMobiel ?? '', c.functie ?? '']),
        ].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (filterType && r.type !== filterType) return false;
      if (filterStatus && r.leadStatus !== filterStatus) return false;
      if (filterAssetClass && !(r.assetClasses ?? []).includes(filterAssetClass)) return false;
      if (plaatsQ) {
        const allePlaatsen = [item.plaats, ...(r.regio ?? [])].join(' ').toLowerCase();
        if (!allePlaatsen.includes(plaatsQ)) return false;
      }
      if (alleenActief && !(r.leadStatus === 'warm' || r.leadStatus === 'actief')) return false;

      // Budget overlap: filter wil objecten waar relatie's budget de range raakt
      if (minF != null && (r.budgetMax != null) && r.budgetMax < minF) return false;
      if (maxF != null && (r.budgetMin != null) && r.budgetMin > maxF) return false;

      return true;
    });
  }, [verrijkt, zoek, filterType, filterStatus, filterAssetClass, filterPlaats, budgetMinFilter, budgetMaxFilter, alleenActief]);

  // Sorteer
  const gesorteerd = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const arr = [...gefilterd];
    arr.sort((a, b) => {
      const ra = a.relatie, rb = b.relatie;
      let va: string | number = '', vb: string | number = '';
      switch (sortKey) {
        case 'naam': va = ra.bedrijfsnaam ?? ''; vb = rb.bedrijfsnaam ?? ''; break;
        case 'contact': va = a.contactNaam; vb = b.contactNaam; break;
        case 'type': va = ra.type; vb = rb.type; break;
        case 'status': va = ra.leadStatus; vb = rb.leadStatus; break;
        case 'plaats': va = a.plaats; vb = b.plaats; break;
        case 'budget': va = ra.budgetMax ?? ra.budgetMin ?? -Infinity; vb = rb.budgetMax ?? rb.budgetMin ?? -Infinity; break;
        case 'laatsteContact': va = ra.laatsteContact ?? ''; vb = rb.laatsteContact ?? ''; break;
      }
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), 'nl', { sensitivity: 'base' }) * dir;
    });
    return arr;
  }, [gefilterd, sortKey, sortDir]);

  const sorteerToggle = (k: SortKey) => {
    if (sortKey === k) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(k); setSortDir(k === 'budget' || k === 'laatsteContact' ? 'desc' : 'asc'); }
  };

  const SortKop = ({ k, children, align = 'left' }: { k: SortKey; children: React.ReactNode; align?: 'left' | 'right' }) => (
    <th className={`text-${align} font-medium py-2 px-2 select-none`}>
      <button
        type="button"
        onClick={() => sorteerToggle(k)}
        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
      >
        {children}
        {sortKey === k
          ? (sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
          : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );

  const toggle = (id: string) => setGeselecteerd(prev => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const toggleAlles = () => {
    if (geselecteerd.size === gesorteerd.length) setGeselecteerd(new Set());
    else setGeselecteerd(new Set(gesorteerd.map(x => x.relatie.id)));
  };

  const filtersActief = !!(filterType || filterStatus || filterAssetClass || filterPlaats || budgetMinFilter || budgetMaxFilter || alleenActief || zoek);
  const wisFilters = () => {
    setZoek(''); setFilterType(''); setFilterStatus(''); setFilterAssetClass('');
    setFilterPlaats(''); setBudgetMinFilter(''); setBudgetMaxFilter(''); setAlleenActief(false);
  };

  const handleToevoegen = async () => {
    if (geselecteerd.size === 0 || !object) return;
    if ([...geselecteerd].some(id => aanbiederRelatieIds.has(id))) {
      toast.error('De aanbieder of verkoper van dit object kan niet als koper worden toegevoegd.');
      setGeselecteerd(new Set([...geselecteerd].filter(id => !aanbiederRelatieIds.has(id))));
      return;
    }
    if(matchingBesluiten.loading || matchingBesluiten.fout) {
      toast.error('Eerdere beoordelingen konden niet worden gecontroleerd.');
      return;
    }
    if(!bevestigGedeeldePersoon([...geselecteerd]))return;
    setBezig(true);
    // Een handmatige zoekactie mag geen eerder afgewezen partij omzeilen.
    const {data:actueleAfwijzingen,error:controleError}=await supabase
      .from('relatie_object_matchbesluiten' as any).select('relatie_id')
      .eq('object_id',objectId).eq('status','afgewezen')
      .in('relatie_id',[...geselecteerd]);
    if(controleError || (actueleAfwijzingen??[]).length>0) {
      setBezig(false);
      toast.error(controleError
        ? 'Afwijzingen konden niet worden gecontroleerd.'
        : 'Een geselecteerde partij is eerder afgewezen. Herstel die beoordeling eerst bij de voorstellen.');
      return;
    }
    const resultaten: KandidaatResultaat[] = [];
    for (const id of geselecteerd) {
      const item = verrijkt.find(v => v.relatie.id === id);
      const naam = item
        ? getRelatieDropdownLabel(item.relatie, contactpersonen)
        : 'Onbekende relatie';
      try {
        await addPipelineKandidaat(maakBasisKandidaat({objectId,relatieId:id}));
        resultaten.push({ relatieId: id, naam });
      } catch (err) {
        // Technisch detail alleen naar console; UI krijgt een veilige reden.
        console.error('Kandidaat toevoegen mislukt', { objectId, relatieId: id, err });
        resultaten.push({ relatieId: id, naam, fout: beschrijfKandidaatFout(err) });
      }
    }
    setBezig(false);

    const samenvatting = vatKandidaatResultatenSamen(resultaten);
    if (samenvatting.successTekst) {
      toast.success(samenvatting.successTekst);
      onToegevoegd?.();
    }
    if (samenvatting.foutTekst) {
      toast.error(samenvatting.foutTekst);
      // Mislukte kandidaten blijven geselecteerd zodat opnieuw proberen kan.
      setGeselecteerd(new Set(samenvatting.mislukteIds));
    }
    if (samenvatting.magSluiten) onOpenChange(false);
  };


  const handleR2Toevoegen = async () => {
    if(bezig || !r2Concept || !object || r2Concept.objectId!==objectId) return;
    const relatieId=r2Concept.contactRelatieId;
    if (aanbiederRelatieIds.has(relatieId)) {
      setR2Concept(null);
      toast.error('De aanbieder of verkoper van dit object kan niet als koper worden toegevoegd.');
      return;
    }
    if(matchingBesluiten.loading || matchingBesluiten.fout) {
      toast.error('Eerdere beoordelingen zijn niet beschikbaar.');
      return;
    }
    if(matchingBesluiten.besluiten[relatieId]?.status==='afgewezen') {
      setR2Concept(null);
      toast.error('Deze partij is afgewezen. Herstel eerst de beoordeling.');
      return;
    }
    const {data:actueleAfwijzing,error:afwijsControleFout}=await supabase
      .from('relatie_object_matchbesluiten' as any).select('relatie_id')
      .eq('object_id',objectId).eq('relatie_id',relatieId)
      .eq('status','afgewezen').maybeSingle();
    if(afwijsControleFout || actueleAfwijzing) {
      setR2Concept(null);
      toast.error('De actuele beoordeling staat deze koppeling niet toe.');
      return;
    }
    if(!isAanbiedbaar(object)) {
      toast.error('Object is niet meer beschikbaar voor nieuwe suggesties.');
      return;
    }
    if(reedsGekoppeld.has(relatieId) || getPipelineVoorObject(objectId).some(x=>x.relatieId===relatieId)) {
      toast.error('Deze partij is al gekoppeld. Open de bestaande kandidaat in de pipeline.');
      return;
    }
    if (risicoData.loading || risicoData.fout) {
      toast.error('Risicovoorkeuren zijn nog niet beschikbaar.');
      return;
    }
    const actueel=maakKandidaatVoorstellen(object,matchingRelaties,zoekprofielen,{reedsGekoppeld,toonAfwijkende: r2Concept.handmatigeAfwijking});
    const partij=actueel.find(x=>x.relatieId===relatieId);
    const route=partij?.alleRoutes.find(x=>x.zoekprofielId===r2Concept.gekozenMandaatId && (x.kwalificatie!=='afwijkend'||r2Concept.handmatigeAfwijking));
    if(!route || !partij) {
      toast.error('Deze suggestie is gewijzigd. Selecteer de partij opnieuw.');
      setR2Concept(null);
      return;
    }
    const handoff=maakKandidaatConcept(object,partij,route.key,{handmatigeAfwijking:r2Concept.handmatigeAfwijking});
    if(!handoff.ok) {
      toast.error('Deze suggestie kan niet meer worden toegevoegd.');
      return;
    }
    if(!bevestigGedeeldePersoon([relatieId]))return;
    setBezig(true);
    try {
      await addPipelineKandidaat(maakBasisKandidaat({objectId,relatieId,zoekprofielId:route.zoekprofielId}));
      toast.success('Kandidaat aan object gekoppeld');
      setR2Concept(null);
      onToegevoegd?.();
      onOpenChange(false);
    } catch(err) {
      console.error('R2 kandidaat koppelen mislukt',{objectId,relatieId,err});
      toast.error(beschrijfKandidaatFout(err));
    } finally {
      setBezig(false);
    }
  };

  const handleQuickCreated = (r: Relatie) => {
    if (object && isObjectAanbiederRelatie(object, r)) {
      toast.error('Deze relatie is de aanbieder of verkoper van dit object, geen koopkandidaat.');
      return;
    }
    // Voeg nieuwe relatie toe aan selectie; behoud bestaande selectie.
    setGeselecteerd(prev => {
      const n = new Set(prev);
      n.add(r.id);
      return n;
    });
    // Leeg zoekterm zodat de nieuwe relatie zichtbaar is in de lijst.
    setZoek('');
    toast.success(`${getRelatieDropdownLabel(r)} geselecteerd`);
  };

  // Bepaal default naam/bedrijfsnaam voor quick create op basis van de zoekterm.
  const quickDefaults = useMemo(() => {
    const q = zoek.trim();
    if (!q) return undefined;
    // Bevat een spatie of e-mail/telefoon-achtig patroon? Behandel als naam.
    if (q.includes('@')) return { email: q };
    if (/^[\d\s+()-]{6,}$/.test(q)) return { telefoon: q };
    return { naam: q };
  }, [zoek]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>

      <DialogContent className="flex h-[min(90svh,880px)] max-h-[90dvh] w-[calc(100vw-1rem)] min-w-0 max-w-6xl flex-col gap-0 overflow-hidden overscroll-none p-0 sm:w-[95vw]" style={{ paddingBottom: 0 }}>
        <DialogHeader className="shrink-0 touch-none border-b border-border px-4 py-4 sm:px-5">
          <DialogTitle>Kandidaat toevoegen</DialogTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Selecteer één of meerdere relaties om als kandidaat aan dit object te koppelen.
            {reedsGekoppeld.size > 0 && ` ${reedsGekoppeld.size} relatie${reedsGekoppeld.size === 1 ? '' : 's'} reeds gekoppeld (verborgen).`}
          </p>
        </DialogHeader>

        {MATCH_R2_PREVIEW_ENABLED && (
          <nav className="flex min-w-0 shrink-0 flex-wrap gap-2 border-b border-border px-4 py-2 sm:px-5" aria-label="Kandidaatselectie">
            <button type="button" aria-pressed={r2Actief}
              onClick={() => {setToonR2(true);setR2Concept(null);setGeselecteerd(new Set());}}
              className={`rounded-md px-3 py-2 text-sm border ${r2Actief?'bg-accent/10 border-accent':'border-border'}`}>
              Voorstellen
            </button>
            <button type="button" aria-pressed={!r2Actief}
              onClick={() => {setToonR2(false);setR2Concept(null);}}
              className={`rounded-md px-3 py-2 text-sm border ${!r2Actief?'bg-accent/10 border-accent':'border-border'}`}>
              Alle relaties
            </button>
          </nav>
        )}

        {r2Actief && (
          <div ref={r2ScrollRef} data-testid="kandidaat-voorstellen-scroll" className="min-h-0 min-w-0 w-full max-w-full flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-none touch-pan-y px-3 py-3 sm:px-5 sm:py-4">
            <p className="text-xs text-muted-foreground">Beoordeel een voorstel of kies expliciet een kandidaat. Aanbieders en verkopers van dit object worden uitgesloten; er worden geen berichten automatisch verstuurd.</p>
            {risicoData.loading || risicoData.fout ? <p className={risicoData.fout?'text-sm text-destructive':'text-sm text-muted-foreground'} role={risicoData.fout?'alert':'status'}>{risicoData.fout ?? 'Risicovoorkeuren laden…'}</p> : object ? <KandidaatVoorstellenR2
              object={object} relaties={matchingRelaties} zoekprofielen={zoekprofielen}
              reedsGekoppeld={reedsGekoppeld}
              laadRendementscriteria
              persoonPerRelatie={persoonPerRelatie}
              persoonNaam={id=>contactpersonen.find(c=>c.persoonId===id)?.naam??'Gekoppelde contactpersoon'}
              ondernemingNaam={id=>relaties.find(r=>r.id===id)?.bedrijfsnaam||relatieLabel(id)}
              handelsnamenVoor={id=>relaties.find(r=>r.id===id)?.handelsnamen??[]}
              relatieNaam={id => {
                const r = relaties.find(item => item.id === id);
                return r ? getRelatieDropdownLabel(r, contactpersonen) : 'Onbekende relatie';
              }}
              onConceptGekozen={setR2Concept}
              focusRelatieId={focusRelatieId}
              terugkeer={terugkeer}
              onOpenRelatie={(id,kandidaatTerugkeer) => { onOpenChange(false); navigate(`/relaties/${id}?matchObject=${encodeURIComponent(objectId)}`,{state:{kandidaatTerugkeer}}); }}
              geselecteerdeRelatieId={r2Concept?.contactRelatieId ?? null}
              besluiten={matchingBesluiten.besluiten}
              besluitenGeladen={!matchingBesluiten.loading && !matchingBesluiten.fout}
              beoordelingenFout={matchingBesluiten.fout}
              onBeoordeel={async(relatieId,status,reden)=>{
                await matchingBesluiten.beoordeel(relatieId,status,reden);
                if(status==='afgewezen' && r2Concept?.contactRelatieId===relatieId) setR2Concept(null);
              }}
              onHerstel={matchingBesluiten.herstel}
            /> : <p className="text-sm text-muted-foreground">Object wordt geladen.</p>}
            {r2Concept && <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1" role="status">
              <p className="font-medium text-sm">Kandidaat geselecteerd — nog niet toegevoegd</p>
              <p className="text-xs">Contact: {relaties.find(r => r.id === r2Concept.contactRelatieId)?.bedrijfsnaam || 'Relatie'} · Direct benaderbare partij</p>
              <p className="text-xs text-muted-foreground">{r2Concept.handmatigeAfwijking?'Handmatige selectie ondanks afwijkende criteria. De matchbeoordeling blijft ongewijzigd.':'Zoekcriteria zijn een indicatie. Een mandaat is niet verplicht; de uiteindelijke koper kan later worden vastgelegd.'}</p>
            </div>}
          </div>
        )}

        {/* Zoek + filters */}
        {!r2Actief && (matchingBesluiten.loading || matchingBesluiten.fout) && (
          <p className="px-5 py-6 text-sm text-muted-foreground" role={matchingBesluiten.fout?'alert':'status'}>
            {matchingBesluiten.fout??'Eerdere beoordelingen controleren…'}
          </p>
        )}
        {!r2Actief && !matchingBesluiten.loading && !matchingBesluiten.fout && <div className="px-5 py-3 border-b border-border bg-muted/20 space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={zoekRef}
              placeholder="Zoek op bedrijfsnaam, contactpersoon, e-mail, telefoon, plaats, notities…"
              value={zoek}
              onChange={e => setZoek(e.target.value)}
              className="pl-8 pr-9 h-9"
              autoFocus
            />
            {zoek && (
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  setZoek('');
                  zoekRef.current?.focus();
                }}
                aria-label="Zoekterm wissen"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center h-7 w-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value as PartijType | '')}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Alle types</option>
              {(Object.keys(PARTIJ_LABELS) as PartijType[]).map(t => (
                <option key={t} value={t}>{PARTIJ_LABELS[t]}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as LeadStatus | '')}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Alle statussen</option>
              {(Object.keys(LEAD_LABELS) as LeadStatus[]).map(s => (
                <option key={s} value={s}>{LEAD_LABELS[s]}</option>
              ))}
            </select>
            <select
              value={filterAssetClass}
              onChange={e => setFilterAssetClass(e.target.value as AssetClass | '')}
              className="h-9 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">Alle assetclasses</option>
              {(Object.keys(ASSET_CLASS_LABELS) as AssetClass[]).map(a => (
                <option key={a} value={a}>{ASSET_CLASS_LABELS[a]}</option>
              ))}
            </select>
            <Input
              placeholder="Plaats / regio"
              value={filterPlaats}
              onChange={e => setFilterPlaats(e.target.value)}
              className="h-9 text-xs"
            />
            <Input
              type="text"
              inputMode="decimal"
              placeholder="Budget vanaf €"
              value={budgetMinFilter}
              onChange={e => setBudgetMinFilter(e.target.value)}
              className="h-9 text-xs"
            />
            <Input
              type="text"
              inputMode="decimal"
              placeholder="Budget tot €"
              value={budgetMaxFilter}
              onChange={e => setBudgetMaxFilter(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={alleenActief} onCheckedChange={v => setAlleenActief(!!v)} />
              <span>Alleen warm/actief</span>
            </label>
            <button
              type="button"
              onClick={toggleAlles}
              disabled={gesorteerd.length === 0}
              className="text-muted-foreground hover:text-foreground underline-offset-2 hover:underline disabled:opacity-40"
            >
              {geselecteerd.size === gesorteerd.length && gesorteerd.length > 0 ? 'Deselecteer alles' : 'Selecteer alles'}
            </button>
            <span className="text-muted-foreground">
              {gesorteerd.length} gevonden · {geselecteerd.size} geselecteerd
            </span>
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="inline-flex items-center gap-1 text-primary hover:underline underline-offset-2"
            >
              <UserPlus className="h-3 w-3" /> Nieuwe relatie
            </button>
            {filtersActief && (
              <button
                type="button"
                onClick={wisFilters}
                className="ml-auto inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" /> Wis filters
              </button>
            )}
          </div>
        </div>}

        {/* Lijst */}
        {!r2Actief && !matchingBesluiten.loading && !matchingBesluiten.fout && <div ref={alleRelatiesScrollRef} data-testid="kandidaat-alle-relaties-scroll" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-none touch-pan-y">
          {gesorteerd.length === 0 ? (
            <div className="p-8 text-sm text-muted-foreground text-center space-y-3">
              <p>{filtersActief ? 'Geen relaties voldoen aan de criteria.' : 'Geen beschikbare relaties.'}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setQuickOpen(true)}>
                <UserPlus className="h-4 w-4 mr-1.5" /> Nieuwe relatie aanmaken
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop: tabel */}
              <table className="hidden md:table w-full text-sm">
                <thead className="text-xs text-muted-foreground border-b border-border bg-muted/30 sticky top-0 z-10">
                  <tr>
                    <th className="w-10 py-2 px-2"></th>
                    <SortKop k="naam">Bedrijfsnaam</SortKop>
                    <SortKop k="contact">Contactpersoon</SortKop>
                    <SortKop k="type">Type</SortKop>
                    <SortKop k="status">Status</SortKop>
                    <SortKop k="plaats">Plaats</SortKop>
                    <th className="text-left font-medium py-2 px-2">Assetclass</th>
                    <SortKop k="budget" align="right">Budget</SortKop>
                    <SortKop k="laatsteContact">Laatste contact</SortKop>
                    <th className="text-left font-medium py-2 px-2">Bron</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {gesorteerd.map(item => {
                    const r = item.relatie;
                    const checked = geselecteerd.has(r.id);
                    return (
                      <tr
                        key={r.id}
                        onClick={() => toggle(r.id)}
                        className={`cursor-pointer hover:bg-muted/40 ${checked ? 'bg-accent/10' : ''}`}
                      >
                        <td className="py-2 px-2"><Checkbox checked={checked} onCheckedChange={() => toggle(r.id)} /></td>
                        <td className="py-2 px-2 font-medium max-w-[180px] truncate" title={r.bedrijfsnaam}>{r.bedrijfsnaam || '—'}</td>
                        <td className="py-2 px-2 max-w-[160px] truncate" title={item.contactNaam}>{item.contactNaam || '—'}</td>
                        <td className="py-2 px-2 text-xs whitespace-nowrap">{PARTIJ_LABELS[r.type]}</td>
                        <td className="py-2 px-2"><LeadStatusBadge status={r.leadStatus} /></td>
                        <td className="py-2 px-2 text-xs max-w-[120px] truncate" title={item.plaats}>{item.plaats || '—'}</td>
                        <td className="py-2 px-2 text-xs max-w-[160px] truncate" title={(r.assetClasses ?? []).map(a => ASSET_CLASS_LABELS[a]).join(', ')}>
                          {(r.assetClasses ?? []).slice(0, 2).map(a => ASSET_CLASS_LABELS[a]).join(', ') || '—'}
                          {(r.assetClasses?.length ?? 0) > 2 && <span className="text-muted-foreground"> +{(r.assetClasses!.length - 2)}</span>}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-data text-xs whitespace-nowrap">{fmtBudgetRange(r.budgetMin, r.budgetMax)}</td>
                        <td className="py-2 px-2 text-xs text-muted-foreground whitespace-nowrap">{fmtDatum(r.laatsteContact)}</td>
                        <td className="py-2 px-2 text-xs text-muted-foreground max-w-[100px] truncate" title={r.bronRelatie ?? ''}>{r.bronRelatie || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Mobiel: kaartlijst */}
              <div className="md:hidden divide-y divide-border/60">
                {gesorteerd.map(item => {
                  const r = item.relatie;
                  const checked = geselecteerd.has(r.id);
                  return (
                    <label
                      key={r.id}
                      className={`flex gap-3 px-4 py-3 cursor-pointer hover:bg-muted/40 ${checked ? 'bg-accent/10' : ''}`}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggle(r.id)} className="mt-1 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium text-sm truncate">{getRelatieDropdownLabel(r, contactpersonen)}</div>
                          <LeadStatusBadge status={r.leadStatus} />
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 truncate">
                          {PARTIJ_LABELS[r.type]}{item.plaats ? ` · ${item.plaats}` : ''}
                        </div>
                        {/* Privacy-regel: geen e-mail/telefoon als secundair label. */}
                        <div className="text-xs text-muted-foreground mt-0.5 font-mono-data">
                          Budget: {fmtBudgetRange(r.budgetMin, r.budgetMax)}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>}

        <DialogFooter className="z-10 grid min-w-0 shrink-0 grid-cols-2 items-center gap-2 border-t border-border bg-card px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:flex sm:flex-row sm:px-5">
          {r2Actief ? (
            <>
              <p className="col-span-2 text-xs text-muted-foreground sm:mr-auto sm:self-center">De kandidaat wordt pas na bevestiging gekoppeld; geen automatische verzending.</p>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={bezig} className="min-w-0">Annuleren</Button>
              <Button onClick={handleR2Toevoegen} disabled={!r2Concept||bezig} className="min-w-0">
                {bezig?'Bezig…':'Kandidaat toevoegen'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={bezig} className="min-w-0">Annuleren</Button>
              <Button onClick={handleToevoegen} disabled={geselecteerd.size === 0 || bezig || matchingBesluiten.loading || !!matchingBesluiten.fout} className="min-w-0">
                {bezig ? 'Bezig…' : `Toevoegen${geselecteerd.size > 0 ? ` (${geselecteerd.size})` : ''}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>

      <QuickCreateRelationDialog
        open={quickOpen}
        onOpenChange={setQuickOpen}
        context="kandidaat"
        defaultValues={quickDefaults}
        onCreated={handleQuickCreated}
      />
    </Dialog>
  );
}
