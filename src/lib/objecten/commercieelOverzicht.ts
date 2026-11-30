import type { Bieding } from '@/lib/biedingen/types';
import type { UnifiedFeeRecord } from '@/lib/lifecycle/feeReporting';
import type { TrajectoryStageLike, ObjectStageLike } from '@/lib/lifecycle/trajectory';

// Same default as ObjectPipelineFaseSectie and ObjectPipelineKanban.
export function overviewStage<T extends TrajectoryStageLike>(o: ObjectStageLike, stages: readonly T[]): T | undefined {
  return o.pipelineStageId ? stages.find(s=>s.id===o.pipelineStageId) : [...stages].sort((a,b)=>a.sortOrder-b.sortOrder)[0];
}

export type FeeDisplay = { amount?: number; percentage?: number; basis: string; bidAmount?: number; storedAmount?: number };
type ObjectFinancials = { vraagprijs?: number; huurinkomsten?: number; isArchived?: boolean };
const positive = (n?: number | null): n is number => n != null && Number.isFinite(n) && n > 0;
const validFee = (n?: number | null): n is number => n != null && Number.isFinite(n) && n >= 0;
export const bar = (o: ObjectFinancials) => positive(o.vraagprijs) && positive(o.huurinkomsten) ? o.huurinkomsten / o.vraagprijs * 100 : undefined;
export const factor = (o: ObjectFinancials) => positive(o.vraagprijs) && positive(o.huurinkomsten) ? o.vraagprijs / o.huurinkomsten : undefined;

const active = new Set(['ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd']);
/** Supply offers for one object only. The accepted position is authoritative;
 * otherwise only the latest non-draft buyer position per candidate qualifies.
 * Expired/rejected/withdrawn latest offers cannot revive older bids. */
export function relevantOffer(items: readonly Bieding[], today: string): Bieding | undefined {
  const valid = (b: Bieding) => positive(b.bedrag) && b.currency === 'EUR';
  const accepted = items.filter(b => b.status === 'geaccepteerd' && b.richting !== 'intern' && valid(b))
    .sort((a,b) => (b.acceptedAt ?? b.updatedAt).localeCompare(a.acceptedAt ?? a.updatedAt) || b.id.localeCompare(a.id));
  if (accepted.length) return accepted[0];
  const latest = new Map<string,Bieding>();
  for (const b of [...items].sort((a,b) => b.bieddatum.localeCompare(a.bieddatum) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))) {
    if (b.richting === 'van_koper' && b.status !== 'concept' && !latest.has(b.relatieId)) latest.set(b.relatieId,b);
  }
  return [...latest.values()].filter(b => valid(b) && active.has(b.status) && (!b.geldigTot || b.geldigTot.slice(0,10) >= today))
    .sort((a,b) => Number(b.isBestOffer) - Number(a.isBestOffer) || (b.bedrag ?? 0) - (a.bedrag ?? 0) || a.id.localeCompare(b.id))[0];
}

export function displayFee(o: ObjectFinancials, row: UnifiedFeeRecord, percentage: number | undefined, dealPercentage: number | undefined, bid: Bieding | undefined, inputsReady: boolean): FeeDisplay | undefined {
  const saved = validFee(row.objectForecastFeeReference) ? row.objectForecastFeeReference : undefined;
  if (row.feeSource === 'deal') {
    return { amount: validFee(row.dealFeeReference) ? row.dealFeeReference : undefined, percentage: validFee(dealPercentage) ? dealPercentage : undefined, basis: row.realizedAt ? 'Gerealiseerd' : 'Dealfee' };
  }
  if (!inputsReady) return saved != null ? { amount:saved,basis:'Opgeslagen prognose' } : undefined;
  const p = validFee(percentage) ? percentage : undefined;
  if (o.isArchived) return saved != null || p != null ? { amount:saved,percentage:p,basis:'Historische prognose' } : undefined;
  if (p == null) return saved != null ? { amount:saved,basis:'Vaste/prognosefee' } : undefined;
  const price = positive(o.vraagprijs) ? o.vraagprijs : undefined;
  // A registered percentage is the basis for this display-only forecast.
  // Keep the stored amount as a separate reference when it differs.
  if (bid && positive(bid.bedrag)) {
    const amount=Math.round(bid.bedrag*p/100);
    return {amount,percentage:p,bidAmount:bid.bedrag,
      basis:bid.status === 'geaccepteerd' ? 'Geaccepteerd bod' : bid.bodKarakter === 'indicatief' || bid.offerType === 'indicatief' ? 'Indicatief bod' : 'Bod',
      ...(saved!=null && Math.abs(saved-amount)>1 ? {storedAmount:saved} : {})};
  }
  if (price != null) {
    const amount=Math.round(price*p/100);
    return {amount,percentage:p,basis:'Vraagprijs',...(saved!=null && Math.abs(saved-amount)>1 ? {storedAmount:saved} : {})};
  }
  return { amount:saved,percentage:p,basis:'Opgeslagen prognose' };
}
