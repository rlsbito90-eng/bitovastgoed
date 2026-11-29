export interface TrajectoryStageLike {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  probability?: number | null;
  isWon?: boolean;
  isLost?: boolean;
  color?: string | null;
}

export interface ObjectStageLike {
  pipelineStageId?: string | null;
}

export function getTrajectoryStage<T extends TrajectoryStageLike>(
  object: ObjectStageLike | null | undefined,
  stages: T[],
): T | undefined {
  if (!object?.pipelineStageId) return undefined;
  return stages.find(stage => stage.id === object.pipelineStageId);
}

export function getPreferredBidderStage<T extends TrajectoryStageLike>(stages: T[]): T | undefined {
  return stages.find(stage => stage.slug === 'preferred_bidder');
}

export function getTrajectoryProbability(stage: TrajectoryStageLike | null | undefined): number {
  return stage?.probability != null ? stage.probability / 100 : 0;
}

export function isConcreteTransactionPosition(
  stage: TrajectoryStageLike | null | undefined,
  preferredBidderStage: TrajectoryStageLike | null | undefined,
): boolean {
  if (!stage || !preferredBidderStage) return false;
  return Boolean(
    stage.isWon || stage.isLost || stage.sortOrder >= preferredBidderStage.sortOrder,
  );
}


/** Roll back only candidate-driven, pre-exclusive stages. Unknown or
 * protected stages fail closed. A listed object with no active candidate
 * remains on the market; rejection never changes availability. */
export function candidateFallbackStage<T extends TrajectoryStageLike>(
  stages: T[],
  currentStageId: string | null | undefined,
  remainingStageSlugs: readonly string[],
): T | undefined {
  const current=stages.find(stage=>stage.id===currentStageId);
  const preferred=getPreferredBidderStage(stages);
  const allowed=new Set(['in_verkoop','kandidaten_benaderd','nda_dataroom',
    'bezichtigingen','biedingen_ontvangen','onderhandeling']);
  if(!current||!preferred||!allowed.has(current.slug)||
    isConcreteTransactionPosition(current,preferred))return undefined;
  const requested=new Set(remainingStageSlugs.length?remainingStageSlugs:['in_verkoop']);
  // Do not guess if a remaining candidate maps to an absent or protected stage.
  if([...requested].some(slug=>!allowed.has(slug)||
    !stages.some(stage=>stage.slug===slug&&!isConcreteTransactionPosition(stage,preferred))))return undefined;
  const target=stages.filter(stage=>requested.has(stage.slug))
    .sort((a,b)=>b.sortOrder-a.sortOrder)[0];
  return target&&target.sortOrder<current.sortOrder?target:undefined;
}
