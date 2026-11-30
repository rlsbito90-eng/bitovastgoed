import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { useEffect, useMemo, useState } from 'react';
import { saveListContext } from '@/lib/listNavigation';
import { Link, useNavigate } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { formatCurrency, formatDate } from '@/data/mock-data';
import { ObjectStatusBadge } from '@/components/StatusBadges';
import { Input } from '@/components/ui/input';
import { Search, Plus, ChevronRight, Archive, RotateCcw, Building2, AlertTriangle } from 'lucide-react';
import EmptyState from '@/components/ui/empty-state';
import { toast } from 'sonner';
import type { ObjectStatus, ObjectVastgoed } from '@/data/mock-data';
import ObjectQuickCreateDialog from '@/components/forms/ObjectQuickCreateDialog';
import PageHeader from '@/components/PageHeader';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { PropertyTypeBadge } from '@/components/TaxonomieBadges';
import TrajectoryStageBadge from '@/components/pipeline/TrajectoryStageBadge';
import { getTrajectoryStage } from '@/lib/lifecycle/trajectory';
import { useUnifiedFeeReporting } from '@/hooks/useUnifiedFeeReporting';
import { useBiedingen } from '@/hooks/useBiedingen';
import { supabase } from '@/integrations/supabase/client';
import type { Bieding } from '@/lib/biedingen/types';
import SortDropdown from '@/components/SortDropdown';
import { useSortPreference } from '@/hooks/useSortPreference';
import { byDate, byNumber, byString, combine } from '@/lib/sorting/comparators';
import { smartObjectCompare } from '@/lib/sorting/urgency';
import type { SortOption } from '@/lib/sorting/types';
import { objectMatchesCrmSearch } from '@/lib/objecten/crmObjectnummer';
import { getObjectIntegriteitVoorObject } from '@/lib/objecten/objectIntegriteit';
import { maakCrmReturnState } from '@/lib/crmReturnContext';
import {
  loadObjectenViewState, saveObjectenViewState, type ObjectenArchiefView,
} from '@/lib/objectenViewState';

const decimal = (n: number) => n.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (n: number) => n.toLocaleString('nl-NL', { maximumFractionDigits: 2 }) + '%';
const positive = (n?: number | null): n is number => n != null && Number.isFinite(n) && n > 0;
const bar = (o: ObjectVastgoed) => positive(o.vraagprijs) && positive(o.huurinkomsten) ? o.huurinkomsten / o.vraagprijs * 100 : undefined;
const factor = (o: ObjectVastgoed) => positive(o.vraagprijs) && positive(o.huurinkomsten) ? o.vraagprijs / o.huurinkomsten : undefined;

function Priority({ value }: { value?: CommercielePrioriteit }) {
  const p = effectieveCommercielePrioriteit(value);
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium">
    <span aria-hidden="true" className={`h-2 w-2 rounded-full shrink-0 ${p === 'hoog' ? 'bg-amber-500' : p === 'laag' ? 'bg-muted-foreground/40' : 'bg-muted-foreground'}`} />
    <span className={p === 'hoog' ? 'text-foreground' : 'text-muted-foreground'}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</span>
  </span>;
}
type FeeDisplay = { amount?: number; percentage?: number; basis: string };
function Fee({ fee }: { fee?: FeeDisplay }) {
  if (!fee) return <span className="text-muted-foreground">—</span>;
  return <div title={fee.basis} className="leading-snug">
    <span className="font-medium font-mono-data whitespace-nowrap">{fee.amount != null ? formatCurrency(fee.amount) : fee.percentage != null ? pct(fee.percentage) : '—'}</span>
    <p className="text-[11px] text-muted-foreground mt-0.5">{fee.amount != null && fee.percentage != null ? pct(fee.percentage) + ' · ' : ''}{fee.basis}</p>
  </div>;
}
// Do not revive an older bid after the latest buyer offer was withdrawn or rejected.
function relevantOffer(items: Bieding[], today: string): Bieding | undefined {
  const latest = new Map<string, Bieding>();
  for (const b of [...items].sort((a,b) => b.bieddatum.localeCompare(a.bieddatum) || b.createdAt.localeCompare(a.createdAt))) {
    if (b.richting === 'van_koper' && b.status !== 'concept' && !latest.has(b.relatieId)) latest.set(b.relatieId,b);
  }
  return [...latest.values()].filter(b => positive(b.bedrag) && b.currency === 'EUR' &&
    (b.status === 'geaccepteerd' || (['ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd'].includes(b.status) && (!b.geldigTot || b.geldigTot.slice(0,10) >= today))))
    .sort((a,b) => Number(b.status === 'geaccepteerd') - Number(a.status === 'geaccepteerd') ||
      Number(b.isBestOffer) - Number(a.isBestOffer) || (b.bedrag ?? 0) - (a.bedrag ?? 0))[0];
}
export default function ObjectenPage() {
  const navigate = useNavigate();
  const { objecten, unarchiveObject, pipelineKandidaten, deals, pipelineStages, getDefaultObjectPipeline } = useDataStore();
  const pipelineId = getDefaultObjectPipeline()?.id;
  const stages = useMemo(() => pipelineStages.filter(s => s.pipelineId === pipelineId), [pipelineStages,pipelineId]);
  const { rows: feeRows, loading: feeLoading, error: feeError } = useUnifiedFeeReporting();
  const { items: offers, loading: offersLoading, error: offersError } = useBiedingen({ all: true });
  const [percentages, setPercentages] = useState<Map<string,number>>(new Map());
  const [percentError, setPercentError] = useState(false);
  const [percentLoading, setPercentLoading] = useState(true);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data,error } = await (supabase as any).from('objecten').select('id, verwachte_fee_pct').not('verwachte_fee_pct','is',null);
        if (error) throw error;
        if (active) setPercentages(new Map<string,number>((data ?? []).map((row:any) => [row.id,Number(row.verwachte_fee_pct)])));
      } catch {
        if (active) setPercentError(true);
      } finally {
        if (active) setPercentLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);
  const fees = useMemo(() => {
    const rows = new Map(feeRows.map(row => [row.objectId,row]));
    const dealsById = new Map(deals.map(d => [d.id,d]));
    const byObject = new Map<string,Bieding[]>();
    const rejected = new Set(pipelineKandidaten.filter(k => k.pipelineFase === 'afgevallen').map(k => k.objectId + ':' + k.relatieId));
    for (const b of offers) {
      if (rejected.has(b.objectId + ':' + b.relatieId) && b.status !== 'geaccepteerd') continue;
      const list = byObject.get(b.objectId) ?? [];
      list.push(b); byObject.set(b.objectId,list);
    }
    const today = new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Amsterdam'});
    const result = new Map<string,FeeDisplay>();
    for (const o of objecten) {
      const row = rows.get(o.id);
      if (feeLoading || feeError || !row) continue;
      if (row.feeSource === 'deal') {
        result.set(o.id,{amount:row.dealFeeReference,percentage:row.dealId ? dealsById.get(row.dealId)?.commissiePct : undefined,basis:row.realizedAt ? 'Gerealiseerd' : 'Dealfee'});
        continue;
      }
      if (percentLoading || percentError || offersLoading || offersError) {
        if (row.objectForecastFeeReference != null) result.set(o.id,{amount:row.objectForecastFeeReference,basis:'Opgeslagen prognose'});
        continue;
      }
      const percentage = percentages.get(o.id);
      const bid = o.isArchived ? undefined : relevantOffer(byObject.get(o.id) ?? [],today);
      const base = bid?.bedrag ?? o.vraagprijs;
      if (!o.isArchived && percentage != null && Number.isFinite(percentage) && percentage >= 0 && positive(base)) {
        result.set(o.id,{amount:Math.round(base*percentage/100),percentage,basis:bid ? 'Bod ' + formatCurrency(base) : 'Vraagprijs'});
      } else if (row.objectForecastFeeReference != null || percentage != null) {
        result.set(o.id,{amount:row.objectForecastFeeReference,percentage,basis:o.isArchived ? 'Historische prognose' : percentage == null ? 'Vaste/prognosefee' : 'Opgeslagen prognose'});
      }
    }
    return result;
  },[objecten,feeRows,feeLoading,feeError,deals,offers,offersLoading,offersError,pipelineKandidaten,percentages,percentLoading,percentError]);
  const { propertyTypes, propertySubtypes, dealTypes, subtypesForType } = usePropertyTaxonomie();
  const initialView = useMemo(() => loadObjectenViewState(), []);
  const [zoek, setZoek] = useState(initialView.zoek);
  const [typeFilter, setTypeFilter] = useState<string>(initialView.typeFilter);
  const [subtypeFilter, setSubtypeFilter] = useState<string>(initialView.subtypeFilter);
  const [dealtypeFilter, setDealtypeFilter] = useState<string>(initialView.dealtypeFilter);
  const [statusFilter, setStatusFilter] = useState<ObjectStatus | ''>(initialView.statusFilter);
  const [archiefView, setArchiefView] = useState<ObjectenArchiefView>(initialView.archiefView);
  const [formOpen, setFormOpen] = useState(false);
  const [prioriteitFilter, setPrioriteitFilter] = useState<CommercielePrioriteit | ''>(initialView.prioriteitFilter ?? '');

  useEffect(() => {
    saveObjectenViewState({
      zoek, typeFilter, subtypeFilter, dealtypeFilter, statusFilter, archiefView, prioriteitFilter,
    });
  }, [zoek, typeFilter, subtypeFilter, dealtypeFilter, statusFilter, archiefView, prioriteitFilter]);

  const aantalArchief = objecten.filter(o => o.isArchived).length;
  const aantalActief = objecten.length - aantalArchief;

  const kandidatenPerObject = useMemo(() => {
    const m = new Map<string, number>();
    for (const k of pipelineKandidaten) m.set(k.objectId, (m.get(k.objectId) ?? 0) + 1);
    return m;
  }, [pipelineKandidaten]);

  const sortOptions = useMemo<SortOption<ObjectVastgoed>[]>(() => [
    { value: 'slim', label: 'Slimme volgorde', compare: smartObjectCompare(kandidatenPerObject) },
    { value: 'prioriteit', label: 'Commerciële prioriteit', compare: (a,b) => vergelijkCommercielePrioriteit(a.commercielePrioriteit,b.commercielePrioriteit) || smartObjectCompare(kandidatenPerObject)(a,b) },
    { value: 'nieuwste', label: 'Nieuwste eerst', compare: byDate<ObjectVastgoed>(o => o.datumToegevoegd, 'desc') },
    { value: 'gewijzigd', label: 'Laatst gewijzigd', compare: byDate<ObjectVastgoed>(o => (o as any).updatedAt ?? o.datumToegevoegd, 'desc') },
    { value: 'prijs_hl', label: 'Vraagprijs hoog-laag', compare: byNumber<ObjectVastgoed>(o => o.vraagprijs, 'desc') },
    { value: 'prijs_lh', label: 'Vraagprijs laag-hoog', compare: byNumber<ObjectVastgoed>(o => o.vraagprijs, 'asc') },
    { value: 'bar', label: 'BAR hoog-laag', compare: byNumber<ObjectVastgoed>(bar, 'desc') },
    { value: 'factor', label: 'Factor laag-hoog', compare: byNumber<ObjectVastgoed>(factor, 'asc') },
    { value: 'fee', label: 'Fee hoog-laag', compare: byNumber<ObjectVastgoed>(o => fees.get(o.id)?.amount, 'desc') },
    { value: 'fase', label: 'Trajectfase · verst gevorderd', compare: byNumber<ObjectVastgoed>(o => getTrajectoryStage(o, stages)?.sortOrder, 'desc') },
    { value: 'plaats', label: 'Plaats A-Z', compare: byString<ObjectVastgoed>(o => o.plaats) },
    { value: 'status', label: 'Status', compare: combine(byString<ObjectVastgoed>(o => o.status), byString<ObjectVastgoed>(o => o.titel)) },
    { value: 'type', label: 'Type vastgoed', compare: combine(byString<ObjectVastgoed>(o => propertyTypes.find(p => p.id === o.propertyTypeId)?.name ?? o.type ?? ''), byString<ObjectVastgoed>(o => o.titel)) },
    { value: 'kandidaten', label: 'Aantal kandidaten', compare: byNumber<ObjectVastgoed>(o => kandidatenPerObject.get(o.id) ?? 0, 'desc') },
  ], [kandidatenPerObject, propertyTypes, fees, stages]);

  const [sortValue, setSortValue] = useSortPreference('objecten', 'slim', sortOptions.map(o => o.value));
  const activeSort = sortOptions.find(o => o.value === sortValue) ?? sortOptions[0];

  const filtered = useMemo(() => {
    const list = objecten.filter(o => {
      if (archiefView === 'actief' && o.isArchived) return false;
      if (archiefView === 'archief' && !o.isArchived) return false;
      const matchZoek = objectMatchesCrmSearch(o, zoek);
      const matchType = !typeFilter || o.propertyTypeId === typeFilter;
      const matchSub = !subtypeFilter || (o.propertySubtypeIds ?? []).includes(subtypeFilter);
      const matchDeal = !dealtypeFilter || (o.dealTypeIds ?? []).includes(dealtypeFilter);
      const matchStatus = !statusFilter || o.status === statusFilter;
      return matchZoek && matchType && matchSub && matchDeal && matchStatus && (!prioriteitFilter || effectieveCommercielePrioriteit(o.commercielePrioriteit) === prioriteitFilter);
    });
    return [...list].sort(activeSort.compare);
  }, [objecten, zoek, typeFilter, subtypeFilter, dealtypeFilter, statusFilter, archiefView, activeSort, prioriteitFilter]);

  useEffect(() => {
    saveListContext('objecten', filtered.map(o => o.id));
  }, [filtered]);

  const beschikbareSubs = typeFilter ? subtypesForType(typeFilter) : propertySubtypes;

  const handleHerstel = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await unarchiveObject(id);
      toast.success('Object teruggezet naar Actief');
    } catch (err: any) {
      toast.error(`Herstellen mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  const tabs: { key: ObjectenArchiefView; label: string; count: number }[] = [
    { key: 'actief', label: 'Actief', count: aantalActief },
    { key: 'archief', label: 'Archief', count: aantalArchief },
    { key: 'alles', label: 'Alles', count: objecten.length },
  ];

  const isArchiefView = archiefView === 'archief';
  const objectReturnState = maakCrmReturnState('/objecten', 'Objecten', 'objecten-lijst');

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Objecten"
        subtitle={`${aantalActief} actief · ${aantalArchief} gearchiveerd`}
        actions={
          <button onClick={() => setFormOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm">
            <Plus className="h-4 w-4" /> Nieuw object
          </button>
        }
      />

      <div className="flex gap-1 border-b border-border">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setArchiefView(t.key)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              archiefView === t.key
                ? 'border-accent text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label} <span className="text-xs text-muted-foreground">({t.count})</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
        <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Zoek op naam, plaats of object-ID..." className="pl-9 h-10" value={zoek} onChange={e => setZoek(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5">
          <select
            className="flex-1 sm:flex-none min-w-0 h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground"
            value={typeFilter}
            onChange={e => { setTypeFilter(e.target.value); setSubtypeFilter(''); }}
          >
            <option value="">Alle typen vastgoed</option>
            {propertyTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select
            className="flex-1 sm:flex-none min-w-0 h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground"
            value={subtypeFilter}
            onChange={e => setSubtypeFilter(e.target.value)}
            disabled={beschikbareSubs.length === 0}
          >
            <option value="">Alle subcategorieën</option>
            {beschikbareSubs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select
            className="flex-1 sm:flex-none min-w-0 h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground"
            value={dealtypeFilter}
            onChange={e => setDealtypeFilter(e.target.value)}
          >
            <option value="">Alle dealtypes</option>
            {dealTypes.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select className="flex-1 sm:flex-none min-w-0 h-10 px-3 rounded-md border border-input bg-card text-sm text-foreground" value={statusFilter} onChange={e => setStatusFilter(e.target.value as ObjectStatus | '')}>
            <option value="">Alle statussen</option>
            <option value="te_beoordelen">Te beoordelen</option>
            <option value="beschikbaar">Beschikbaar</option>
            <option value="on_hold">On hold</option>
            <option value="onder_optie">Onder optie</option>
            <option value="verkocht">Verkocht</option>
            <option value="ingetrokken">Ingetrokken</option>
            <option value="afgevallen">Afgevallen</option>
          </select>
        </div>
        <div className="sm:ml-auto">
          <select aria-label="Filter commerciële prioriteit" className="h-10 max-w-full px-2 rounded-md border border-input bg-card text-sm mr-2" value={prioriteitFilter} onChange={e=>setPrioriteitFilter(e.target.value as CommercielePrioriteit | '')}>
            <option value="">Alle prioriteiten</option>
            {COMMERCIELE_PRIORITEITEN.map(p=><option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
          </select>
          <SortDropdown options={sortOptions} value={sortValue} onChange={setSortValue} />
        </div>
      </div>

      {(Boolean(feeError) || offersError || percentError) && <p role="status" className="text-xs text-muted-foreground">Feegegevens deels niet beschikbaar; getoonde opgeslagen prognoses zijn niet herberekend.</p>}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title="Geen objecten gevonden"
          description="Pas je filters of zoekopdracht aan, of voeg een nieuw object toe om te beginnen."
          action={
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm"
            >
              <Plus className="h-4 w-4" /> Nieuw object
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {filtered.map(obj => {
              const integriteit = getObjectIntegriteitVoorObject(obj);
              const rendement = bar(obj);
              const huurFactor = factor(obj);
              return (
                <Link
                  key={obj.id}
                  to={`/objecten/${obj.id}`}
                  state={objectReturnState}
                  className="section-card block p-3.5 active:bg-muted/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-foreground text-sm leading-snug min-w-0 flex-1 break-words">
                      {obj.titel}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <ObjectStatusBadge status={obj.status} />
                      <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    {obj.crmObjectnummer && <p className="text-[11px] text-muted-foreground font-mono-data">{obj.crmObjectnummer}</p>}
                    {integriteit.heeftWaarschuwing && (
                      <span title={integriteit.label} aria-label={integriteit.label} className="inline-flex text-amber-500/75">
                        <AlertTriangle className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {[obj.plaats, obj.provincie].filter(Boolean).join(', ')}
                  </p>
                  {obj.isArchived && (
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Archive className="h-3 w-3" /> {obj.archivedReason ?? 'Gearchiveerd'}
                        {obj.archivedAt && <span>· {formatDate(obj.archivedAt)}</span>}
                      </span>
                      <button onClick={(e) => handleHerstel(obj.id, e)} className="inline-flex items-center gap-1 text-accent hover:underline">
                        <RotateCcw className="h-3 w-3" /> Terugzetten
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1 mt-2">
                    <PropertyTypeBadge id={obj.propertyTypeId} fallbackAssetClass={obj.type} variant="compact" showEmpty={false} />
                    <Priority value={obj.commercielePrioriteit} />
                    <TrajectoryStageBadge objectId={obj.id} fallback="—" />
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-2 pt-2 border-t border-border/60">
                    <span className="text-sm text-foreground font-mono-data truncate">
                      {formatCurrency(obj.vraagprijs)}
                    </span>
                    <div className="text-right text-xs font-mono-data">
                      <p>BAR {rendement != null ? decimal(rendement) + '%' : '—'}</p>
                      <p className="text-muted-foreground">Factor {huurFactor != null ? decimal(huurFactor) + '×' : '—'}</p>
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-2 mt-2 text-xs">
                    <span className="text-muted-foreground">Fee</span>
                    <Fee fee={fees.get(obj.id)} />
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block section-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-5 py-3 field-label">Object</th>
                    <th className="text-right px-3 py-3 field-label whitespace-nowrap">Vraagprijs</th>
                    <th className="text-right px-3 py-3 field-label">BAR</th>
                    <th className="text-right px-3 py-3 field-label">Factor</th>
                    <th className="text-left px-3 py-3 field-label">Fee</th>
                    <th className="text-left px-3 py-3 field-label">Trajectfase</th>
                    <th className="text-left px-3 py-3 field-label">Status</th>
                    <th className="text-left px-3 py-3 field-label">Prioriteit</th>
                    {isArchiefView && <th className="text-left px-5 py-3 field-label">Archief</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map(obj => {
                    const integriteit = getObjectIntegriteitVoorObject(obj);
                    const rendement = bar(obj);
              const huurFactor = factor(obj);
                    return (
                      <tr
                        key={obj.id}
                        onClick={() => navigate(`/objecten/${obj.id}`, { state: objectReturnState })}
                        className="group hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-foreground group-hover:text-primary transition-colors">{obj.titel}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {obj.crmObjectnummer && <span className="font-mono-data">{obj.crmObjectnummer}</span>}
                            {integriteit.heeftWaarschuwing && (
                              <span title={integriteit.label} aria-label={integriteit.label} className="inline-flex ml-1 text-amber-500/75 align-middle">
                                <AlertTriangle className="h-3 w-3" />
                              </span>
                            )}
                            {obj.crmObjectnummer && (obj.plaats || obj.provincie) && <span> · </span>}
                            {[obj.plaats, obj.provincie].filter(Boolean).join(', ')}
                          </p>
                          <div className="mt-1"><PropertyTypeBadge id={obj.propertyTypeId} fallbackAssetClass={obj.type} variant="compact" showEmpty={false} /></div>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono-data text-foreground whitespace-nowrap">{formatCurrency(obj.vraagprijs)}</td>
                        <td className="px-3 py-3.5 text-right font-mono-data whitespace-nowrap">{rendement != null ? decimal(rendement) + '%' : <span className="text-muted-foreground">—</span>}</td>
                        <td className="px-3 py-3.5 text-right font-mono-data whitespace-nowrap">{huurFactor != null ? decimal(huurFactor) + '×' : <span className="text-muted-foreground">—</span>}</td>
                        <td className="px-3 py-3.5"><Fee fee={fees.get(obj.id)} /></td>
                        <td className="px-3 py-3.5"><TrajectoryStageBadge objectId={obj.id} fallback="—" /></td>
                        <td className="px-3 py-3.5"><ObjectStatusBadge status={obj.status} /></td>
                        <td className="px-3 py-3.5"><Priority value={obj.commercielePrioriteit} /></td>
                        {isArchiefView && (
                          <td className="px-5 py-3.5 text-xs">
                            {obj.isArchived ? (
                              <div className="flex items-center gap-3">
                                <span className="text-muted-foreground">
                                  {obj.archivedReason ?? '—'}
                                  {obj.archivedAt && <span className="ml-1">· {formatDate(obj.archivedAt)}</span>}
                                </span>
                                <button onClick={(e) => handleHerstel(obj.id, e)} className="inline-flex items-center gap-1 text-accent hover:underline">
                                  <RotateCcw className="h-3 w-3" /> Terugzetten
                                </button>
                              </div>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ObjectQuickCreateDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
