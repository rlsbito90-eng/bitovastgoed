import PersoonsregisterDialog from '@/components/relatie/PersoonsregisterDialog';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { formatDate } from '@/data/mock-data';
import { LeadStatusBadge } from '@/components/StatusBadges';
import { Input } from '@/components/ui/input';
import { Search, Plus, ChevronRight, ChevronLeft, ChevronsLeft, ChevronsRight, Upload, Users } from 'lucide-react';
import EmptyState from '@/components/ui/empty-state';
import type { LeadStatus, Relatie } from '@/data/mock-data';
import RelatieFormDialog from '@/components/forms/RelatieFormDialog';
import {QuickCreateRelationDialog} from '@/components/forms/QuickCreateRelationDialog';
import BulkRelatieImportDialog from '@/components/forms/BulkRelatieImportDialog';
import RelatieHerstelImportDialog from '@/components/forms/RelatieHerstelImportDialog';
import PageHeader from '@/components/PageHeader';
import RelatieNaamDisplay from '@/components/RelatieNaamDisplay';
import { PropertyTypeBadges, SubtypeBadges, DealtypeBadges } from '@/components/TaxonomieBadges';
import { saveListContext } from '@/lib/listNavigation';
import { getLaatsteContactDatum, getVolgendeOpenTaak } from '@/lib/relatieContact';
import SortDropdown from '@/components/SortDropdown';
import { useSortPreference } from '@/hooks/useSortPreference';
import { byDate, byString, combine } from '@/lib/sorting/comparators';
import { smartRelatieCompare, getLeadWarmteRank } from '@/lib/sorting/urgency';
import type { SortOption } from '@/lib/sorting/types';
import { maakCrmReturnState } from '@/lib/crmReturnContext';
import { loadRelatiesViewState, saveRelatiesViewState } from '@/lib/relatiesViewState';
import { PARTIJPROFIELEN } from '@/lib/relaties/partijprofiel';
import {maakContactNaamIndex,matchRelatieZoekterm} from '@/lib/relaties/relatieContactZoekIndex';
import {berekenRelatiePagina} from '@/lib/relaties/relatiePaginering';
import ClassificatieReviewPanel from '@/components/relatie/ClassificatieReviewPanel';
import MatchingImpactPanel from '@/components/relatie/MatchingImpactPanel';
import WebsiteInvesteringsprofielenInbox from '@/components/relatie/WebsiteInvesteringsprofielenInbox';
import {
  HISTORISCHE_HOOFDTYPEN, matchRelatieProfiel, normaalProfielFilter,
  relatieProfielLabel, type RelatieProfielFilter,
} from '@/lib/relaties/relatieProfielFilter';

export default function RelatiesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { relaties, contactpersonen, contactMoments, taken, objecten, zoekprofielen, pipelineKandidaten } = useDataStore();
  const initialView = useMemo(() => loadRelatiesViewState(), []);
  const [zoek, setZoek] = useState(() => searchParams.get('q') ?? initialView.zoek);
  const [statusFilter, setStatusFilter] = useState<LeadStatus | ''>(initialView.statusFilter);
  const [profielFilter, setProfielFilter] = useState<RelatieProfielFilter>(initialView.profielFilter);
  const [pagina,setPagina]=useState(()=>searchParams.get('q') &&
      searchParams.get('q')!==initialView.zoek?1:initialView.pagina);
  const laatsteUrlZoekterm=useRef(searchParams.get('q'));
  const lijstBegin=useRef<HTMLDivElement>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [personenOpen,setPersonenOpen]=useState(false);
  const [quickOpen,setQuickOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [herstelOpen, setHerstelOpen] = useState(false);

  useEffect(() => {
    saveRelatiesViewState({ zoek, statusFilter, profielFilter, pagina });
  }, [zoek, statusFilter, profielFilter, pagina]);

  // Een expliciete globale zoekopdracht in de URL wint van de eerder onthouden
  // sessiecontext. Dit voorkomt dat /relaties?q=... stil wordt genegeerd.
  useEffect(() => {
    const q = searchParams.get('q');
    if(q !== null && q !== laatsteUrlZoekterm.current){
      setZoek(q);
      setPagina(1);
    }
    laatsteUrlZoekterm.current=q;
  }, [searchParams]);

  const sortOptions = useMemo<SortOption<Relatie>[]>(() => {
    const lc = (r: Relatie) => getLaatsteContactDatum(r.id, contactMoments);
    const va = (r: Relatie) => getVolgendeOpenTaak(r.id, taken)?.deadline ?? undefined;
    return [
      { value: 'slim', label: 'Slimme volgorde', compare: smartRelatieCompare(contactMoments, taken) },
      { value: 'bedrijf_az', label: 'Bedrijfsnaam A-Z', compare: byString<Relatie>(r => r.bedrijfsnaam, 'asc') },
      { value: 'contact_az', label: 'Contactpersoon A-Z', compare: byString<Relatie>(r => r.contactpersoon, 'asc') },
      { value: 'lc_nieuw', label: 'Laatste contact nieuwste eerst', compare: byDate<Relatie>(lc, 'desc') },
      { value: 'lc_oud', label: 'Laatste contact oudste eerst', compare: byDate<Relatie>(lc, 'asc') },
      { value: 'volgende_actie', label: 'Volgende actie eerst', compare: combine(byDate<Relatie>(va, 'asc'), byString<Relatie>(r => r.bedrijfsnaam)) },
      { value: 'nieuwste', label: 'Nieuwste relaties eerst', compare: byDate<Relatie>(r => r.createdAt, 'desc') },
      { value: 'warmste', label: 'Warmste relaties eerst', compare: combine((a, b) => getLeadWarmteRank(a.leadStatus) - getLeadWarmteRank(b.leadStatus), byString<Relatie>(r => r.bedrijfsnaam)) },
      { value: 'geen_contact', label: 'Geen recent contact eerst', compare: combine(byDate<Relatie>(lc, 'asc'), byString<Relatie>(r => r.bedrijfsnaam)) },
    ];
  }, [contactMoments, taken]);

  const [sortValue, setSortValue] = useSortPreference('relaties', 'slim', sortOptions.map(o => o.value));
  const activeSort = sortOptions.find(o => o.value === sortValue) ?? sortOptions[0];

  const contactNaamIndex=useMemo(()=>maakContactNaamIndex(contactpersonen),[contactpersonen]);
  const filtered = useMemo(() => {
    const list = relaties.filter(r => {
      const matchZoek = matchRelatieZoekterm(r,zoek,contactNaamIndex);
      const matchStatus = !statusFilter || r.leadStatus === statusFilter;
      const matchProfiel = matchRelatieProfiel(r,profielFilter);
      return matchZoek && matchStatus && matchProfiel;
    });
    return [...list].sort(activeSort.compare);
  }, [relaties, zoek, contactNaamIndex, statusFilter, profielFilter, activeSort]);

  useEffect(() => {
    saveListContext('relaties', filtered.map(r => r.id));
  }, [filtered]);

  const paginaInfo=berekenRelatiePagina(filtered.length,pagina,25);
  const zichtbareRelaties=useMemo(()=>
    filtered.slice(paginaInfo.startIndex,paginaInfo.eindeIndex),
    [filtered,paginaInfo.startIndex,paginaInfo.eindeIndex]);

  const gaNaarPagina=(nieuw:number)=>{
    setPagina(nieuw);
    lijstBegin.current?.scrollIntoView?.({behavior:'smooth',block:'start'});
  };
  const paginaNavigatie=filtered.length>0&&(
    <nav aria-label="Pagina's relaties" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
      <span className="text-xs text-muted-foreground tabular-nums">
        {paginaInfo.beginNummer}–{paginaInfo.eindeIndex} van {filtered.length} relaties · pagina {paginaInfo.pagina} van {paginaInfo.aantal}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" disabled={paginaInfo.pagina<=1}
          onClick={()=>gaNaarPagina(1)} aria-label="Eerste pagina"
          className="inline-flex h-9 items-center rounded-md border border-border px-2 disabled:opacity-35 hover:bg-muted">
          <ChevronsLeft className="h-4 w-4"/>
        </button>
        <button type="button" disabled={paginaInfo.pagina<=1}
          onClick={()=>gaNaarPagina(Math.max(1,paginaInfo.pagina-1))}
          aria-label="Vorige pagina"
          className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-2 text-xs disabled:opacity-35 hover:bg-muted">
          <ChevronLeft className="h-4 w-4"/> <span className="hidden sm:inline">Vorige</span>
        </button>
        {paginaInfo.nummers.map(p=>(
          <button key={p} type="button" aria-label={`Ga naar pagina ${p}`}
            aria-current={p===paginaInfo.pagina?'page':undefined}
            onClick={()=>gaNaarPagina(p)}
            className={`h-9 min-w-9 rounded-md border px-2 text-xs font-medium ${p===paginaInfo.pagina
              ?'border-accent bg-accent text-accent-foreground'
              :'border-border hover:bg-muted'}`}>
            {p}
          </button>
        ))}
        <button type="button" disabled={paginaInfo.pagina>=paginaInfo.aantal}
          onClick={()=>gaNaarPagina(Math.min(paginaInfo.aantal,paginaInfo.pagina+1))}
          aria-label="Volgende pagina"
          className="inline-flex h-9 items-center gap-1 rounded-md border border-border px-2 text-xs disabled:opacity-35 hover:bg-muted">
          <span className="hidden sm:inline">Volgende</span> <ChevronRight className="h-4 w-4"/>
        </button>
        <button type="button" disabled={paginaInfo.pagina>=paginaInfo.aantal}
          onClick={()=>gaNaarPagina(paginaInfo.aantal)} aria-label="Laatste pagina"
          className="inline-flex h-9 items-center rounded-md border border-border px-2 disabled:opacity-35 hover:bg-muted">
          <ChevronsRight className="h-4 w-4"/>
        </button>
      </div>
    </nav>
  );

  const relatieReturnState = maakCrmReturnState('/relaties', 'Relaties', 'relaties-lijst');

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Relaties"
        subtitle={`${relaties.length} relaties`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={()=>setPersonenOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-border rounded-md hover:bg-muted"><Users className="h-4 w-4"/>Personen</button>
            <button onClick={() => setHerstelOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-destructive/40 text-destructive rounded-md hover:bg-destructive/5 transition-colors">
              Foutieve import herstellen
            </button>
            <button onClick={() => setBulkOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-border text-foreground rounded-md hover:bg-muted transition-colors">
              <Upload className="h-4 w-4" /> Meerdere toevoegen
            </button>
            <button onClick={()=>setFormOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-border text-foreground rounded-md hover:bg-muted transition-colors">
              <Plus className="h-4 w-4" /> Uitgebreid toevoegen
            </button>
            <button onClick={()=>setQuickOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm">
              <Plus className="h-4 w-4" /> Snel toevoegen
            </button>
          </div>
        }
      />

      {personenOpen&&<PersoonsregisterDialog open={personenOpen} onOpenChange={setPersonenOpen}/>}
      <WebsiteInvesteringsprofielenInbox />

      <ClassificatieReviewPanel relaties={relaties} zoekprofielen={zoekprofielen}
        pipelineKandidaten={pipelineKandidaten} contactMoments={contactMoments}
        contactpersonen={contactpersonen} objecten={objecten}/>
      <MatchingImpactPanel objecten={objecten} relaties={relaties} zoekprofielen={zoekprofielen}
        pipelineKandidaten={pipelineKandidaten} contactpersonen={contactpersonen}/>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Zoek op naam, bedrijf of handelsnaam..." className="pl-9 h-10" value={zoek} onChange={e => {setZoek(e.target.value);setPagina(1);}} />
        </div>
        <div className="flex gap-2.5">
          <select className="flex-1 sm:flex-none h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground" value={statusFilter} onChange={e => {setStatusFilter(e.target.value as LeadStatus | '');setPagina(1);}}>
            <option value="">Alle statussen</option>
            <option value="koud">Koud</option>
            <option value="lauw">Lauw</option>
            <option value="warm">Warm</option>
            <option value="actief">Actief</option>
          </select>
          <select aria-label="Filter partijprofiel"
            className="flex-1 sm:flex-none h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground"
            value={profielFilter}
            onChange={e=>{setProfielFilter(normaalProfielFilter(e.target.value));setPagina(1);}}>
            <option value="">Alle partijprofielen</option>
            <option value="zonder_profiel">Nog niet geclassificeerd</option>
            <optgroup label="Partijprofiel">
              {PARTIJPROFIELEN.map(p=><option key={p.value} value={`profiel:${p.value}`}>{p.label}</option>)}
            </optgroup>
            <optgroup label="Historische hoofdindeling (tijdelijk)">
              {HISTORISCHE_HOOFDTYPEN.map(t=><option key={t} value={`legacy:${t}`}>Historisch: {t}</option>)}
            </optgroup>
          </select>
        </div>
        <div className="sm:ml-auto">
          <SortDropdown options={sortOptions} value={sortValue} onChange={v=>{setSortValue(v);setPagina(1);}} />
        </div>
      </div>

      <div ref={lijstBegin} className="scroll-mt-24" />
      {filtered.length>0&&paginaNavigatie}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="Geen relaties gevonden"
          description="Pas je filters of zoekopdracht aan, of voeg een nieuwe relatie toe."
          action={
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4" /> Nieuwe relatie
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {zichtbareRelaties.map(r => (
              <Link
                key={r.id}
                to={`/relaties/${r.id}`}
                state={relatieReturnState}
                className="section-card block p-4 active:bg-muted/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <RelatieNaamDisplay relatie={r} />
                    <p className="text-xs text-muted-foreground mt-0.5 truncate"><span title={`Historisch hoofdtype: ${r.type}`}>{relatieProfielLabel(r)}</span></p>
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      <PropertyTypeBadges
                        ids={r.propertyTypeIds}
                        fallbackAssetClasses={r.assetClasses}
                        max={2}
                        variant="compact"
                        showEmpty={false}
                      />
                      <SubtypeBadges ids={r.propertySubtypeIds} max={2} variant="compact" showEmpty={false} />
                      <DealtypeBadges ids={r.dealTypeIds} max={2} variant="compact" showEmpty={false} />
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 truncate">
                      {r.regio.length > 0 ? r.regio.join(', ') : '—'}
                      {(() => { const d = getLaatsteContactDatum(r.id, contactMoments); return d ? ` · laatst ${formatDate(d)}` : ''; })()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <LeadStatusBadge status={r.leadStatus} />
                    <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block section-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-5 py-3 field-label">Bedrijf</th>
                    <th className="text-left px-5 py-3 field-label">Partijprofiel</th>
                    <th className="text-left px-5 py-3 field-label hidden lg:table-cell">Vastgoedvoorkeur</th>
                    <th className="text-left px-5 py-3 field-label hidden lg:table-cell">Laatste contact</th>
                    <th className="text-left px-5 py-3 field-label">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {zichtbareRelaties.map(r => (
                    <tr
                      key={r.id}
                      onClick={() => navigate(`/relaties/${r.id}`, { state: relatieReturnState })}
                      className="group hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-3.5">
                        <RelatieNaamDisplay relatie={r} />
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground" title={`Historisch hoofdtype: ${r.type}`}>{relatieProfielLabel(r)}</td>
                      <td className="px-5 py-3.5 hidden lg:table-cell">
                        <div className="flex flex-wrap gap-1 max-w-[260px]">
                          <PropertyTypeBadges
                            ids={r.propertyTypeIds}
                            fallbackAssetClasses={r.assetClasses}
                            max={2}
                            variant="compact"
                            showEmpty={false}
                          />
                          <SubtypeBadges ids={r.propertySubtypeIds} max={1} variant="compact" showEmpty={false} />
                          <DealtypeBadges ids={r.dealTypeIds} max={1} variant="compact" showEmpty={false} />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 hidden lg:table-cell text-muted-foreground tabular-nums">{(() => { const d = getLaatsteContactDatum(r.id, contactMoments); return d ? formatDate(d) : <span className="italic text-muted-foreground/70">geen</span>; })()}</td>
                      <td className="px-5 py-3.5"><LeadStatusBadge status={r.leadStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {filtered.length>0&&paginaInfo.aantal>1&&paginaNavigatie}

      <QuickCreateRelationDialog
        open={quickOpen}
        onOpenChange={setQuickOpen}
        context="algemeen"
        showSaveNext
        onCreated={relatie=>navigate(`/relaties/${relatie.id}`,{state:relatieReturnState})}
      />
      <RelatieFormDialog open={formOpen} onOpenChange={setFormOpen} />
      <BulkRelatieImportDialog open={bulkOpen} onOpenChange={setBulkOpen} />
      <RelatieHerstelImportDialog open={herstelOpen} onOpenChange={setHerstelOpen} />
    </div>
  );
}
