import * as ScrollArea from '@radix-ui/react-scroll-area';
import type {ReactNode} from 'react';
import type {PipelineViewMode} from './PipelineBoardControls';

/** Kanban lanes independently scroll vertically; list retains one outer scroll. */
export default function PipelineLaneScroll({view,scrollId,label,children}:{view:PipelineViewMode;scrollId:string;label:string;children:ReactNode}) {
  if(view==='list') return <div className="space-y-2 mt-1 min-h-[40px]">{children}</div>;
  return <ScrollArea.Root type="auto" className="pipeline-lane-scroll relative flex-1 min-h-0 min-w-0 overflow-hidden mt-1">
    <ScrollArea.Viewport className="pipeline-lane-viewport rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" data-crm-scroll={scrollId} data-pipeline-lane-viewport role="region" aria-label={label} tabIndex={0}>
      <div className="pipeline-lane-content space-y-2 min-h-[40px] pb-1">{children}</div>
    </ScrollArea.Viewport>
    <ScrollArea.Scrollbar orientation="vertical" className="pipeline-scroll-rail pipeline-scroll-rail-y pipeline-lane-rail" data-pipeline-lane-scrollbar>
      <ScrollArea.Thumb className="pipeline-scroll-thumb"/>
    </ScrollArea.Scrollbar>
  </ScrollArea.Root>;
}
