import type { AgendaPipeline, AgendaVisit } from './viewing-dedup.ts';

/**
 * The database must mint a new occurrence ID whenever a legacy appointment
 * is created, replaced or moved. A row ID or calendar date alone is NOT
 * an occurrence ID. A transfer is explicit, never inferred from a date match.
 */
export type LegacyOccurrence = {
  source: 'pipeline' | 'deal';
  sourceId: string;
  occurrenceId: string;
  objectId: string;
  relatieId: string;
};

export type LegacyViewingBinding = LegacyOccurrence & {
  viewingId: string;
};

const supportedStatuses = new Set([
  'gepland', 'in_uitvoering', 'afgerond', 'geannuleerd', 'niet_verschenen',
]);

function sameOccurrence(a: LegacyOccurrence, b: LegacyOccurrence): boolean {
  return a.source === b.source &&
    a.sourceId === b.sourceId &&
    a.occurrenceId === b.occurrenceId &&
    a.objectId === b.objectId &&
    a.relatieId === b.relatieId;
}

/**
 * Suppress a legacy event only with a unique, explicit, still valid transfer.
 * Rescheduling the canonical viewing does not alter this decision. If the
 * legacy occurrence changes, it must be considered independently.
 * Missing, inconsistent or ambiguous data preserves the legacy event.
 */
export function legacyCoveredByBinding(
  legacy: LegacyOccurrence,
  bindings: readonly LegacyViewingBinding[],
  visits: readonly AgendaVisit[],
  pipeline: readonly AgendaPipeline[],
): boolean {
  if (legacy.source !== 'pipeline' && legacy.source !== 'deal') return false;
  if (!legacy.sourceId || !legacy.occurrenceId || !legacy.objectId || !legacy.relatieId) return false;

  const matching = bindings.filter(binding => binding.source === legacy.source &&
    binding.sourceId === legacy.sourceId && binding.occurrenceId === legacy.occurrenceId);
  if (matching.length !== 1 || !matching[0].viewingId || !sameOccurrence(matching[0], legacy)) return false;

  const linkedVisits = visits.filter(visit => visit.id === matching[0].viewingId);
  if (linkedVisits.length !== 1) return false;
  const visit = linkedVisits[0];
  if (!supportedStatuses.has(visit.status) || !Number.isFinite(Date.parse(visit.gepland_op))) return false;

  const candidates = pipeline.filter(candidate => candidate.id === visit.object_pipeline_id);
  if (candidates.length !== 1) return false;
  const candidate = candidates[0];
  if (candidate.object_id !== legacy.objectId || candidate.relatie_id !== legacy.relatieId) return false;
  return legacy.source !== 'pipeline' || candidate.id === legacy.sourceId;
}

/** Canonical identity is independent of date, time and status. */
export function canonicalViewingUid(viewingId: string): string {
  return `crm-bezichtiging-v1-${viewingId}@bitovastgoed.nl`;
}
