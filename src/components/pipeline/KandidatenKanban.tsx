import {useIsMobile} from '@/hooks/use-mobile';
import { usePipelineViewFilter } from '@/hooks/usePipelineViewFilter';
import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
// Kandidaten-pipeline kanban met drag & drop tussen fases.
// Gebruikt object_pipeline records (object × relatie kandidaatopvolging).
// Bij verplaatsen wordt updatePipelineKandidaat aangeroepen, wat
// — via useDataStore — automatisch de bovenliggende objectfase vooruit kan zetten
// (zolang object niet pipelineStageLocked is).

import { useState, useMemo, useRef } from 'react';
import CrmFilterToolbar, { filterOptions, type CrmFilterField } from '@/components/CrmFilterToolbar';
import PipelineBoardControls, { pipelineViewField, type PipelineViewMode } from '@/components/pipeline/PipelineBoardControls';
import PipelineBoardViewport from '@/components/pipeline/PipelineBoardViewport';
import PipelineLaneScroll from '@/components/pipeline/PipelineLaneScroll';
import { comparePipelineRows, pipelineSortOptions, type PipelineSort } from '@/lib/dashboard/pipelineSort';
import { Link } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { Building2, Calendar } from 'lucide-react';
import {
  PIPELINE_FASES, INTERESSE_LABELS, VOLGENDE_ACTIE_LABELS,
  type PipelineFase, type InteresseNiveau, type VolgendeActieType, type PipelineKandidaat,
} from '@/data/mock-data';
import { PipelineFaseBadge, InteresseNiveauBadge } from '@/components/pipeline/PipelineBadges';
import AanbiedingsReactieDialog from '@/components/forms/AanbiedingsReactieDialog';
import PipelineKandidaatDialog from '@/components/pipeline/PipelineKandidaatDialog';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { nl } from 'date-fns/locale';
import { getRelatieDropdownLabel } from '@/lib/relatieNaam';
import GeenActieBadge, { isVerlopen } from '@/components/GeenActieBadge';

const fmtBedrag = (n?: number) =>
  n != null ? new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n) : '';
const fmtDatum = (d?: string) => d ? format(new Date(d), 'd MMM', { locale: nl }) : '';

export default function KandidatenKanban() {
  const mobile=useIsMobile();
  const { pipelineKandidaten, contactpersonen, getObjectById, getRelatieById, updatePipelineKandidaat } = useDataStore();
  const { propertyTypes, dealTypes } = usePropertyTaxonomie();

  const [zoek,setZoek]=usePipelineViewFilter('candidates','zoek','');
  const [objectFilter,setObjectFilter]=usePipelineViewFilter('candidates','objectFilter','');
  const [relatieFilter,setRelatieFilter]=usePipelineViewFilter('candidates','relatieFilter','');
  const [interesseFilter,setInteresseFilter]=usePipelineViewFilter<InteresseNiveau | ''>('candidates','interesseFilter','');
  const [actieFilter,setActieFilter]=usePipelineViewFilter<VolgendeActieType | ''>('candidates','actieFilter','');
  const [actieDeadlineDagen,setActieDeadlineDagen]=usePipelineViewFilter<string>('candidates','actieDeadlineDagen','');
  const [openstaandFilter,setOpenstaandFilter]=usePipelineViewFilter('candidates','openstaandFilter',false);
  const [propertyTypeFilter,setPropertyTypeFilter]=usePipelineViewFilter('candidates','propertyTypeFilter','');
  const [dealTypeFilter,setDealTypeFilter]=usePipelineViewFilter('candidates','dealTypeFilter','');
  const [prioriteitFilter,setPrioriteitFilter]=usePipelineViewFilter<CommercielePrioriteit | ''>('candidates','prioriteitFilter','');
  const [view,setView]=usePipelineViewFilter<PipelineViewMode>('candidates','view','kanban');
  const [sort,setSort]=usePipelineViewFilter<PipelineSort>('candidates','sort','priority');
  const [hideEmpty,setHideEmpty]=usePipelineViewFilter('candidates','hideEmpty',false);
  const boardRef=useRef<HTMLDivElement>(null);
  const [bewerken, setBewerken] = useState<PipelineKandidaat | null>(null);

  const [afwijzen,setAfwijzen]=useState<PipelineKandidaat|null>(null);

  // drag state
  const [dragId, setDragId] = useState<string | null>(null);
  const [overFase, setOverFase] = useState<PipelineFase | null>(null);
  // optimistische lokale override per kandidaat
  const [optimistischeFase, setOptimistischeFase] = useState<Record<string, PipelineFase>>({});

  const filtered = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    const drempelDagen = actieDeadlineDagen ? Number(actieDeadlineDagen) : null;
    const nu = new Date(); nu.setHours(0, 0, 0, 0);

    return pipelineKandidaten.filter(k => {
      const obj = getObjectById(k.objectId);
      const rel = getRelatieById(k.relatieId);
      if (q) {
        const hay = `${obj?.titel ?? ''} ${obj?.plaats ?? ''} ${rel?.bedrijfsnaam ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (objectFilter && k.objectId !== objectFilter) return false;
      if (prioriteitFilter && effectieveCommercielePrioriteit(k.commercielePrioriteit,obj?.commercielePrioriteit)!==prioriteitFilter) return false;
      if (relatieFilter && k.relatieId !== relatieFilter) return false;
      if (interesseFilter && k.interesseNiveau !== interesseFilter) return false;
      if (actieFilter && k.volgendeActie !== actieFilter) return false;
      if (openstaandFilter && !k.volgendeActie) return false;
      if (drempelDagen != null && k.volgendeActieDatum) {
        const d = new Date(k.volgendeActieDatum); d.setHours(0, 0, 0, 0);
        const diff = Math.round((d.getTime() - nu.getTime()) / 86400000);
        if (diff > drempelDagen) return false;
      } else if (drempelDagen != null && !k.volgendeActieDatum) {
        return false;
      }
      if (propertyTypeFilter && obj?.propertyTypeId !== propertyTypeFilter) return false;
      if (dealTypeFilter && !(obj?.dealTypeIds ?? []).includes(dealTypeFilter)) return false;
      return true;
    });
  }, [
    pipelineKandidaten, zoek, objectFilter, relatieFilter,
    interesseFilter, actieFilter, actieDeadlineDagen, openstaandFilter,
    propertyTypeFilter, dealTypeFilter, prioriteitFilter,
    getObjectById, getRelatieById,
  ]);

  const perFase = useMemo(() => {
    const map = new Map<PipelineFase, PipelineKandidaat[]>();
    PIPELINE_FASES.forEach(f => map.set(f.key, []));
    filtered.forEach(k => {
      const effFase = optimistischeFase[k.id] ?? k.pipelineFase;
      const arr = map.get(effFase);
      if (arr) arr.push(k);
    });
    const prio=(k:PipelineKandidaat)=>effectieveCommercielePrioriteit(k.commercielePrioriteit,getObjectById(k.objectId)?.commercielePrioriteit);
    for(const items of map.values()) items.sort((a,b)=>comparePipelineRows(sort,a,b,{
      priority:prio,created:k=>k.createdAt,action:k=>k.volgendeActie?k.volgendeActieDatum:undefined,amount:k=>k.biedingBedrag,
    }));
    return map;
  }, [filtered, optimistischeFase, getObjectById, sort]);

  const objectOpties = useMemo(() => {
    const ids = Array.from(new Set(pipelineKandidaten.map(k => k.objectId)));
    return ids.map(id => ({ id, titel: getObjectById(id)?.titel ?? '(onbekend)' }))
      .sort((a, b) => a.titel.localeCompare(b.titel, 'nl'));
  }, [pipelineKandidaten, getObjectById]);

  const relatieOpties = useMemo(() => {
    const ids = Array.from(new Set(pipelineKandidaten.map(k => k.relatieId)));
    return ids.map(id => {
      const rel = getRelatieById(id);
      return { id, naam: rel ? getRelatieDropdownLabel(rel, contactpersonen) : '(onbekend)' };
    }).sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  }, [pipelineKandidaten, getRelatieById, contactpersonen]);

  const handleDrop = async (fase: PipelineFase) => {
    const id = dragId;
    setDragId(null); setOverFase(null);
    if (!id) return;
    const kandidaat = pipelineKandidaten.find(k => k.id === id);
    if (!kandidaat || kandidaat.pipelineFase === fase) return;

    if(fase==='afgevallen'){
      setAfwijzen(kandidaat);
      return;
    }
    if(kandidaat.pipelineFase==='afgevallen'){
      setBewerken(kandidaat);
      toast.info('Heractiveer de kandidaat bewust in het kandidaatscherm.');
      return;
    }
    // optimistische update
    setOptimistischeFase(prev => ({ ...prev, [id]: fase }));
    try {
      await updatePipelineKandidaat(id, { pipelineFase: fase });
      toast.success('Fase bijgewerkt');
      // bij volgende render zit de echte fase in pipelineKandidaten
      setOptimistischeFase(prev => {
        const c = { ...prev }; delete c[id]; return c;
      });
    } catch (err: any) {
      // rollback
      setOptimistischeFase(prev => {
        const c = { ...prev }; delete c[id]; return c;
      });
      toast.error(`Bijwerken mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  const phases=PIPELINE_FASES.filter(f=>!hideEmpty||(perFase.get(f.key)?.length??0)>0);
  const fields: CrmFilterField[] = [
    ...(mobile?[pipelineViewField(view,setView)]:[]),
    { id:'priority',label:'Commerciële prioriteit',value:prioriteitFilter,onChange:v=>setPrioriteitFilter(v as CommercielePrioriteit|''),options:filterOptions(COMMERCIELE_PRIORITEITEN.map(p=>({value:p,label:COMMERCIELE_PRIORITEIT_LABELS[p]})),'Alle prioriteiten') },
    { id:'object',label:'Object',value:objectFilter,onChange:setObjectFilter,options:filterOptions(objectOpties.map(o=>({value:o.id,label:o.titel})),'Alle objecten') },
    { id:'relation',label:'Relatie',value:relatieFilter,onChange:setRelatieFilter,options:filterOptions(relatieOpties.map(r=>({value:r.id,label:r.naam})),'Alle relaties') },
    { id:'interest',label:'Interesseniveau',value:interesseFilter,onChange:v=>setInteresseFilter(v as InteresseNiveau|''),options:filterOptions(Object.entries(INTERESSE_LABELS).map(([value,label])=>({value,label})),'Elk interesseniveau') },
    { id:'action',label:'Volgende actie',value:actieFilter,onChange:v=>setActieFilter(v as VolgendeActieType|''),options:filterOptions(Object.entries(VOLGENDE_ACTIE_LABELS).map(([value,label])=>({value,label})),'Elke volgende actie') },
    { id:'deadline',label:'Actiedeadline',value:actieDeadlineDagen,onChange:setActieDeadlineDagen,options:filterOptions([{value:'0',label:'Vandaag of eerder'},...['3','7','14','30'].map(value=>({value,label:`Binnen ${value} dagen`}))],'Geen deadline-filter') },
    { id:'open',label:'Openstaande acties',value:openstaandFilter?'yes':'',onChange:v=>setOpenstaandFilter(v==='yes'),options:filterOptions([{value:'yes',label:'Alleen met openstaande actie'}],'Alle kandidaten') },
    { id:'property',label:'Vastgoedtype',value:propertyTypeFilter,onChange:setPropertyTypeFilter,options:filterOptions(propertyTypes.map(p=>({value:p.id,label:p.name})),'Elk type vastgoed') },
    { id:'deal',label:'Propositie',value:dealTypeFilter,onChange:setDealTypeFilter,options:filterOptions(dealTypes.map(d=>({value:d.id,label:d.name})),'Elke propositie') },
    { id:'sort',label:'Sorteren binnen fase',value:sort,defaultValue:'priority',onChange:v=>setSort(v as PipelineSort),options:pipelineSortOptions('Bieding: hoog naar laag') },
    { id:'empty',label:'Lege fasen',value:hideEmpty?'hide':'show',defaultValue:'show',onChange:v=>setHideEmpty(v==='hide'),options:[{value:'show',label:'Alle fasen tonen'},{value:'hide',label:'Lege fasen verbergen'}] },
  ];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <CrmFilterToolbar compact search={zoek} onSearch={setZoek} searchLabel="Zoek object of relatie…" fields={fields} trailing={mobile?undefined:<PipelineBoardControls countLabel={filtered.length===pipelineKandidaten.length?`${filtered.length} kandidaten`:`${filtered.length} van ${pipelineKandidaten.length} kandidaten`} view={view} onViewChange={setView} boardRef={boardRef}
        stages={filtered.length?phases.map(f=>({id:f.key,label:f.label,count:perFase.get(f.key)?.length??0})):[]} />} />
      {/* KANBAN */}
      {filtered.length === 0 ? (
        <div className="section-card p-12 text-center text-sm text-muted-foreground">
          {pipelineKandidaten.length?'Geen kandidaten die aan je selectie voldoen.':'Nog geen kandidaten in de pipeline.'}
          {!pipelineKandidaten.length&&" Voeg ze toe vanuit een objectdetail-pagina."}
        </div>
      ) : (
        <PipelineBoardViewport boardRef={boardRef} scrollId="candidate-kanban" label="Kandidatenpipeline scrollgebied" view={view} columnScroll>
          <div className={view==='kanban'?'pipeline-lanes flex min-w-max gap-3 pb-2 pr-1':'flex min-w-0 flex-col gap-3 pb-2'}>
            {phases.map(f => {
              const items = perFase.get(f.key) ?? [];
              const isOver = overFase === f.key;
              return (
                <div
                  key={f.key}
                  data-pipeline-stage={f.key} data-drop-active={isOver||undefined}
                  onDragOver={e => { if(dragId&&view==='kanban'){e.preventDefault();e.dataTransfer.dropEffect='move';setOverFase(f.key);} }}
                  onDragLeave={() => setOverFase(prev => prev === f.key ? null : prev)}
                  onDrop={e=>{if(dragId&&e.dataTransfer.getData('text/plain')===dragId&&view==='kanban'){e.preventDefault();void handleDrop(f.key);}}}
                  className={`${view==='kanban'?'w-72 shrink-0':'w-full min-w-0 scroll-mt-12'} pipeline-lane-panel rounded-lg p-2 flex flex-col transition-colors ${isOver ? 'bg-primary/10 ring-2 ring-primary/40' : ''}`}
                >
                  <div className="pipeline-lane-heading pipeline-lane-title pipeline-classic-heading sticky top-0 z-10 flex min-h-9 items-center justify-between rounded-md px-2 py-2">
                    <PipelineFaseBadge fase={f.key} />
                    <span className="pipeline-lane-count text-xs font-mono-data">{items.length}</span>
                  </div>
                  <PipelineLaneScroll view={view} scrollId={`candidate-lane-${f.key}`} label={`${f.label} kaarten`}>
                    {items.map(k => {
                      const obj = getObjectById(k.objectId);
                      const rel = getRelatieById(k.relatieId);
                      return (
                        <div
                          key={k.id}
                          draggable={view==='kanban'}
                          onDragStart={e => {e.dataTransfer.setData('text/plain',k.id);e.dataTransfer.effectAllowed='move';setDragId(k.id);}}
                          onDragEnd={() => { setDragId(null); setOverFase(null); }}
                          onClick={() => setBewerken(k)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setBewerken(k); } }}
                          className={`pipeline-deal-card bg-background border border-border/70 rounded-md p-2.5 hover:border-primary/40 transition-colors cursor-grab active:cursor-grabbing ${dragId === k.id ? 'opacity-40' : ''}`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <Link
                              to={`/objecten/${k.objectId}`}
                              onClick={e => e.stopPropagation()}
                              draggable={false}
                              onDragStart={e => e.preventDefault()}
                              className="text-sm font-semibold hover:text-primary flex items-start gap-1.5 min-w-0"
                            >
                              <Building2 className="pipeline-building-icon h-3.5 w-3.5 shrink-0" />
                              <span className="min-w-0 break-words leading-snug">{obj?.titel ?? '—'}</span>
                            </Link>
                          </div>
                          <Link
                            to={`/relaties/${k.relatieId}`}
                            onClick={e => e.stopPropagation()}
                            draggable={false}
                            onDragStart={e => e.preventDefault()}
                            className="block text-xs text-muted-foreground hover:text-primary truncate mb-2"
                          >
                            {rel ? getRelatieDropdownLabel(rel, contactpersonen) : '(verwijderde relatie)'}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                            <InteresseNiveauBadge niveau={k.interesseNiveau} />
                            <span className="text-[10px] text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[effectieveCommercielePrioriteit(k.commercielePrioriteit,obj?.commercielePrioriteit)]}</span>
                            {k.biedingBedrag != null && (
                              <span className="text-[11px] font-mono-data text-foreground">{fmtBedrag(k.biedingBedrag)}</span>
                            )}
                          </div>
                          {k.volgendeActie ? (
                            <div className={`text-[11px] flex items-center gap-1 truncate ${isVerlopen(k.volgendeActieDatum) ? 'text-destructive' : 'text-muted-foreground'}`}>
                              <Calendar className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {VOLGENDE_ACTIE_LABELS[k.volgendeActie]}
                                {k.volgendeActieDatum && ` · ${fmtDatum(k.volgendeActieDatum)}`}
                                {isVerlopen(k.volgendeActieDatum) && ' · te laat'}
                              </span>
                            </div>
                          ) : (
                            <GeenActieBadge />
                          )}
                        </div>
                      );
                    })}
                    {items.length === 0 && (
                      <div className="text-center text-[11px] text-muted-foreground py-3">Geen kandidaten</div>
                    )}
                  </PipelineLaneScroll>
                </div>
              );
            })}
          </div>
        </PipelineBoardViewport>
      )}

      {afwijzen&&<AanbiedingsReactieDialog open={!!afwijzen}
        onOpenChange={open=>{if(!open)setAfwijzen(null);}}
        defaultObjectId={afwijzen.objectId} defaultRelatieId={afwijzen.relatieId}
        defaultStatus="afgewezen" afwijzingVast/>}
      {bewerken && (
        <PipelineKandidaatDialog
          open={!!bewerken}
          onOpenChange={o => { if (!o) setBewerken(null); }}
          kandidaat={bewerken}
        />
      )}
    </div>
  );
}
