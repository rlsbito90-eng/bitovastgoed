import { useMemo, useRef, useState } from 'react';
import {useIsMobile} from '@/hooks/use-mobile';
import { Link } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { useBiedingen } from '@/hooks/useBiedingen';
import { usePipelineViewFilter } from '@/hooks/usePipelineViewFilter';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { PIPELINE_FASES, VOLGENDE_ACTIE_LABELS } from '@/data/mock-data';
import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { getRelatieDropdownLabel } from '@/lib/relatieNaam';
import { comparePipelineRows, pipelineSortOptions, type PipelineSort } from '@/lib/dashboard/pipelineSort';
import { projectObject, projectCandidate, scopeForLane, lanesForScope, type Projection, type Scope } from '@/lib/pipeline/commercialPipelineV2';
import CrmFilterToolbar, { filterOptions, type CrmFilterField } from '@/components/CrmFilterToolbar';
import PipelineBoardControls, { pipelineViewField, type PipelineViewMode } from './PipelineBoardControls';
import PipelineBoardViewport from './PipelineBoardViewport';
import PipelineLaneScroll from './PipelineLaneScroll';
import { Button } from '@/components/ui/button';
import { Lock, Building2 } from 'lucide-react';
import { archiveOfferPreview } from '@/lib/pipeline/archiveOfferPreview';
import {usePipelineFeeReporting} from '@/hooks/usePipelineFeeReporting';
import {moveOptions} from '@/lib/pipeline/pipelineV2Moves';
import {PIPELINE_V2_WRITE_ENABLED,transitionPipeline} from '@/lib/pipeline/pipelineV2TransitionReview';
import PipelinePhaseMoveDialog,{type MoveDraft} from './PipelinePhaseMoveDialog';
import PipelineObjectFee from './PipelineObjectFee';
import PipelineFinanceSummary,{PipelineLaneFinance} from './PipelineFinanceSummary';
import {projectPipelineFinance,projectObjectFees,DEFAULT_PIPELINE_WEIGHTS,type ObjectLaneId} from '@/lib/pipeline/pipelineV2Finance';

type Row = {
  revision?:number; id:string; objectId:string; relationId?:string; title:string; subtitle?:string; search:string;
  projection:Projection; legacyLabel:string; action?:string; date?:string; created?:string; amount?:number|null;
  priority:CommercielePrioriteit; propertyTypeId?:string; dealTypeIds?:string[]; locked?:boolean;
  archiveSummary?: { text:string; proposedClosures:number|null };
};
const scopeLabels: Record<Scope,string>={active:'Actief',review:'Te beoordelen',hold:'On hold',history:'Historie'};
const euro=(amount:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(amount);
const labels=new Map<string,string>(PIPELINE_FASES.map(f=>[f.key,f.label]));

/** Review-only conditional transition command; production flag stays disabled. */
export default function PipelineV2Preview({kind}:{kind:'object'|'candidate'}) {
  const {objecten,pipelineKandidaten,contactpersonen,getRelatieById,pipelineStages,deals=[],dealObjecten=[],refresh,loading:storeLoading,aiAttentionSourceReady}=useDataStore();
  const mobile=useIsMobile();
  const fees=usePipelineFeeReporting();
  const [move,setMove]=useState<MoveDraft|null>(null);
  const [dragged,setDragged]=useState<string|null>(null);
  const bids=useBiedingen({all:true});
  const {propertyTypes,dealTypes}=usePropertyTaxonomie();
  const key='v2:'+kind;
  const [scope,setScope]=usePipelineViewFilter<Scope>(key,'scope','active');
  const [search,setSearch]=usePipelineViewFilter(key,'search','');
  const [view,setView]=usePipelineViewFilter<PipelineViewMode>(key,'view','kanban');
  const [sort,setSort]=usePipelineViewFilter<PipelineSort>(key,'sort','priority');
  const [hideEmpty,setHideEmpty]=usePipelineViewFilter(key,'hideEmpty',false);
  const [priority,setPriority]=usePipelineViewFilter<CommercielePrioriteit|''>(key,'priority','');
  const [propertyType,setPropertyType]=usePipelineViewFilter(key,'propertyType','');
  const [dealType,setDealType]=usePipelineViewFilter(key,'dealType','');
  const boardRef=useRef<HTMLDivElement>(null);
  const dataReady=!bids.loading&&!bids.error;
  const rows=useMemo(()=>{
    const source={complete:dataReady,offers:dataReady?bids.items:[]};
    const parents=new Map(objecten.map(o=>[o.id,o]));
    const stages=new Map(pipelineStages.map(s=>[s.id,s]));
    const result:Row[]=[];
    if(kind==='object') {
      for(const o of objecten) {
        const stage=o.pipelineStageId?stages.get(o.pipelineStageId):undefined;
        const projection=projectObject(o,stage,source);
        if(!projection)continue;
        let archiveSummary:Row['archiveSummary'];
        if(projection.lane==='archived') {
          const archive=archiveOfferPreview(o.id,dataReady,bids.items);
          const last=archive.lastBuyer;
          const rel=last.bid?getRelatieById(last.bid.relatieId):undefined;
          const name=rel?getRelatieDropdownLabel(rel,contactpersonen):'Relatie niet beschikbaar';
          const text=last.bid?('Laatste kopersbod: '+name+(last.bid.bedrag!=null?' · '+euro(last.bid.bedrag):'')+' · '+last.bid.bieddatum+(last.order==='registration'?' (registratievolgorde)':'')):
            last.order==='none'?'Geen uitgebracht kopersbod geregistreerd':'Laatste kopersbod niet verifieerbaar';
          archiveSummary={text,proposedClosures:archive.complete?archive.close.length:null};
        }
        result.push({revision:o.pipelineRevision,id:o.id,objectId:o.id,title:o.titel,subtitle:o.plaats,search:[o.titel,o.plaats,o.adres].filter(Boolean).join(' '),
          projection,legacyLabel:stage?.name??'Niet ingedeeld',created:o.datumToegevoegd,amount:o.vraagprijs,
          priority:effectieveCommercielePrioriteit(o.commercielePrioriteit),propertyTypeId:o.propertyTypeId,dealTypeIds:o.dealTypeIds,locked:o.pipelineStageLocked,archiveSummary});
      }
    } else {
      for(const k of pipelineKandidaten) {
        const o=parents.get(k.objectId);
        const projection=projectCandidate(k,o,source);
        if(!projection)continue;
        const relation=getRelatieById(k.relatieId);
        const name=relation?getRelatieDropdownLabel(relation,contactpersonen):'Relatie niet beschikbaar';
        const title=o?.titel??'Object niet beschikbaar';
        result.push({revision:k.pipelineRevision,id:k.id,objectId:k.objectId,relationId:k.relatieId,title,subtitle:name,search:[title,o?.plaats,o?.adres,name].filter(Boolean).join(' '),
          projection,legacyLabel:labels.get(k.pipelineFase)??'Onbekende fase',created:k.createdAt,amount:k.biedingBedrag,
          date:k.volgendeActieDatum,action:k.volgendeActie?VOLGENDE_ACTIE_LABELS[k.volgendeActie]:undefined,
          priority:effectieveCommercielePrioriteit(k.commercielePrioriteit,o?.commercielePrioriteit),propertyTypeId:o?.propertyTypeId,dealTypeIds:o?.dealTypeIds});
      }
    }
    return result;
  },[kind,objecten,pipelineKandidaten,contactpersonen,getRelatieById,pipelineStages,bids.items,dataReady]);
  const counts=useMemo(()=>rows.reduce<Record<Scope,number>>((acc,row)=>{acc[scopeForLane(row.projection.lane)]++;return acc;},{active:0,review:0,hold:0,history:0}),[rows]);
  const filtered=rows.filter(row=>scopeForLane(row.projection.lane)===scope &&
    (!search.trim()||row.search.toLocaleLowerCase('nl').includes(search.trim().toLocaleLowerCase('nl'))) &&
    (!priority||row.priority===priority)&&(!propertyType||row.propertyTypeId===propertyType)&&(!dealType||row.dealTypeIds?.includes(dealType)));
  const buckets=new Map(lanesForScope(kind,scope).map(lane=>[lane.id,filtered.filter(r=>r.projection.lane===lane.id).sort((a,b)=>comparePipelineRows(sort,a,b,{
    priority:r=>r.priority,created:r=>r.created,action:r=>r.date,amount:r=>r.amount??undefined,
  }))]));
  const lanes=lanesForScope(kind,scope).filter(lane=>!hideEmpty||(buckets.get(lane.id)?.length??0)>0);
  const finance=projectPipelineFinance({selection:kind==='object'&&scope==='active'?filtered:[],objects:objecten,deals,links:dealObjecten,offers:bids.items,fees:fees.rows,weights:{...DEFAULT_PIPELINE_WEIGHTS},complete:!storeLoading&&aiAttentionSourceReady===true&&dataReady&&!fees.loading&&!fees.error});
  const objectFees=projectObjectFees({objects:objecten,deals,links:dealObjecten,fees:fees.rows,complete:!storeLoading&&aiAttentionSourceReady===true&&!fees.loading&&!fees.error});
  const canWrite=PIPELINE_V2_WRITE_ENABLED&&!storeLoading&&dataReady&&aiAttentionSourceReady===true;
  const targetOptions=(row:Row,target:string)=>moveOptions(kind,row.projection,target).filter(v=>kind==='candidate'||pipelineStages.some(s=>s.slug===v&&s.pipelineId===objecten.find(o=>o.id===row.objectId)?.pipelineId));
  const openMove=(row:Row,target:string)=>{
   const opts=targetOptions(row,target);
   if(!canWrite||!Number.isSafeInteger(row.revision)||!opts.length)return;
   setMove({rowId:row.id,objectId:row.objectId,revision:row.revision!,title:row.title,targetLane:target,lane:lanesForScope(kind,'active').find(l=>l.id===target)?.label??target,options:opts.map(v=>({value:v,label:kind==='candidate'?labels.get(v)??v:pipelineStages.find(s=>s.slug===v)?.name??v}))});
  };
  const submitMove=async(target:string,reason:string,requestId:string)=>{
   const current=move&&rows.find(r=>r.id===move.rowId&&r.objectId===move.objectId);
   if(!move||!current||!canWrite||current.revision!==move.revision||!current.projection.legacy||!targetOptions(current,move.targetLane).includes(target))throw new Error('Dossier gewijzigd of bron niet beschikbaar; laad opnieuw');
   await transitionPipeline({kind,entityId:move.rowId,objectId:move.objectId,revision:move.revision,fromPhase:current.projection.legacy,target,reason,requestId});
   await Promise.all([refresh(),bids.refresh(),fees.reload()]);
  };
  const scopeOptions=(Object.keys(scopeLabels) as Scope[]).map(value=>({value,label:`${scopeLabels[value]} (${counts[value]})`}));
  const fields:CrmFilterField[]=[
    ...(mobile?[{id:'pipeline-scope',label:'Commerciële werkbak',value:scope,defaultValue:'active',onChange:(v:string)=>setScope(v as Scope),options:scopeOptions},pipelineViewField(view,setView)]:[]),
    {id:'priority',label:'Commerciële prioriteit',value:priority,onChange:v=>setPriority(v as CommercielePrioriteit|''),options:filterOptions(COMMERCIELE_PRIORITEITEN.map(p=>({value:p,label:COMMERCIELE_PRIORITEIT_LABELS[p]})),'Alle prioriteiten')},
    {id:'property',label:'Vastgoedtype',value:propertyType,onChange:setPropertyType,options:filterOptions(propertyTypes.map(p=>({value:p.id,label:p.name})),'Elk type vastgoed')},
    {id:'deal',label:'Propositie',value:dealType,onChange:setDealType,options:filterOptions(dealTypes.map(d=>({value:d.id,label:d.name})),'Elke propositie')},
    {id:'sort',label:'Sorteren binnen fase',value:sort,defaultValue:'priority',onChange:v=>setSort(v as PipelineSort),options:pipelineSortOptions(kind==='object'?'Vraagprijs: hoog naar laag':'Bieding: hoog naar laag')},
    {id:'empty',label:'Lege fasen',value:hideEmpty?'hide':'show',defaultValue:'show',onChange:v=>setHideEmpty(v==='hide'),options:[{value:'show',label:'Alle fasen tonen'},{value:'hide',label:'Lege fasen verbergen'}]},
  ];
  return <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
    {storeLoading&&<p role="status" className="text-xs text-muted-foreground">Dossiers worden geladen…</p>}
    {bids.loading&&<p role="status" className="text-xs text-muted-foreground">Biedingsbewijs wordt geladen…</p>}
    {bids.error&&<div role="alert" className="flex items-center justify-between gap-2 rounded border border-border p-2 text-xs">Biedingsbron onvolledig. Onzekere biedingsfasen staan ter controle.<Button size="sm" variant="outline" onClick={()=>void bids.refresh()}>Opnieuw laden</Button></div>}
    {aiAttentionSourceReady===false&&!storeLoading&&<p role="status" className="text-xs text-muted-foreground">CRM-bronnen zijn niet volledig geverifieerd; tellingen zijn voorlopig.</p>}
    <CrmFilterToolbar compact search={search} onSearch={setSearch} searchLabel={kind==='object'?'Zoek object…':'Zoek object of relatie…'} fields={fields} trailing={mobile?undefined:<div className="pipeline-v2-controls flex min-w-0 flex-wrap items-center gap-2"><div className="pipeline-scope-control flex min-w-0 items-center gap-1.5"><select aria-label="Commerciële werkbak" value={scope} onChange={event=>setScope(event.target.value as Scope)} className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-xs text-foreground">
        {scopeOptions.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}
      </select>{!canWrite&&<Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Overzicht alleen-lezen"/>}</div><div className={`pipeline-v2-board-controls min-w-0 flex-1 ${filtered.length!==counts[scope]?"pipeline-filtered-count":""}`}><PipelineBoardControls countLabel={`${filtered.length===counts[scope]?filtered.length:filtered.length+' van '+counts[scope]} ${kind==='object'?'objecten':'kandidaten'}`} view={view} onViewChange={setView} boardRef={boardRef} stages={lanes.map(l=>({id:l.id,label:l.label,count:buckets.get(l.id)?.length??0}))}/></div></div>}/>
    {kind==='object'&&scope==='active'&&<PipelineFinanceSummary amount={finance.total} ready={finance.ready}/>}
    {filtered.length===0&&<p className="text-xs text-muted-foreground">Geen dossiers in deze selectie.</p>}
    <PipelineBoardViewport boardRef={boardRef} scrollId={'v2-'+kind+'-kanban'} label={kind==='object'?'V2-objectpipeline':'V2-kandidatenpipeline'} view={view} columnScroll>
      <div className={view==='kanban'?'pipeline-lanes flex min-w-max gap-3 pb-2 pr-1':'flex min-w-0 flex-col gap-3 pb-2'}>
        {lanes.map(lane=><section key={lane.id} data-pipeline-stage={lane.id} aria-label={lane.label} data-drop-active={canWrite&&!!dragged&&rows.some(r=>r.id===dragged&&targetOptions(r,lane.id).length>0)||undefined}
         onDragOver={e=>{const row=rows.find(r=>r.id===dragged);if(canWrite&&row&&targetOptions(row,lane.id).length){e.preventDefault();e.dataTransfer.dropEffect='move';}}}
         onDrop={e=>{const row=rows.find(r=>r.id===dragged);if(!canWrite||!row||e.dataTransfer.getData('text/plain')!==row.id)return;e.preventDefault();setDragged(null);openMove(row,lane.id);}}
         className={`${view==='kanban'?'w-[17rem] shrink-0':'w-full min-w-0'} pipeline-lane-panel rounded-lg p-2`}>
          <header className="pipeline-lane-heading sticky top-0 z-10 overflow-hidden rounded-md"><div className="pipeline-lane-title flex min-h-9 items-center justify-between gap-1 px-2 py-1.5">
            <h2 className="pipeline-phase-label text-sm font-semibold leading-snug">{lane.label}</h2><span className="pipeline-lane-count font-mono-data text-xs">{buckets.get(lane.id)?.length??0}</span></div>
            {kind==='object'&&scope==='active'&&<PipelineLaneFinance amount={finance.lanes[lane.id as ObjectLaneId]} ready={finance.ready} weight={DEFAULT_PIPELINE_WEIGHTS[lane.id as ObjectLaneId]}/>}
          </header>
          <PipelineLaneScroll view={view} scrollId={`v2-${kind}-lane-${lane.id}`} label={`${lane.label} kaarten`}>
            {buckets.get(lane.id)?.map(row=><article key={row.id} draggable={canWrite&&view==='kanban'&&Number.isSafeInteger(row.revision)&&lanes.some(l=>targetOptions(row,l.id).length>0)} onDragStart={e=>{if(!canWrite||!Number.isSafeInteger(row.revision)||!lanes.some(l=>targetOptions(row,l.id).length>0)){e.preventDefault();return;}e.dataTransfer.setData('text/plain',row.id);e.dataTransfer.effectAllowed='move';setDragged(row.id);}} onDragEnd={()=>setDragged(null)} className="pipeline-deal-card rounded-md border border-border/70 bg-background p-2.5">
              <Link to={`/objecten/${row.objectId}`} draggable={false} className="pipeline-card-title flex items-start gap-1.5 text-sm font-semibold hover:text-primary"><Building2 className="pipeline-building-icon h-3.5 w-3.5 shrink-0"/><span className="min-w-0 break-words leading-snug">{row.title}</span>{row.locked&&<Lock aria-label="Handmatig vastgezet" className="h-3 w-3 shrink-0 text-muted-foreground"/>}</Link>
              {row.subtitle&&(row.relationId||!row.title.toLocaleLowerCase('nl').includes(row.subtitle.toLocaleLowerCase('nl')))&&(row.relationId?<Link to={`/relaties/${row.relationId}`} draggable={false} className="text-xs text-muted-foreground hover:text-primary">{row.subtitle}</Link>:<p className="text-xs text-muted-foreground">{row.subtitle}</p>)}
              <p className="pipeline-card-meta mt-1.5 text-xs text-muted-foreground" title={row.projection.legacy??undefined}>{row.legacyLabel}</p>
              {row.priority!=='normaal'&&<p className="mt-1 inline-flex rounded px-1.5 py-0.5 text-xs pipeline-priority">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[row.priority]}</p>}
              {row.amount!=null&&<div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-1 border-t border-border/50 pt-1.5"><span className="text-xs text-muted-foreground">{kind==='object'?'Vraagprijs':'Geregistreerd bod'}</span><strong className="pipeline-money pipeline-card-price text-sm font-semibold">{euro(row.amount)}</strong></div>}
              {kind==='object'&&scope!=='history'&&<div className="mt-1"><PipelineObjectFee amount={objectFees.get(row.objectId)?.potential}/></div>}
              {row.action&&<p className="mt-1 text-[11px] text-muted-foreground">{row.action}{row.date?' · '+row.date.slice(0,10):''}</p>}
              {row.projection.reason&&<p className="mt-1 text-[11px] text-warning">{row.projection.reason}</p>}
              {canWrite&&Number.isSafeInteger(row.revision)&&lanesForScope(kind,'active').some(l=>targetOptions(row,l.id).length>0)&&<label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><span>Verplaats</span><select aria-label={`Fase wijzigen · ${row.title}`} value='' onChange={e=>{if(e.target.value)openMove(row,e.target.value)}} className="h-9 min-w-0 flex-1 rounded border border-input bg-background px-2 text-foreground"><option value="">Kies fase…</option>{lanesForScope(kind,'active').filter(l=>targetOptions(row,l.id).length).map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></label>}
              {row.archiveSummary&&<div className="mt-1 border-t border-border pt-1 text-[11px] text-muted-foreground"><p>{row.archiveSummary.text}</p>{row.archiveSummary.proposedClosures!=null&&row.archiveSummary.proposedClosures>0&&<p>{row.archiveSummary.proposedClosures} open bieding(en) ter afsluitcontrole</p>}</div>}
            </article>)}
            {!buckets.get(lane.id)?.length&&<p className="py-3 text-center text-[11px] text-muted-foreground">Geen dossiers</p>}
          </PipelineLaneScroll>
        </section>)}
      </div>
    </PipelineBoardViewport>
    {move&&<PipelinePhaseMoveDialog key={`${move.rowId}:${move.targetLane}`} draft={move} onClose={()=>setMove(null)} onConfirm={submitMove}/>}
  </div>;
}
