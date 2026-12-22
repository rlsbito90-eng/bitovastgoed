import type { Bieding } from '@/lib/biedingen/types';
import type { PipelineFase, PipelineStage } from '@/data/mock-data';

/** Presentation contract, not a lifecycle command. Never changes legacy data. */
export const PIPELINE_PRESENTATION_VERSION = 2 as const;
export type Lane = { id: string; label: string };
export const OBJECT_LANES = [
  {id:'intake',label:'Intake & voorbereiding'},
  {id:'matching',label:'Matching & benadering'},
  {id:'information',label:'Interesse & informatie'},
  {id:'indication_viewing',label:'Indicatie & bezichtiging'},
  {id:'bidding',label:'Bieding & onderhandeling'},
  {id:'intent_dd',label:'Intentie & due diligence'},
  {id:'agreement',label:'Koopovereenkomst'},
  {id:'notary',label:'Notarieel traject'},
] as const satisfies readonly Lane[];
export const CANDIDATE_LANES = [
  {id:'match',label:'Match gevonden'},
  {id:'contacted',label:'Benaderd'},
  {id:'information',label:'Interesse & informatie'},
  {id:'indication',label:'Indicatief bod'},
  {id:'viewing',label:'Bezichtiging'},
  {id:'bidding',label:'Bieding & onderhandeling'},
  {id:'intent_dd',label:'Intentie & due diligence'},
  {id:'transaction',label:'Transactie'},
] as const satisfies readonly Lane[];
export const EXCEPTION_LANES = [
  {id:'unassigned',label:'Niet ingedeeld'},
  {id:'review',label:'Te beoordelen'},
  {id:'hold',label:'On hold'},
  {id:'won',label:'Afgerond'},
  {id:'lost',label:'Afgevallen'},
  {id:'archived',label:'Gearchiveerd'},
] as const satisfies readonly Lane[];
export type ObjectLane = typeof OBJECT_LANES[number]['id'];
export const isObjectLane=(lane:unknown):lane is ObjectLane=>OBJECT_LANES.some(l=>l.id===lane);
export const objectLaneLabel=(lane:unknown)=>OBJECT_LANES.find(l=>l.id===lane)?.label;
type CandidateLane = typeof CANDIDATE_LANES[number]['id'];
type ExceptionLane = typeof EXCEPTION_LANES[number]['id'];
export type Scope = 'active' | 'review' | 'hold' | 'history';
export type Projection<T extends string = string> = { lane: T | ExceptionLane; legacy: string | null; reason?: string };

/** A record's legacy phase is still available for detail, audit and existing links. */
const objectMapping: Readonly<Record<string, ObjectLane>> = {
  lead:'intake', gekwalificeerd:'intake', in_voorbereiding:'intake',
  in_verkoop:'matching', kandidaten_benaderd:'matching',
  nda_dataroom:'information', bezichtigingen:'indication_viewing',
  biedingen_ontvangen:'bidding', onderhandeling:'bidding',
  preferred_bidder:'intent_dd', loi:'intent_dd', due_diligence:'intent_dd',
  koopovereenkomst:'agreement', closing:'notary',
};
const candidateMapping: Record<PipelineFase, CandidateLane | 'won' | 'lost' | 'review'> = {
  match_gevonden:'match', teaser_verstuurd:'contacted', interesse_ontvangen:'information',
  nda_verstuurd:'information', nda_getekend:'information', informatie_gedeeld:'information',
  indicatieve_bieding:'review', bezichtiging_gepland:'viewing', bezichtiging_geweest:'viewing',
  onderhandeling:'bidding', loi_ontvangen:'intent_dd', due_diligence:'intent_dd',
  koopovereenkomst_concept:'transaction', koopovereenkomst_getekend:'transaction',
  transport_closing:'transaction', afgerond:'won', afgevallen:'lost',
};

export type ParentFacts = {
  id: string; status?: string; isArchived?: boolean; archivedAt?: string | null; softDeletedAt?: string | null;
  pipelineStageId?: string | null; commercialPipelineLane?: string | null;
};
type CandidateFacts = { id: string; objectId: string; relatieId: string; pipelineFase: string };
type StageFacts = Pick<PipelineStage,'id'|'slug'|'isWon'|'isLost'>;
export type OfferEvidence = Pick<Bieding,'id'|'objectId'|'relatieId'|'objectPipelineId'|'bodKarakter'|'offerType'|'richting'|'status'|'counterOfferToId'>;
export type EvidenceSource = { complete: boolean; offers: readonly OfferEvidence[] };
const liveStatuses = new Set(['ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd']);

/** Only actual buyer records, not drafts, seller/internal offers or closed bids. */
export function buyerEvidence(source: EvidenceSource, objectId: string, candidate?: CandidateFacts) {
  if (!source.complete) return 'unavailable' as const;
  const relevant = source.offers.filter(o => o.objectId === objectId && liveStatuses.has(o.status) && o.richting === 'van_koper' &&
    (!candidate || (o.objectPipelineId === candidate.id && o.relatieId === candidate.relatieId)));
  if (!relevant.length) return 'missing' as const;
  const kinds = new Set(relevant.map(o => o.bodKarakter ?? (o.offerType === 'indicatief' ? 'indicatief' : 'unknown')));
  // A contradictory explicit and legacy type, missing character or accepted indication needs review.
  if (relevant.some(o => (o.bodKarakter === 'formeel' && o.offerType === 'indicatief') ||
    (o.status === 'geaccepteerd' && (o.bodKarakter === 'indicatief' || (!o.bodKarakter && o.offerType === 'indicatief')))) ||
    kinds.has('unknown')) return 'conflict' as const;
  if (kinds.has('formeel')) return 'formal' as const;
  return 'indicative' as const;
}
function disposition(parent: ParentFacts): ExceptionLane | null {
  if (parent.isArchived || parent.archivedAt) return 'archived';
  if (parent.status === 'on_hold') return 'hold';
  return null;
}
export function projectObject(parent: ParentFacts, stage: StageFacts | undefined, source: EvidenceSource): Projection<ObjectLane> | null {
  if (parent.softDeletedAt) return null;
  const legacy = stage?.slug ?? parent.pipelineStageId ?? null;
  const special = disposition(parent);
  if (special) return {lane:special,legacy};
  if (!stage || stage.id !== parent.pipelineStageId) return {lane:parent.pipelineStageId?'review':'unassigned',legacy,reason:'Objectfase ontbreekt of is onbekend'};
  if ((stage.isWon || stage.slug === 'afgerond') && (stage.isLost || stage.slug === 'afgevallen')) return {lane:'review',legacy,reason:'Tegenstrijdige eindfase'};
  if (stage.isWon || stage.slug === 'afgerond') return {lane:'won',legacy};
  if (stage.isLost || stage.slug === 'afgevallen') return {lane:'lost',legacy};
  if (parent.status === 'afgevallen' || parent.status === 'ingetrokken') return {lane:'review',legacy,reason:'Objectstatus en fase verschillen'};
  // Explicit commercial work phase is not evidence that a legacy milestone occurred.
  if (isObjectLane(parent.commercialPipelineLane)) return {lane:parent.commercialPipelineLane,legacy};
  const lane = Object.prototype.hasOwnProperty.call(objectMapping,stage.slug) ? objectMapping[stage.slug] : undefined;
  if (!lane) return {lane:'review',legacy,reason:'Onbekende technische fase'};
  if (parent.status === 'verkocht' && lane !== 'agreement' && lane !== 'notary') return {lane:'review',legacy,reason:'Verkocht-status buiten transactiefase'};
  if (lane !== 'bidding') return {lane,legacy};
  const evidence = buyerEvidence(source,parent.id);
  if (evidence === 'formal') return {lane,legacy};
  const sellerNegotiation = source.offers.some(o=>o.objectId===parent.id && liveStatuses.has(o.status) &&
    (o.richting === 'van_verkoper' || o.richting === 'namens_verkoper' || !!o.counterOfferToId));
  if (evidence === 'indicative' && stage.slug === 'biedingen_ontvangen' && !sellerNegotiation)
    return {lane:'indication_viewing',legacy};
  return {lane:'review',legacy,reason:'Karakter van bieding of onderhandeling controleren'};
}
export function projectCandidate(candidate: CandidateFacts, parent: ParentFacts | undefined, source: EvidenceSource): Projection<CandidateLane> | null {
  const legacy = candidate.pipelineFase;
  if (!parent || parent.id !== candidate.objectId) return {lane:'review',legacy,reason:'Gekoppeld object ontbreekt'};
  if (parent.softDeletedAt) return null;
  if (parent.isArchived || parent.archivedAt) return {lane:'archived',legacy};
  if (legacy === 'afgerond') return {lane:'won',legacy};
  if (legacy === 'afgevallen') return {lane:'lost',legacy};
  if (parent.status === 'on_hold') return {lane:'hold',legacy};
  if (parent.status === 'afgevallen' || parent.status === 'ingetrokken') return {lane:'review',legacy,reason:'Objectstatus en kandidaatfase verschillen'};
  if (!Object.prototype.hasOwnProperty.call(candidateMapping,legacy)) return {lane:'review',legacy,reason:'Onbekende technische fase'};
  if (parent.status === 'verkocht' && candidateMapping[legacy as PipelineFase] !== 'transaction') return {lane:'review',legacy,reason:'Verkocht object, eerdere kandidaatfase controleren'};
  if (legacy === 'indicatieve_bieding') {
    // Scope deliberately requires the exact linked candidate, not an amount or a same-name relation.
    const evidence = buyerEvidence(source,candidate.objectId,candidate);
    const contradictory = source.offers.some(o=>o.objectId===candidate.objectId && o.relatieId===candidate.relatieId &&
      liveStatuses.has(o.status) && (o.richting==='van_koper' && o.objectPipelineId!==candidate.id ||
      o.objectPipelineId===candidate.id && (o.richting==='van_verkoper'||o.richting==='namens_verkoper'||!!o.counterOfferToId)));
    if (evidence === 'indicative' && !contradictory) return {lane:'indication',legacy};
    return {lane:'review',legacy,reason:'Bieding / prijsvoorstel vereist karaktercontrole'};
  }
  return {lane:candidateMapping[legacy as PipelineFase],legacy};
}
export function scopeForLane(lane: string): Scope {
  switch(lane) {
    case 'unassigned': case 'review': return 'review';
    case 'hold': return 'hold';
    case 'won': case 'lost': case 'archived': return 'history';
    default: return 'active';
  }
}
/** Numbers are the fixed commercial step, derived before any visibility/filtering. */
export function numberedLaneLabel(kind:'object'|'candidate',lane:Lane):string {
  const index=(kind==='object'?OBJECT_LANES:CANDIDATE_LANES).findIndex(l=>l.id===lane.id);
  return index<0?lane.label:`${index+1}. ${lane.label}`;
}
export function lanesForScope(kind:'object'|'candidate',scope:Scope): readonly Lane[] {
  return scope==='active' ? (kind==='object'?OBJECT_LANES:CANDIDATE_LANES).map(l=>({...l,label:numberedLaneLabel(kind,l)})) :
    EXCEPTION_LANES.filter(l=>scopeForLane(l.id)===scope);
}

/**
 * A preview must not translate a grouped lane to an arbitrary legacy phase.
 * Future client uses versioned atomic server command with explicit substep/evidence.
 * No writable path in this presentation contract.
 */
export function describeMove(kind:'object'|'candidate',current:Projection | null,target:string) {
  if (!current || scopeForLane(current.lane)!=='active') return {allowed:false,reason:'Open eerst het dossier of de herstelwerkbak'};
  if (!lanesForScope(kind,'active').some(l=>l.id===target)) return {allowed:false,reason:'Gebruik de expliciete afsluit- of herstelactie'};
  if (current.lane===target) return {allowed:false,reason:'Fase is ongewijzigd'};
  return {allowed:false,reason:'Kies eerst de concrete mijlpaal; canoniek servercommando vereist'};
}
