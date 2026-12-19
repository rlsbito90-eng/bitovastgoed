export type DashboardStatus = 'laden' | 'klaar' | 'fout';

export function dashboardSourceStatus(input: {
  coreLoading: boolean;
  coreReady: boolean;
  planning: DashboardStatus;
  bidsLoading: boolean;
  bidsError: boolean;
  feeLoading: boolean;
  feeError: boolean;
}) {
  const combine = (...statuses: DashboardStatus[]): DashboardStatus =>
    statuses.includes('fout') ? 'fout' : statuses.includes('laden') ? 'laden' : 'klaar';
  const core: DashboardStatus = input.coreLoading ? 'laden' : input.coreReady ? 'klaar' : 'fout';
  const fee: DashboardStatus = input.feeLoading ? 'laden' : input.feeError ? 'fout' : 'klaar';
  const bids: DashboardStatus = input.bidsLoading ? 'laden' : input.bidsError ? 'fout' : 'klaar';
  const work = combine(core, input.planning);
  return { core, fee, work, attention: combine(work, bids) };
}

type DealLink = { id: string; objectId: string; relatieId: string; fase: string; isArchived?: boolean; softDeletedAt?: string | null };
/** A link only, not a phase or legal-status inference. Never choose between duplicate deals. */
export function findDashboardDeal<T extends DealLink>(
  candidate: { objectId: string; relatieId: string },
  deals: readonly T[],
): T | undefined {
  const matches = deals.filter(d => d.objectId === candidate.objectId && d.relatieId === candidate.relatieId
    && !d.isArchived && !d.softDeletedAt && ['bieding', 'onderhandeling', 'closing'].includes(d.fase));
  return matches.length === 1 ? matches[0] : undefined;
}
