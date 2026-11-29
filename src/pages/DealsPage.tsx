import { effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit, COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { useEffect, useMemo, useState } from 'react';
import { saveListContext } from '@/lib/listNavigation';
import { Link, useNavigate } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { formatCurrency, formatDate } from '@/data/mock-data';
import TrajectoryStageBadge from '@/components/pipeline/TrajectoryStageBadge';
import { Input } from '@/components/ui/input';
import { Search, Plus, ChevronRight, Star, Archive, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import type { DealFase, Deal } from '@/data/mock-data';
import DealFormDialog from '@/components/forms/DealFormDialog';
import PageHeader from '@/components/PageHeader';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import GeenActieBadge, { isVerlopen } from '@/components/GeenActieBadge';
import SortDropdown from '@/components/SortDropdown';
import { useSortPreference } from '@/hooks/useSortPreference';
import { byDate, byNumber, byString, combine } from '@/lib/sorting/comparators';
import { getPreferredBidderStage, getTrajectoryProbability, getTrajectoryStage, isConcreteTransactionPosition } from '@/lib/lifecycle/trajectory';
import { getLaatsteContactDatum } from '@/lib/relatieContact';
import type { SortOption } from '@/lib/sorting/types';
import { maakCrmReturnState } from '@/lib/crmReturnContext';
import { loadDealsViewState, saveDealsViewState, type DealsArchiefView } from '@/lib/dealsViewState';

function Sterren({ aantal }: { aantal: number }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={`h-3 w-3 ${i < aantal ? 'fill-accent text-accent' : 'text-muted-foreground/30'}`}
        />
      ))}
    </span>
  );
}

export default function DealsPage() {
  const navigate = useNavigate();
  const { deals, pipelineKandidaten, getRelatieById, getObjectById, contactpersonen, unarchiveDeal, contactMoments, getDefaultObjectPipeline, getStagesVoorPipeline } = useDataStore();
  const initialView = useMemo(() => loadDealsViewState(), []);
  const [zoek, setZoek] = useState(initialView.zoek);
  const [faseFilter] = useState<DealFase | ''>('');
  const [archiefView, setArchiefView] = useState<DealsArchiefView>(initialView.archiefView);
  const [formOpen, setFormOpen] = useState(false);
  const [prioriteitFilter,setPrioriteitFilter]=useState<CommercielePrioriteit | ''>(initialView.prioriteitFilter??'');
  const prioriteitVoorDeal=(d:Deal)=>effectieveCommercielePrioriteit(pipelineKandidaten?.find(k=>k.objectId===d.objectId&&k.relatieId===d.relatieId)?.commercielePrioriteit,getObjectById(d.objectId)?.commercielePrioriteit);
  const defaultPipeline = getDefaultObjectPipeline();
  const pipelineStages = defaultPipeline ? getStagesVoorPipeline(defaultPipeline.id) : [];
  const preferredBidderStage = getPreferredBidderStage(pipelineStages);
  const stageForDeal = (deal: Deal) => getTrajectoryStage(getObjectById(deal.objectId), pipelineStages);
  const stageOrderForDeal = (deal: Deal) => stageForDeal(deal)?.sortOrder ?? 0;
  const weightedFeeForDeal = (deal: Deal) => (deal.commissieBedrag ?? 0) * getTrajectoryProbability(stageForDeal(deal));
  const concreteForDeal = (deal: Deal) => isConcreteTransactionPosition(stageForDeal(deal), preferredBidderStage);

  useEffect(() => {
    saveDealsViewState({ zoek, faseFilter, archiefView, prioriteitFilter });
  }, [zoek, faseFilter, archiefView,prioriteitFilter]);

  const aantalArchief = deals.filter(d => d.isArchived).length;
  const aantalLegacy = deals.filter(d => !d.isArchived && !concreteForDeal(d)).length;
  const aantalActief = deals.filter(d => !d.isArchived && concreteForDeal(d)).length;

  const sortOptions = useMemo<SortOption<Deal>[]>(() => {
    const lc = (d: Deal) => getLaatsteContactDatum(d.relatieId, contactMoments);
    const obj = (d: Deal) => getObjectById(d.objectId);
    return [
      { value: 'slim', label: 'Slimme volgorde', compare: combine(byNumber<Deal>(stageOrderForDeal, 'desc'), byDate<Deal>(d => d.datumFollowUp, 'asc')) },
      { value: 'prioriteit', label: 'Commerciële prioriteit', compare: (a,b)=>vergelijkCommercielePrioriteit(prioriteitVoorDeal(a),prioriteitVoorDeal(b)) || stageOrderForDeal(b)-stageOrderForDeal(a) },
      { value: 'volgende_actie', label: 'Volgende actie eerst', compare: combine(byDate<Deal>(d => d.datumFollowUp, 'asc'), byString<Deal>(d => obj(d)?.titel ?? '')) },
      { value: 'lc', label: 'Laatste contact eerst', compare: byDate<Deal>(lc, 'desc') },
      { value: 'dealwaarde', label: 'Dealwaarde hoog-laag', compare: byNumber<Deal>(d => obj(d)?.vraagprijs, 'desc') },
      { value: 'commissie', label: 'Commissie hoog-laag', compare: byNumber<Deal>(d => d.commissieBedrag, 'desc') },
      { value: 'gewogen', label: 'Gewogen commissie hoog-laag', compare: byNumber<Deal>(weightedFeeForDeal, 'desc') },
      { value: 'fase', label: 'Trajectfase', compare: combine(byNumber<Deal>(stageOrderForDeal, 'desc'), byDate<Deal>(d => d.datumFollowUp, 'asc')) },
      { value: 'status', label: 'Status', compare: combine((a, b) => Number(!!a.isArchived) - Number(!!b.isArchived), byNumber<Deal>(stageOrderForDeal, 'desc')) },
      { value: 'gewijzigd', label: 'Laatst gewijzigd', compare: byDate<Deal>(d => (d as any).updatedAt ?? d.datumFollowUp ?? d.datumEersteContact, 'desc') },
      { value: 'nieuwste', label: 'Nieuwste eerst', compare: byDate<Deal>(d => d.datumEersteContact, 'desc') },
    ];
  }, [contactMoments, getObjectById, pipelineStages,pipelineKandidaten]);

  const [sortValue, setSortValue] = useSortPreference('deals', 'slim', sortOptions.map(o => o.value));
  const activeSort = sortOptions.find(o => o.value === sortValue) ?? sortOptions[0];

  const filtered = useMemo(() => {
    const list = deals.filter(d => {
      if (archiefView === 'actief' && (d.isArchived || !concreteForDeal(d))) return false;
      if (archiefView === 'archief' && !d.isArchived) return false;
      const obj = getObjectById(d.objectId);
      const rel = getRelatieById(d.relatieId);
      const matchZoek = !zoek || obj?.titel.toLowerCase().includes(zoek.toLowerCase()) || (rel?.bedrijfsnaam ?? '').toLowerCase().includes(zoek.toLowerCase()) || getRelatieNaamCompact(rel, contactpersonen).toLowerCase().includes(zoek.toLowerCase());
      return matchZoek&&(!prioriteitFilter||prioriteitVoorDeal(d)===prioriteitFilter);
    });
    return [...list].sort(activeSort.compare);
  }, [deals, archiefView, zoek, faseFilter, contactpersonen, getObjectById, getRelatieById, activeSort,prioriteitFilter,pipelineKandidaten]);

  useEffect(() => {
    saveListContext('deals', filtered.map(d => d.id));
  }, [filtered]);

  const handleHerstel = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await unarchiveDeal(id);
      toast.success('Deal teruggezet naar Actief');
    } catch (err: any) {
      toast.error(`Herstellen mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  const tabs: { key: DealsArchiefView; label: string; count: number }[] = [
    { key: 'actief', label: 'Actief', count: aantalActief },
    { key: 'archief', label: 'Archief', count: aantalArchief },
    { key: 'alles', label: 'Alles', count: deals.length },
  ];
  const isArchiefView = archiefView === 'archief';
  const dealReturnState = maakCrmReturnState('/deals', 'Deals', 'deals-lijst');

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Deals"
        subtitle={`${aantalActief} concrete transacties · ${aantalLegacy} legacy · ${aantalArchief} gearchiveerd`}
        actions={
          <button onClick={() => setFormOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-accent text-accent-foreground rounded-md hover:bg-accent/90 transition-colors shadow-sm">
            <Plus className="h-4 w-4" /> Nieuwe deal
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
        <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Zoek op object of relatie..." className="pl-9 h-10" value={zoek} onChange={e => setZoek(e.target.value)} />
        </div>
        <select aria-label="Filter commerciële prioriteit" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={prioriteitFilter} onChange={e=>setPrioriteitFilter(e.target.value as CommercielePrioriteit | '')}>
          <option value="">Alle prioriteiten</option>
          {COMMERCIELE_PRIORITEITEN.map(p=><option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
        </select>
        <div className="sm:ml-auto">
          <SortDropdown options={sortOptions} value={sortValue} onChange={setSortValue} />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="section-card p-12 text-center">
          <p className="text-sm text-muted-foreground">Geen deals gevonden.</p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {filtered.map(deal => {
              const obj = getObjectById(deal.objectId);
              const rel = getRelatieById(deal.relatieId);
              return (
                <Link
                  key={deal.id}
                  to={`/deals/${deal.id}`}
                  state={dealReturnState}
                  className="section-card block p-4 active:bg-muted/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground truncate">{obj?.titel}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{concreteForDeal(deal) ? getRelatieNaamCompact(rel, contactpersonen) : `Legacy partij · ${getRelatieNaamCompact(rel, contactpersonen)}`} · {obj?.plaats}</p>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        <span className="text-xs font-mono-data text-foreground">{formatCurrency(obj?.vraagprijs)}</span>
                        <Sterren aantal={deal.interessegraad} />
                        {!deal.isArchived && !deal.datumFollowUp && <GeenActieBadge />}
                        {!deal.isArchived && isVerlopen(deal.datumFollowUp) && <GeenActieBadge variant="verlopen" date={deal.datumFollowUp} />}
                      </div>
                      {deal.isArchived && (
                        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <Archive className="h-3 w-3" /> {deal.archivedReason ?? 'Gearchiveerd'}
                            {deal.archivedAt && <span>· {formatDate(deal.archivedAt)}</span>}
                          </span>
                          <button onClick={(e) => handleHerstel(deal.id, e)} className="inline-flex items-center gap-1 text-accent hover:underline">
                            <RotateCcw className="h-3 w-3" /> Terugzetten
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <TrajectoryStageBadge objectId={deal.objectId} />
                      {prioriteitVoorDeal(deal)!=='normaal'&&<span className="text-xs text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[prioriteitVoorDeal(deal)]}</span>}
                      {!concreteForDeal(deal) && !deal.isArchived && <span className="text-[10px] font-semibold text-warning border border-warning/30 bg-warning/10 rounded-full px-1.5 py-0.5">Legacy</span>}
                      <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block section-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-5 py-3 field-label">Object</th>
                    <th className="text-left px-5 py-3 field-label">Partij</th>
                    <th className="text-right px-5 py-3 field-label hidden lg:table-cell">Waarde</th>
                    <th className="text-center px-5 py-3 field-label hidden lg:table-cell">Interesse</th>
                    <th className="text-left px-5 py-3 field-label">Trajectfase</th>
                    {isArchiefView && <th className="text-left px-5 py-3 field-label">Archief</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map(deal => {
                    const obj = getObjectById(deal.objectId);
                    const rel = getRelatieById(deal.relatieId);
                    return (
                      <tr
                        key={deal.id}
                        onClick={() => navigate(`/deals/${deal.id}`, { state: dealReturnState })}
                        className="group hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-foreground group-hover:text-primary transition-colors">{obj?.titel}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{obj?.plaats}</p>
                        </td>
                        <td className="px-5 py-3.5 text-foreground truncate max-w-[200px]">{concreteForDeal(deal) ? getRelatieNaamCompact(rel, contactpersonen) : <>Legacy · {getRelatieNaamCompact(rel, contactpersonen)}</>}</td>
                        <td className="px-5 py-3.5 text-right hidden lg:table-cell font-mono-data text-foreground">{formatCurrency(obj?.vraagprijs)}</td>
                        <td className="px-5 py-3.5 text-center hidden lg:table-cell">
                          <Sterren aantal={deal.interessegraad} />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <TrajectoryStageBadge objectId={deal.objectId} />
                      {prioriteitVoorDeal(deal)!=='normaal'&&<span className="text-xs text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[prioriteitVoorDeal(deal)]}</span>}
                      {!concreteForDeal(deal) && !deal.isArchived && <span className="text-[10px] font-semibold text-warning border border-warning/30 bg-warning/10 rounded-full px-1.5 py-0.5">Legacy</span>}
                            {!deal.isArchived && !deal.datumFollowUp && <GeenActieBadge />}
                            {!deal.isArchived && isVerlopen(deal.datumFollowUp) && <GeenActieBadge variant="verlopen" date={deal.datumFollowUp} />}
                          </div>
                        </td>
                        {isArchiefView && (
                          <td className="px-5 py-3.5 text-xs">
                            {deal.isArchived ? (
                              <div className="flex items-center gap-3">
                                <span className="text-muted-foreground">
                                  {deal.archivedReason ?? '—'}
                                  {deal.archivedAt && <span className="ml-1">· {formatDate(deal.archivedAt)}</span>}
                                </span>
                                <button onClick={(e) => handleHerstel(deal.id, e)} className="inline-flex items-center gap-1 text-accent hover:underline">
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

      <DealFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
