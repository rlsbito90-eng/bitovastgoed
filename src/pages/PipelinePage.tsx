import PageHeader from '@/components/PageHeader';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import ObjectPipelineKanban from '@/components/pipeline/ObjectPipelineKanban';
import KandidatenKanban from '@/components/pipeline/KandidatenKanban';
import { useDataStore } from '@/hooks/useDataStore';
import { Building2, Users, Pencil, LayoutGrid } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { visiblePipelineObject } from '@/lib/dashboard/pipelineDrilldown';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import PipelineV2Preview from '@/components/pipeline/PipelineV2Preview';

import { isObjectLane } from '@/lib/pipeline/commercialPipelineV2';

export default function PipelinePage() {
  const { objecten, pipelineKandidaten } = useDataStore();
  const [params,setParams]=useSearchParams();
  const {user}=useAuth();
  const tab=params.get('tab')==='kandidaten'?'kandidaten':'objecten';
  const stage=params.get('stage')??'';
  const requestedPhase=params.get('phase');
  const phase=isObjectLane(requestedPhase)||requestedPhase==='review'?requestedPhase:undefined;
  const preview=params.get('v2')!=='0'&&!stage;
  const setTab=(v:string)=>{const next=new URLSearchParams();if(v==='kandidaten')next.set('tab',v);if(!preview)next.set('v2','0');setParams(next,{replace:true});};
  const togglePreview=()=>{const next=new URLSearchParams(params);if(preview)next.set('v2','0');else next.delete('v2');setParams(next,{replace:true});};

  const aantalObjectenInPipeline = objecten.filter(visiblePipelineObject).length;

  return (
    <div className="mx-auto flex min-h-[24rem] w-full min-w-0 flex-1 flex-col px-3 py-2.5 sm:px-5 lg:px-7" data-mobile-kanban data-pipeline-workspace>
      <Tabs value={tab} onValueChange={v => setTab(v as 'objecten' | 'kandidaten')} className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-2">
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5" data-pipeline-heading>
          <PageHeader title="Pipeline" />
          <TabsList data-crm-tab-scroll className="pipeline-heading-tabs grid min-h-10 w-full max-w-[22rem] grid-cols-2 overflow-visible sm:min-h-9 sm:w-auto">
          <TabsTrigger value="objecten" className="flex min-w-0 items-center gap-1.5 px-2 py-1 text-xs sm:gap-2 sm:px-3 sm:text-sm">
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Objecten</span>
            {!preview&&<span className="ml-0.5 rounded bg-muted px-1.5 py-0.5 font-mono-data text-[10px] text-muted-foreground sm:ml-1">
              {aantalObjectenInPipeline}
            </span>}
          </TabsTrigger>
          <TabsTrigger value="kandidaten" className="flex min-w-0 items-center gap-1.5 px-2 py-1 text-xs sm:gap-2 sm:px-3 sm:text-sm">
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate">Kandidaten</span>
            {!preview&&<span className="ml-0.5 rounded bg-muted px-1.5 py-0.5 font-mono-data text-[10px] text-muted-foreground sm:ml-1">
              {pipelineKandidaten.length}
            </span>}
          </TabsTrigger>
          </TabsList>
          {!stage&&<Button size="sm" variant="outline" className="pipeline-edit-toggle ml-auto h-9 gap-1.5" aria-label={preview?"Technisch traject":"Terug naar overzicht"} onClick={togglePreview}>{preview?<><Pencil className="h-3.5 w-3.5"/><span className="hidden sm:inline">Technisch traject</span><span className="sm:hidden">Traject</span></>:<><LayoutGrid className="h-3.5 w-3.5"/><span className="hidden sm:inline">Terug naar overzicht</span><span className="sm:hidden">Overzicht</span></>}</Button>}
        </div>

        <TabsContent value="objecten" className={`mt-0 min-h-0 min-w-0 flex-1 ${tab==='objecten'?'flex flex-col':'hidden'}`}>
          {preview?<PipelineV2Preview key={(user?.id??'')+':object-v2'} kind="object" phase={phase} onClearPhase={()=>{const next=new URLSearchParams(params);next.delete("phase");setParams(next,{replace:true});}}/>:<ObjectPipelineKanban key={(user?.id??'')+':'+stage} stageFilter={stage} onClearStage={()=>setParams({v2:'0'},{replace:true})} />}
        </TabsContent>

        <TabsContent value="kandidaten" className={`mt-0 min-h-0 min-w-0 flex-1 ${tab==='kandidaten'?'flex flex-col':'hidden'}`}>
          {preview?<PipelineV2Preview key={(user?.id??'')+':candidate-v2'} kind="candidate"/>:<KandidatenKanban key={user?.id??''} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
