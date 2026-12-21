import * as ScrollArea from '@radix-ui/react-scroll-area';
import type { ReactNode, RefObject } from 'react';
import type { PipelineViewMode } from './PipelineBoardControls';
import './pipeline-board.css';

/** One bounded, two-axis native viewport. Radix rails stay visible when
 * overflow exists, including macOS with automatically hidden OS scrollbars.
 * The actual viewport remains the route-memory and phase-jump target. */
export default function PipelineBoardViewport({ boardRef, scrollId, label, view, children, columnScroll=false }: {
  boardRef: RefObject<HTMLDivElement>;
  scrollId: string;
  label: string;
  view: PipelineViewMode;
  children: ReactNode;
  columnScroll?: boolean;
}) {
  const independent=columnScroll&&view==='kanban';
  return (
    <ScrollArea.Root type="auto" className="pipeline-scroll-area relative min-h-[10rem] min-w-0 flex-1 overflow-hidden" data-pipeline-board={view} data-pipeline-column-mode={independent||undefined}>
      <ScrollArea.Viewport
        ref={boardRef}
        data-crm-scroll={scrollId}
        data-pipeline-viewport
        data-pipeline-list={view === 'list' || undefined}
        role="region"
        aria-label={label}
        tabIndex={0}
        className="pipeline-scroll-viewport rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {children}
      </ScrollArea.Viewport>
      {!independent&&<ScrollArea.Scrollbar orientation="vertical" className="pipeline-scroll-rail pipeline-scroll-rail-y" data-pipeline-scrollbar="vertical">
        <ScrollArea.Thumb className="pipeline-scroll-thumb" />
      </ScrollArea.Scrollbar>}
      {view === 'kanban' && (
        <ScrollArea.Scrollbar orientation="horizontal" className="pipeline-scroll-rail pipeline-scroll-rail-x" data-pipeline-scrollbar="horizontal">
          <ScrollArea.Thumb className="pipeline-scroll-thumb" />
        </ScrollArea.Scrollbar>
      )}
      <ScrollArea.Corner className="bg-muted/40" />
    </ScrollArea.Root>
  );
}
