import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { usePipelineViewFilter } from '@/hooks/usePipelineViewFilter';
import { pipelineStageBucket,UNASSIGNED_STAGE,visiblePipelineObject } from '@/lib/dashboard/pipelineDrilldown';
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Building2, Users, Calendar, Lock } from 'lucide-react';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { PIPELINE_FASES, type PipelineFase } from '@/data/mock-data';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { nl } from 'date-fns/locale';

const fmtBedrag = (n?: number) =>
  n != null ? new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n) : '';
const fmtDatum = (d?: string) => d ? format(new Date(d), 'd MMM', { locale: nl }) : '';

const FASE_ORDER: Record<PipelineFase, number> =
  PIPELINE_FASES.reduce((acc, f, i) => ({ ...acc, [f.key]: i }), {} as Record<PipelineFase, number>);
const FASE_LABEL_MAP: Record<PipelineFase, string> =
  PIPELINE_FASES.reduce((acc, f) => ({ ...acc, [f.key]: f.label }), {} as Record<PipelineFase, string>);

export default function ObjectPipelineKanban({stageFilter='',onClearStage}:{stageFilter?:string;onClearStage?:()=>void}={}) {
  const navigate = useNavigate();
  const {
    objecten, pipelineKandidaten, getDefaultObjectPipeline, getStagesVoorPipeline,
    setObjectPipelineStage,
  } = useDataStore();
  const { propertyTypes, dealTypes } = usePropertyTaxonomie();

  const pipeline = getDefaultObjectPipeline();
  const stages = pipeline ? getStagesVoorPipeline(pipeline.id) : [];

  const [zoek,setZoek]=usePipelineViewFilter('objects:'+stageFilter,'zoek','');
  const [propertyTypeFilter,setPropertyTypeFilter]=usePipelineViewFilter('objects:'+stageFilter,'propertyTypeFilter','');
  const [dealTypeFilter,setDealTypeFilter]=usePipelineViewFilter('objects:'+stageFilter,'dealTypeFilter','');
  const [statusFilter,setStatusFilter]=usePipelineViewFilter('objects:'+stageFilter,'statusFilter','');
  const [prioriteitFilter,setPrioriteitFilter]=usePipelineViewFilter<CommercielePrioriteit | ''>('objects:'+stageFilter,'prioriteitFilter','');
  const [kandidaatFilter,setKandidaatFilter]=usePipelineViewFilter<'' | 'met' | 'zonder'>('objects:'+stageFilter,'kandidaatFilter','');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    return objecten.filter(o => {
      if (!visiblePipelineObject(o)) return false;
      if(stageFilter && pipelineStageBucket(o.pipelineStageId,stages.filter(s=>!s.isLost).map(s=>s.id))!==stageFilter)return false;
      if (q) {
        const hay = `${o.titel} ${o.plaats} ${o.adres ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (propertyTypeFilter && o.propertyTypeId !== propertyTypeFilter) return false;
      if (dealTypeFilter && !(o.dealTypeIds ?? []).includes(dealTypeFilter)) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (prioriteitFilter && effectieveCommercielePrioriteit(o.commercielePrioriteit)!==prioriteitFilter) return false;
      if (kandidaatFilter) {
        const heeftKandidaten = pipelineKandidaten.some(k => k.objectId === o.id);
        if (kandidaatFilter === 'met' && !heeftKandidaten) return false;
        if (kandidaatFilter === 'zonder' && heeftKandidaten) return false;
      }
      return true;
    });
  }, [objecten, pipelineKandidaten, zoek, propertyTypeFilter, dealTypeFilter, statusFilter, kandidaatFilter, prioriteitFilter]);

  const perStage = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    stages.forEach(s => map.set(s.id, []));
    map.set(UNASSIGNED_STAGE,[]);
    filtered.forEach(o => {
      const sid=pipelineStageBucket(o.pipelineStageId, stages.map(s=>s.id));
      map.get(sid)!.push(o);
    });
    for(const items of map.values()) items.sort((a,b)=>vergelijkCommercielePrioriteit(a.commercielePrioriteit,b.commercielePrioriteit));
    return map;
  }, [filtered, stages]);

  const handleDrop = async (stageId: string) => {
    if (!dragId) return;
    const obj = objecten.find(o => o.id === dragId);
    setDragId(null); setOverStage(null);
    if (!obj || obj.pipelineStageId === stageId) return;
    try {
      await setObjectPipelineStage(dragId, stageId, { manual: true });
      toast.success('Fase bijgewerkt');
    } catch (err: any) {
      toast.error(`Bijwerken mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  if (!pipeline || stages.length === 0) {
    return (
      <div className="section-card p-12 text-center text-sm text-muted-foreground">
        Geen actieve Object Pipeline gevonden.
      </div>
    );
  }

  const columns=[...stages,{id:UNASSIGNED_STAGE,name:"Niet ingedeeld",color:undefined}].filter(s=>!stageFilter||stageFilter===s.id||(stageFilter===UNASSIGNED_STAGE&&stages.some(x=>x.id===s.id&&x.isLost)));
  return (
    <div className="space-y-4">
      {stageFilter&&<div className="flex items-center justify-between gap-2 text-sm"><span>Fase: {stageFilter===UNASSIGNED_STAGE?"Niet ingedeeld":stages.find(s=>s.id===stageFilter)?.name??"Onbekende fase"} · {filtered.length} objecten</span><Button variant="outline" size="sm" onClick={onClearStage}>Alle fasen</Button></div>}
      <div className="section-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2">
        <Input placeholder="Zoek object…" value={zoek} onChange={e => setZoek(e.target.value)} />
        <select aria-label="Filter commerciële prioriteit" className="h-10 px-3 rounded-md border border-input bg-background text-sm" value={prioriteitFilter} onChange={e=>setPrioriteitFilter(e.target.value as CommercielePrioriteit | '')}>
          <option value="">Alle prioriteiten</option>
          {COMMERCIELE_PRIORITEITEN.map(p=><option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
        </select>
        <select className="h-10 px-3 rounded-md border border-input bg-background text-sm" value={propertyTypeFilter} onChange={e => setPropertyTypeFilter(e.target.value)}>
          <option value="">Elk type vastgoed</option>
          {propertyTypes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="h-10 px-3 rounded-md border border-input bg-background text-sm" value={dealTypeFilter} onChange={e => setDealTypeFilter(e.target.value)}>
          <option value="">Elke propositie</option>
          {dealTypes.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="h-10 px-3 rounded-md border border-input bg-background text-sm" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">Elke objectstatus</option>
          <option value="te_beoordelen">Te beoordelen</option>
          <option value="beschikbaar">Beschikbaar</option>
          <option value="on_hold">On hold</option>
          <option value="onder_optie">Onder optie</option>
          <option value="verkocht">Verkocht</option>
          <option value="ingetrokken">Ingetrokken</option>
          <option value="afgevallen">Afgevallen</option>
        </select>
        <select className="h-10 px-3 rounded-md border border-input bg-background text-sm" value={kandidaatFilter} onChange={e => setKandidaatFilter(e.target.value as any)}>
          <option value="">Met of zonder kandidaten</option>
          <option value="met">Alleen met kandidaten</option>
          <option value="zonder">Alleen zonder kandidaten</option>
        </select>
      </div>

      <div data-crm-scroll="object-kanban" className="overflow-x-auto pb-3">
        <div className="flex gap-3 min-w-max">
          {columns.map(s => {
            const items = perStage.get(s.id) ?? [];
            const isOver = overStage === s.id;
            return (
              <div
                key={s.id}
                onDragOver={e => { if(s.id!==UNASSIGNED_STAGE&&!stageFilter){e.preventDefault(); setOverStage(s.id);} }}
                onDragLeave={() => setOverStage(prev => prev === s.id ? null : prev)}
                onDrop={()=>{if(s.id!==UNASSIGNED_STAGE&&!stageFilter)void handleDrop(s.id)}}
                className={`w-72 shrink-0 rounded-lg p-2 flex flex-col transition-colors ${isOver ? 'bg-primary/10 ring-2 ring-primary/40' : 'bg-muted/30'}`}
              >
                <div className="flex items-center justify-between px-1.5 py-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border rounded-full" style={s.color ? { borderColor: s.color, color: s.color } : undefined}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color ?? 'currentColor' }} />
                    {s.name}
                  </span>
                  <span className="text-xs font-mono-data text-muted-foreground">{items.length}</span>
                </div>
                <div className="space-y-2 mt-1 min-h-[40px]">
                  {items.map(o => {
                    const kandidaten = pipelineKandidaten.filter(k => k.objectId === o.id);
                    const actieveKandidaten=kandidaten.filter(k=>k.pipelineFase!=='afgevallen');
                    const hoogste = actieveKandidaten.reduce<PipelineFase | null>((acc, k) =>
                      acc == null || FASE_ORDER[k.pipelineFase] > FASE_ORDER[acc] ? k.pipelineFase : acc, null);
                    const opensteActies = actieveKandidaten.filter(k => k.pipelineFase!=='afgerond'&&!!k.volgendeActie).length;
                    const propType = propertyTypes.find(p => p.id === o.propertyTypeId);
                    const dt = (o.dealTypeIds ?? []).map(id => dealTypes.find(d => d.id === id)?.name).filter(Boolean);

                    return (
                      <div
                        key={o.id}
                        draggable={!stageFilter}
                        onDragStart={() => setDragId(o.id)}
                        onDragEnd={() => { setDragId(null); setOverStage(null); }}
                        onClick={() => navigate(`/objecten/${o.id}`)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/objecten/${o.id}`); } }}
                        className={`bg-background border border-border rounded-md p-2.5 hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer active:cursor-grabbing ${dragId === o.id ? 'opacity-40' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <div className="text-sm font-medium hover:text-primary truncate flex items-center gap-1 min-w-0">
                            <Building2 className="h-3.5 w-3.5 shrink-0 opacity-60" />
                            <span className="truncate">{o.titel}</span>
                          </div>
                          {o.pipelineStageLocked && <Lock className="h-3 w-3 text-muted-foreground shrink-0" aria-label="Handmatig vastgezet" />}
                        </div>
                        {o.plaats && <p className="text-[11px] text-muted-foreground mb-1.5 ml-5 truncate">{o.plaats}</p>}
                        <div className="flex flex-wrap items-center gap-1 mb-1.5">
                          {effectieveCommercielePrioriteit(o.commercielePrioriteit)!=="normaal"&&<span className="text-[10px] text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[effectieveCommercielePrioriteit(o.commercielePrioriteit)]}</span>}
                          {propType && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{propType.name}</span>}
                          {dt.slice(0, 2).map((n, i) => <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-accent/10 text-accent">{n}</span>)}
                        </div>
                        {o.vraagprijs != null && (
                          <div className="text-[11px] font-mono-data text-foreground mb-1">Vraagprijs: {fmtBedrag(o.vraagprijs)}</div>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {kandidaten.length}
                            {opensteActies > 0 && <span className="text-warning">· {opensteActies} actie{opensteActies === 1 ? '' : 's'}</span>}
                          </span>
                          {hoogste && (
                            <span className="truncate max-w-[110px]" title={FASE_LABEL_MAP[hoogste]}>{FASE_LABEL_MAP[hoogste]}</span>
                          )}
                        </div>
                        {o.pipelineUpdatedAt && (
                          <div className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                            <Calendar className="h-3 w-3" /> {fmtDatum(o.pipelineUpdatedAt)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {items.length === 0 && (
                    <div className="text-center text-[11px] text-muted-foreground py-3">Geen objecten</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
