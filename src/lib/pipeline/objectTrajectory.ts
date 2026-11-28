import { KANDIDAAT_NAAR_OBJECT_STAGE, type PipelineFase, type PipelineStage } from '@/data/mock-data';

type Stage = Pick<PipelineStage, 'id' | 'slug' | 'sortOrder' | 'isActive' | 'isWon' | 'isLost'>;
type Candidate = { pipelineFase: PipelineFase; softDeletedAt?: string | null };

export function determineObjectTrajectory({
  stages, currentId, candidates, locked, archived, status, activeTransaction,
}: {
  stages: Stage[];
  currentId?: string | null;
  candidates: Candidate[];
  locked: boolean;
  archived: boolean;
  status: string;
  activeTransaction: boolean;
}): Stage | undefined {
  const current = stages.find(s => s.id === currentId);
  if (locked || archived || ['verkocht', 'ingetrokken', 'afgevallen', 'niet_meer_beschikbaar'].includes(status)
      || current?.isWon || current?.isLost) return undefined;
  // An actual transaction is managed explicitly; a different candidate must
  // not change the stage of the selected transaction or its fee projection.
  const boundary = stages.find(s => s.slug === 'preferred_bidder' && s.isActive);
  if (activeTransaction && current && boundary && current.sortOrder >= boundary.sortOrder) return undefined;
  const matching = stages.find(s => s.slug === 'in_verkoop' && s.isActive);
  const eligible = candidates.filter(c => !c.softDeletedAt && c.pipelineFase !== 'afgevallen' && c.pipelineFase !== 'afgerond');
  const active = stages.filter(s => s.isActive && !s.isWon && !s.isLost);
  const mapped = eligible.map(c => KANDIDAAT_NAAR_OBJECT_STAGE[c.pipelineFase]);
  // Unknown/unmapped active candidates must not cause a destructive fallback.
  if (mapped.some(slug => !slug || !active.some(s => s.slug === slug))) return undefined;
  const highest = active.filter(s => mapped.includes(s.slug)).sort((a,b) => b.sortOrder-a.sortOrder)[0];
  // No candidates: do not promote a new lead or an unprepared object.
  const target = highest ?? (matching && current && current.sortOrder >= matching.sortOrder ? matching : undefined);
  return target && target.id !== currentId ? target : undefined;
}
