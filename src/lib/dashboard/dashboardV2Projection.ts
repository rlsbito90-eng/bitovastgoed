/** Dashboard V2 candidate: pure projection over authorized, complete inputs.
 * No database access, mutations, authorization grants or guessed statuses. */
export type Complete<T> = { rows: readonly T[]; exactCount: number };
export type PipelineObject = { id: string; isArchived: boolean; softDeletedAt?: string | null; pipelineStageId?: string | null; commercialPipelineLane?: string|null; status?:string; archivedAt?:string|null };
export type PipelineStage = { id: string; name: string; sortOrder: number; isActive: boolean; isLost?: boolean; isWon?:boolean; slug?:string };
export type PipelineProjection = { version: 1; activeObjects: number; stages: { id: string; label: string; count: number }[]; unassigned: number };
const maxRows = 100_000;
const validId = (id: string) => typeof id === 'string' && id.trim().length > 0 && id === id.trim() && id.length <= 256;
function complete<T extends { id: string }>(source: Complete<T> | null): source is Complete<T> {
  return source !== null && Number.isSafeInteger(source.exactCount) && source.exactCount >= 0 &&
    source.exactCount <= maxRows && source.rows.length === source.exactCount &&
    source.rows.every(row => validId(row.id)) && new Set(source.rows.map(row => row.id)).size === source.rows.length;
}

/** Pass stages from the configured default object pipeline only, not candidate phases.
 * exactCount must come from the originating read, never from the size of a page.
 * Missing, inactive and lost stage IDs are explicitly unassigned; objects are not dropped.
 * Keep the existing non-archived active-object definition. No financial aggregation here. */
export function projectObjectPipeline(objects: Complete<PipelineObject> | null, stages: Complete<PipelineStage> | null): PipelineProjection | null {
  if (!complete(objects) || !complete(stages) || stages.rows.length === 0 ||
    !stages.rows.every(s => typeof s.name === 'string' && s.name.trim().length > 0 &&
      s.name.length <= 256 && Number.isSafeInteger(s.sortOrder) && typeof s.isActive === 'boolean' &&
      (s.isLost === undefined || typeof s.isLost === 'boolean')) ||
    !objects.rows.every(o => typeof o.isArchived === 'boolean')) return null;
  const configured = stages.rows.filter(s => s.isActive && !s.isLost)
    .slice().sort((a,b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (configured.length === 0) return null;
  const active = objects.rows.filter(o => !o.isArchived && !o.softDeletedAt);
  const counts = new Map(configured.map(s => [s.id, 0]));
  let unassigned = 0;
  for (const o of active) {
    const id = o.pipelineStageId;
    if (id && counts.has(id)) counts.set(id, counts.get(id)! + 1);
    else unassigned++;
  }
  return {version:1, activeObjects:active.length, stages:configured.map(s => ({id:s.id,label:s.name,count:counts.get(s.id)!})), unassigned};
}

export type WorkIdentity = { id: string; objectId?: string | null };
export type SignalIdentity = { id: string; objectId: string; linkedTaskId?: string | null; linkVerified?: boolean };
export type SignalOwner = { signalId: string; primary: 'task' | 'signal'; taskId: string | null; verifyLink: boolean };

/** A signal may become context only if a trusted source supplied an exact task link,
 * the task really is present in the visible work list, and object IDs agree.
 * Same object, title, party or date alone never establishes identity.
 * Distinct signals on one object remain distinct. Uncertain links remain visible.
 * Do not pass inferred text matches as linkVerified. */
export function projectSignalOwners(work: Complete<WorkIdentity> | null, signals: Complete<SignalIdentity> | null): SignalOwner[] | null {
  if (!complete(work) || !complete(signals) || !signals.rows.every(s => validId(s.objectId))) return null;
  const byId = new Map(work.rows.map(task => [task.id, task]));
  return signals.rows.map(s => {
    const task = s.linkedTaskId ? byId.get(s.linkedTaskId) : undefined;
    const verified = s.linkVerified === true && task?.objectId === s.objectId;
    return {signalId:s.id,primary:verified?'task':'signal',taskId:verified?task!.id:null,
      verifyLink:!verified && (Boolean(s.linkedTaskId) || s.linkVerified === true)};
  });
}
