import { Columns3, List, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RefObject } from 'react';
import type { CrmFilterField } from '@/components/CrmFilterToolbar';

export type PipelineViewMode = 'kanban' | 'list';

/** On phones the view choice lives in the filter sheet, not a separate toolbar row. */
export function pipelineViewField(view:PipelineViewMode,onViewChange:(mode:PipelineViewMode)=>void):CrmFilterField {
  return {id:'pipeline-view',label:'Weergave',value:view,defaultValue:'kanban',options:[{value:'kanban',label:'Per fase swipen'},{value:'list',label:'Lijstweergave'}],onChange:v=>onViewChange(v==='list'?'list':'kanban')};
}

export default function PipelineBoardControls({ countLabel, view, onViewChange, stages, boardRef }: {
  countLabel: string;
  view: PipelineViewMode;
  onViewChange: (mode: PipelineViewMode) => void;
  stages: readonly { id: string; label: string; count: number }[];
  boardRef: RefObject<HTMLDivElement>;
}) {
  function jump(id: string) {
    const board = boardRef.current;
    const target = Array.from(board?.querySelectorAll<HTMLElement>('[data-pipeline-stage]') ?? [])
      .find(element => element.dataset.pipelineStage === id);
    if (!board || !target) return;
    if (view === 'list') target.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
    else board.scrollTo({ left: board.scrollLeft + target.getBoundingClientRect().left - board.getBoundingClientRect().left, behavior: 'smooth' });
  }
  return <div className="pipeline-board-controls flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
    <span className="pipeline-board-count text-xs text-muted-foreground" aria-live="polite">{countLabel}</span>
    <div className="pipeline-board-actions ml-auto flex min-w-0 items-center gap-1.5">
      {stages.length > 1 && <div className="pipeline-stage-jump relative min-w-0">
        <select aria-label="Ga naar fase" value="" onChange={event => jump(event.target.value)}
          className="h-9 w-full min-w-0 max-w-[10rem] appearance-none truncate rounded-md border border-input bg-background pl-2.5 pr-8 text-xs text-foreground">
          <option value="" disabled>Ga naar fase</option>
          {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.label} ({stage.count})</option>)}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-primary" />
      </div>}
      <div className="inline-flex shrink-0 rounded-md border border-border p-0.5" role="group" aria-label="Pipelineweergave">
        <Button size="icon" variant={view === 'kanban' ? 'secondary' : 'ghost'} className="h-9 w-9 sm:h-8 sm:w-8" aria-label="Kanbanweergave" aria-pressed={view === 'kanban'} onClick={() => onViewChange('kanban')}><Columns3 className="h-4 w-4" /></Button>
        <Button size="icon" variant={view === 'list' ? 'secondary' : 'ghost'} className="h-9 w-9 sm:h-8 sm:w-8" aria-label="Lijstweergave" aria-pressed={view === 'list'} onClick={() => onViewChange('list')}><List className="h-4 w-4" /></Button>
      </div>
    </div>
  </div>;
}
