// Synthetic browser fixture; no CRM data, auth or requests.
import { createRoot } from 'react-dom/client';
import { useRef, useState } from 'react';
import {useIsMobile} from '@/hooks/use-mobile';
import PipelineBoardViewport from '@/components/pipeline/PipelineBoardViewport';
import PipelineFinanceSummary,{PipelineLaneFinance} from '@/components/pipeline/PipelineFinanceSummary';
import {Lock} from 'lucide-react';
import PipelineObjectFee from '@/components/pipeline/PipelineObjectFee';
import PipelineLaneScroll from '@/components/pipeline/PipelineLaneScroll';
import PipelineBoardControls, { pipelineViewField, type PipelineViewMode } from '@/components/pipeline/PipelineBoardControls';
import CrmFilterToolbar from '@/components/CrmFilterToolbar';
import '@/index.css';
import '@/mobile-foundation.css';
import '@/pwa-gesture-guards.css';
document.documentElement.classList.toggle('dark',window.matchMedia('(prefers-color-scheme: dark)').matches);
const columns=new URLSearchParams(location.search).get('columns')==='1';
const stages=Array.from({length:8},(_,i)=>({id:String(i),label:columns?(i+1)+'. Testfase '+(i+1):'Testfase '+(i+1),count:i===2||columns&&i===1?24:2}));
function Harness(){
 const boardRef=useRef<HTMLDivElement>(null);
 const mobile=useIsMobile();
 const [view,setView]=useState<PipelineViewMode>('kanban');
 const [search,setSearch]=useState('');
 const controls=<PipelineBoardControls countLabel="38 objecten" view={view} onViewChange={setView} stages={stages} boardRef={boardRef}/>;
 return <div className="flex flex-col" style={{height:"100dvh"}}>{columns&&<div className="h-14 shrink-0 border-b md:hidden">Bito CRM</div>}<main data-fixture-main data-floating-task-dock={columns||undefined} style={{minHeight:0,overflowY:"auto",overflowX:"hidden",display:"flex",flexDirection:"column",flex:1}}><div data-mobile-kanban data-pipeline-workspace={columns||undefined} style={{display:"flex",flexDirection:"column",gap:"8px",minHeight:0, minWidth:0}} className="flex-1 px-3 py-2.5">
  <header data-testid="fixture-heading" style={{height:'36px',flexShrink:0}}>Pipeline</header>
  <CrmFilterToolbar compact search={search} onSearch={setSearch} searchLabel="Zoek object…" fields={columns&&mobile?[pipelineViewField(view,setView)]:[]} trailing={columns&&mobile?undefined:columns?<div className="pipeline-v2-controls flex min-w-0 flex-wrap items-center gap-2"><div className="pipeline-scope-control flex min-w-0 items-center gap-1.5"><select aria-label="Commerciële werkbak" className="h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-xs"><option>Actief (38)</option></select><Lock className="h-3.5 w-3.5 shrink-0"/></div><div className="pipeline-v2-board-controls min-w-0 flex-1">{controls}</div></div>:controls}/>
  {columns&&<PipelineFinanceSummary ready amount={{dealValue:12345678,potentialFee:150000,weightedFee:75000,count:38,missingValue:3,missingFee:2,reviewCount:1}}/>}
  <PipelineBoardViewport boardRef={boardRef} scrollId="fixture-pipeline" label="Testpipeline scrollgebied" view={view} columnScroll={columns}>
   <div className={columns&&view==='kanban'?'pipeline-lanes':undefined} style={{display:'flex',flexDirection:view==='kanban'?'row':'column',gap:'12px',minWidth:view==='kanban'?'max-content':0}}>
    {stages.map(stage=><section key={stage.id} className="pipeline-lane-panel" data-pipeline-stage={stage.id} style={{width:view==='kanban'?288:'100%',flexShrink:0,padding:8,background:'hsl(var(--card))'}}>
     <header className="pipeline-lane-heading rounded-md overflow-hidden"><div className="pipeline-lane-title flex items-center justify-between gap-1 px-2 py-1.5"><h2 className="pipeline-phase-label">{stage.label}</h2><span className="pipeline-lane-count">{stage.count}</span></div>{columns&&<PipelineLaneFinance ready amount={{dealValue:12345678,weightedFee:75000,potentialFee:150000,count:38,missingValue:3,missingFee:2,reviewCount:1}} weight={30}/>}</header>
     {columns?<PipelineLaneScroll view={view} scrollId={`fixture-lane-${stage.id}`} label={`${stage.label} kaarten`}>{Array.from({length:stage.count},(_,i)=><article key={i} className="pipeline-deal-card" style={{minHeight:108,border:'1px solid hsl(var(--border))',marginBottom:8,padding:8}}>Testobject {stage.id}-{i}<div className="flex justify-between"><span>Vraagprijs</span><strong className="pipeline-card-price pipeline-money">€ 400.000</strong></div><PipelineObjectFee amount={i===0?8000:undefined}/></article>)}</PipelineLaneScroll>:Array.from({length:stage.count},(_,i)=><article key={i} style={{height:92,border:'1px solid hsl(var(--border))',marginBottom:8,padding:8}}>Testobject {stage.id}-{i}</article>)}
    </section>)}
   </div>
  </PipelineBoardViewport>
 </div></main></div>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
