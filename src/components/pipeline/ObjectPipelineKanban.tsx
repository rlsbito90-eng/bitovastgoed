import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import {useIsMobile} from '@/hooks/use-mobile';
import { usePipelineViewFilter } from '@/hooks/usePipelineViewFilter';
import { pipelineStageBucket,UNASSIGNED_STAGE,visiblePipelineObject } from '@/lib/dashboard/pipelineDrilldown';
import { useState, useMemo, useRef } from 'react';
import CrmFilterToolbar, { filterOptions, type CrmFilterField } from '@/components/CrmFilterToolbar';
import PipelineBoardControls, { pipelineViewField, type PipelineViewMode } from '@/components/pipeline/PipelineBoardControls';
import PipelineBoardViewport from '@/components/pipeline/PipelineBoardViewport';
import PipelineLaneScroll from '@/components/pipeline/PipelineLaneScroll';
import { comparePipelineRows, earliestPipelineDate, pipelineSortOptions, type PipelineSort } from '@/lib/dashboard/pipelineSort';
import { useNavigate } from 'react-router-dom';
import {usePipelineFeeReporting} from '@/hooks/usePipelineFeeReporting';
import {projectObjectFees} from '@/lib/pipeline/pipelineV2Finance';
import PipelineObjectFee from './PipelineObjectFee';
import { useDataStore } from '@/hooks/useDataStore';
import { Button } from '@/components/ui/button';
import { Building2, Users, Calendar, Lock } from 'lucide-react';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { OBJECT_STATUS_LABELS, PIPELINE_FASES, type PipelineFase } from '@/data/mock-data';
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
  const mobile=useIsMobile();
  const navigate = useNavigate();
  const {
    objecten, pipelineKandidaten, getDefaultObjectPipeline, getStagesVoorPipeline,
    setObjectPipelineStage, deals=[],dealObjecten=[],loading,aiAttentionSourceReady,
  } = useDataStore();
  const fees=usePipelineFeeReporting();
  const objectFees=projectObjectFees({objects:objecten,deals,links:dealObjecten,fees:fees.rows,complete:!loading&&aiAttentionSourceReady===true&&!fees.loading&&!fees.error});
  const { propertyTypes, dealTypes } = usePropertyTaxonomie();

  const pipeline = getDefaultObjectPipeline();
  const stages = pipeline ? getStagesVoorPipeline(pipeline.id) : [];

  const [zoek,setZoek]=usePipelineViewFilter('objects:'+stageFilter,'zoek','');
  const [propertyTypeFilter,setPropertyTypeFilter]=usePipelineViewFilter('objects:'+stageFilter,'propertyTypeFilter','');
  const [dealTypeFilter,setDealTypeFilter]=usePipelineViewFilter('objects:'+stageFilter,'dealTypeFilter','');
  const [statusFilter,setStatusFilter]=usePipelineViewFilter('objects:'+stageFilter,'statusFilter','');
  const [prioriteitFilter,setPrioriteitFilter]=usePipelineViewFilter<CommercielePrioriteit | ''>('objects:'+stageFilter,'prioriteitFilter','');
  const [kandidaatFilter,setKandidaatFilter]=usePipelineViewFilter<'' | 'met' | 'zonder'>('objects:'+stageFilter,'kandidaatFilter','');
  const [view,setView]=usePipelineViewFilter<PipelineViewMode>('objects','view','kanban');
  const [sort,setSort]=usePipelineViewFilter<PipelineSort>('objects','sort','priority');
  const [hideEmpty,setHideEmpty]=usePipelineViewFilter('objects','hideEmpty',false);
  const boardRef=useRef<HTMLDivElement>(null);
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
  }, [objecten, pipelineKandidaten, zoek, propertyTypeFilter, dealTypeFilter, statusFilter, kandidaatFilter, prioriteitFilter, stageFilter, stages]);

  const perStage = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    stages.forEach(s => map.set(s.id, []));
    map.set(UNASSIGNED_STAGE,[]);
    filtered.forEach(o => {
      const sid=pipelineStageBucket(o.pipelineStageId, stages.map(s=>s.id));
      map.get(sid)!.push(o);
    });
    const nextDates = new Map<string,string|undefined>();
    for (const o of filtered) nextDates.set(o.id, earliestPipelineDate(pipelineKandidaten.filter(k=>k.objectId===o.id && k.pipelineFase!=='afgevallen' && k.pipelineFase!=='afgerond' && k.volgendeActie).map(k=>k.volgendeActieDatum)));
    for(const items of map.values()) items.sort((a,b)=>comparePipelineRows(sort,a,b,{
      priority:o=>o.commercielePrioriteit,created:o=>o.datumToegevoegd,
      action:o=>nextDates.get(o.id),amount:o=>o.vraagprijs,
    }));
    return map;
  }, [filtered, stages, pipelineKandidaten, sort]);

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

  const allColumns=[...stages,{id:UNASSIGNED_STAGE,name:"Niet ingedeeld",color:undefined}].filter(s=>!stageFilter||stageFilter===s.id||(stageFilter===UNASSIGNED_STAGE&&stages.some(x=>x.id===s.id&&x.isLost)));
  const columns=allColumns.filter(s=>stageFilter||!hideEmpty||(perStage.get(s.id)?.length??0)>0);
  const fields: CrmFilterField[] = [
    ...(mobile?[pipelineViewField(view,setView)]:[]),
    { id:'priority',label:'Commerciële prioriteit',value:prioriteitFilter,onChange:v=>setPrioriteitFilter(v as CommercielePrioriteit|''),options:filterOptions(COMMERCIELE_PRIORITEITEN.map(p=>({value:p,label:COMMERCIELE_PRIORITEIT_LABELS[p]})),'Alle prioriteiten') },
    { id:'property',label:'Vastgoedtype',value:propertyTypeFilter,onChange:setPropertyTypeFilter,options:filterOptions(propertyTypes.map(p=>({value:p.id,label:p.name})),'Elk type vastgoed') },
    { id:'deal',label:'Propositie',value:dealTypeFilter,onChange:setDealTypeFilter,options:filterOptions(dealTypes.map(d=>({value:d.id,label:d.name})),'Elke propositie') },
    { id:'status',label:'Objectstatus',value:statusFilter,onChange:setStatusFilter,options:filterOptions(Object.entries(OBJECT_STATUS_LABELS).map(([value,label])=>({value,label})),'Elke objectstatus') },
    { id:'candidate',label:'Kandidaten',value:kandidaatFilter,onChange:v=>setKandidaatFilter(v as ''|'met'|'zonder'),options:filterOptions([{value:'met',label:'Alleen met kandidaten'},{value:'zonder',label:'Alleen zonder kandidaten'}],'Met of zonder kandidaten') },
    { id:'sort',label:'Sorteren binnen fase',value:sort,defaultValue:'priority',onChange:v=>setSort(v as PipelineSort),options:pipelineSortOptions('Vraagprijs: hoog naar laag') },
    { id:'empty',label:'Lege fasen',value:hideEmpty?'hide':'show',defaultValue:'show',onChange:v=>setHideEmpty(v==='hide'),options:[{value:'show',label:'Alle fasen tonen'},{value:'hide',label:'Lege fasen verbergen'}] },
  ];
  const total=objecten.filter(visiblePipelineObject).length;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <CrmFilterToolbar compact search={zoek} onSearch={setZoek} searchLabel="Zoek object…" fields={fields} trailing={mobile?undefined:<PipelineBoardControls countLabel={filtered.length===total?`${total} actieve objecten`:`${filtered.length} van ${total} objecten`} view={view} onViewChange={setView} boardRef={boardRef}
        stages={columns.map(s=>({id:s.id,label:s.name,count:perStage.get(s.id)?.length??0}))} />} />
      {stageFilter&&<div className="flex shrink-0 items-center justify-between gap-2 rounded-md border border-primary/25 bg-primary/5 px-2.5 py-1 text-xs"><span>Fase: {stageFilter===UNASSIGNED_STAGE?"Niet ingedeeld":stages.find(s=>s.id===stageFilter)?.name??"Onbekende fase"}</span><Button variant="ghost" size="sm" onClick={onClearStage}>Alle fasen</Button></div>}
      {filtered.length===0&&<div className="rounded-lg border border-border p-6 text-center text-sm text-muted-foreground">Geen objecten die aan je selectie voldoen.</div>}
      <PipelineBoardViewport boardRef={boardRef} scrollId="object-kanban" label="Objectpipeline scrollgebied" view={view} columnScroll>
        <div className={view==='kanban'?'pipeline-lanes flex min-w-max gap-3 pb-2 pr-1':'flex min-w-0 flex-col gap-3 pb-2'}>
          {columns.map(s => {
            const items = perStage.get(s.id) ?? [];
            const isOver = overStage === s.id;
            return (
              <div
                key={s.id}
                data-pipeline-stage={s.id} data-drop-active={isOver||undefined}
                onDragOver={e => { if(dragId&&s.id!==UNASSIGNED_STAGE&&!stageFilter&&view==='kanban'){e.preventDefault();e.dataTransfer.dropEffect='move';setOverStage(s.id);} }}
                onDragLeave={() => setOverStage(prev => prev === s.id ? null : prev)}
                onDrop={e=>{if(dragId&&e.dataTransfer.getData('text/plain')===dragId&&s.id!==UNASSIGNED_STAGE&&!stageFilter&&view==='kanban'){e.preventDefault();void handleDrop(s.id);}}}
                className={`${view==='kanban'?'w-72 shrink-0':'w-full min-w-0 scroll-mt-12'} pipeline-lane-panel rounded-lg p-2 flex flex-col transition-colors ${isOver ? 'bg-primary/10 ring-2 ring-primary/40' : ''}`}
              >
                <div className="pipeline-lane-heading pipeline-lane-title pipeline-classic-heading sticky top-0 z-10 flex min-h-9 items-center justify-between rounded-md px-2 py-2">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border rounded-full" style={s.color ? { borderColor: s.color, color: s.color } : undefined}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color ?? 'currentColor' }} />
                    {s.name}
                  </span>
                  <span className="pipeline-lane-count text-xs font-mono-data">{items.length}</span>
                </div>
                <PipelineLaneScroll view={view} scrollId={`object-lane-${s.id}`} label={`${s.name} kaarten`}>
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
                        draggable={!stageFilter&&view==='kanban'}
                        onDragStart={e => { e.dataTransfer.setData('text/plain',o.id); e.dataTransfer.effectAllowed='move'; setDragId(o.id); }}
                        onDragEnd={() => { setDragId(null); setOverStage(null); }}
                        onClick={() => navigate(`/objecten/${o.id}`)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/objecten/${o.id}`); } }}
                        className={`pipeline-deal-card bg-background border border-border/70 rounded-md p-2.5 hover:border-primary/40 transition-colors cursor-pointer active:cursor-grabbing ${dragId === o.id ? 'opacity-40' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <div className="text-sm font-semibold hover:text-primary flex items-start gap-1.5 min-w-0">
                            <Building2 className="pipeline-building-icon h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 break-words leading-snug">{o.titel}</span>
                          </div>
                          {o.pipelineStageLocked && <Lock className="h-3 w-3 text-muted-foreground shrink-0" aria-label="Handmatig vastgezet" />}
                        </div>
                        {o.plaats && !o.titel.toLocaleLowerCase('nl').includes(o.plaats.toLocaleLowerCase('nl')) && <p className="text-[11px] text-muted-foreground mb-1.5 ml-5 truncate">{o.plaats}</p>}
                        <div className="flex flex-wrap items-center gap-1 mb-1.5">
                          {effectieveCommercielePrioriteit(o.commercielePrioriteit)!=="normaal"&&<span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[effectieveCommercielePrioriteit(o.commercielePrioriteit)]}</span>}
                          {propType && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{propType.name}</span>}
                          {dt.slice(0, 2).map((n, i) => <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-accent/10 text-accent">{n}</span>)}
                        </div>
                        {o.vraagprijs != null && (
                          <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1"><span className="text-xs text-muted-foreground">Vraagprijs</span><strong className="pipeline-money pipeline-card-price text-sm font-semibold">{fmtBedrag(o.vraagprijs)}</strong></div>
                        )}
                        <div className="mb-1"><PipelineObjectFee amount={objectFees.get(o.id)?.potential}/></div>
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
                </PipelineLaneScroll>
              </div>
            );
          })}
        </div>
      </PipelineBoardViewport>
    </div>
  );
}
