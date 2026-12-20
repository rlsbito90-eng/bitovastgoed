import PageHeader from '@/components/PageHeader';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import ObjectPipelineKanban from '@/components/pipeline/ObjectPipelineKanban';
import KandidatenKanban from '@/components/pipeline/KandidatenKanban';
import { useDataStore } from '@/hooks/useDataStore';
import { Building2, Users } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { visiblePipelineObject } from '@/lib/dashboard/pipelineDrilldown';
import { useAuth } from '@/hooks/useAuth';

export default function PipelinePage() {
  const { objecten, pipelineKandidaten } = useDataStore();
  const [params,setParams]=useSearchParams();
  const {user}=useAuth();
  const tab=params.get('tab')==='kandidaten'?'kandidaten':'objecten';
  const stage=params.get('stage')??'';
  const setTab=(v:string)=>setParams(v==='kandidaten'?{tab:v}:{},{replace:true});

  const aantalObjectenInPipeline = objecten.filter(visiblePipelineObject).length;

  return (
    <div className="page-shell-full" data-mobile-kanban>
      <PageHeader
        title="Pipeline"
        subtitle="Object Pipeline volgt het object van Lead naar Closing. Kandidaten Pipeline volgt potentiële kopers per object."
      />

      <Tabs value={tab} onValueChange={v => setTab(v as 'objecten' | 'kandidaten')} className="w-full min-w-0">
        <TabsList data-crm-tab-scroll className="sticky top-0 z-20 grid w-full max-w-xl grid-cols-2 overflow-visible">
          <TabsTrigger value="objecten" className="flex min-w-0 items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
            <Building2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Object Pipeline</span>
            <span className="ml-0.5 rounded bg-muted px-1.5 py-0.5 font-mono-data text-[10px] text-muted-foreground sm:ml-1">
              {aantalObjectenInPipeline}
            </span>
          </TabsTrigger>
          <TabsTrigger value="kandidaten" className="flex min-w-0 items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
            <Users className="h-4 w-4 shrink-0" />
            <span className="truncate sm:hidden">Kandidaten</span><span className="hidden truncate sm:inline">Kandidaten Pipeline</span>
            <span className="ml-0.5 rounded bg-muted px-1.5 py-0.5 font-mono-data text-[10px] text-muted-foreground sm:ml-1">
              {pipelineKandidaten.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="objecten" className="mt-4 min-w-0">
          <ObjectPipelineKanban key={(user?.id??'')+':'+stage} stageFilter={stage} onClearStage={()=>setParams({},{replace:true})} />
        </TabsContent>

        <TabsContent value="kandidaten" className="mt-4 min-w-0">
          <KandidatenKanban key={user?.id??''} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
