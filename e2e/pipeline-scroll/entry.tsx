// Synthetic browser fixture; no CRM data, auth or requests.
import { createRoot } from 'react-dom/client';
import { useRef, useState } from 'react';
import PipelineBoardViewport from '@/components/pipeline/PipelineBoardViewport';
import PipelineBoardControls, { type PipelineViewMode } from '@/components/pipeline/PipelineBoardControls';
import CrmFilterToolbar from '@/components/CrmFilterToolbar';
import '@/index.css';
import '@/mobile-foundation.css';
import '@/pwa-gesture-guards.css';
const stages=Array.from({length:8},(_,i)=>({id:String(i),label:'Testfase '+(i+1),count:i===2?24:2}));
function Harness(){
 const boardRef=useRef<HTMLDivElement>(null);
 const [view,setView]=useState<PipelineViewMode>('kanban');
 const [search,setSearch]=useState('');
 return <main data-mobile-kanban style={{height:'100dvh',display:'flex',flexDirection:'column',padding:'12px',gap:'8px',minHeight:0}}>
  <header data-testid="fixture-heading" style={{height:'36px',flexShrink:0}}>Pipeline</header>
  <CrmFilterToolbar compact search={search} onSearch={setSearch} searchLabel="Zoek object…" fields={[]} trailing={<PipelineBoardControls countLabel="38 objecten" view={view} onViewChange={setView} stages={stages} boardRef={boardRef}/>}/>
  <PipelineBoardViewport boardRef={boardRef} scrollId="fixture-pipeline" label="Testpipeline scrollgebied" view={view}>
   <div style={{display:'flex',flexDirection:view==='kanban'?'row':'column',gap:'12px',minWidth:view==='kanban'?'max-content':0}}>
    {stages.map(stage=><section key={stage.id} data-pipeline-stage={stage.id} style={{width:view==='kanban'?288:'100%',flexShrink:0,padding:8,background:'hsl(var(--card))'}}>
     <h2>{stage.label}</h2>
     {Array.from({length:stage.count},(_,i)=><article key={i} style={{height:92,border:'1px solid hsl(var(--border))',marginBottom:8,padding:8}}>Testobject {stage.id}-{i}</article>)}
    </section>)}
   </div>
  </PipelineBoardViewport>
 </main>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
