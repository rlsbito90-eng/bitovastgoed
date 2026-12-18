// Explicit, minimized projection of the canonical R2 decision.
// No relationship identifiers, names, free text, addresses, prices or documents
// ever leave the browser through this helper. Never calculate a replacement score.
import type { ProfielRoute, MatchCriteriumStatus } from '@/lib/matching/rolMandaatAdapter';
import type { RendementsOordeel } from '@/lib/matching/rendementsOordeel';
import type { VoorstelPrioriteit } from '@/lib/matching/voorstelPrioriteit';
import type { MatchBewijskwaliteit } from '@/lib/matching/matchBewijskwaliteit';

export const MAX_MATCH_REVIEW = 8;
const CRITERIA = ['vastgoed','strategie','locatie','budget','rendement'] as const;
const CONDITIONS = ['hard','uitsluiting','profiel','aanvullend','rendement','strategie','voorkeur'] as const;
const statuses = ['passend','afwijkend','controle','niet_ingevuld'] as const;
const qualifications = ['passend','te_verifieren','afwijkend','onvoldoende'] as const;
const priorities = ['kansrijk','controleren','niet_aanbevolen'] as const;
const financial = ['niet_van_toepassing','controle','indicatief_voldoet','indicatief_lager'] as const;
const source = ['relatie_basis','zoekprofiel'] as const;
const confirmation = ['bevestigd','te_verifieren'] as const;
function allowed<T extends string>(value: unknown, values: readonly T[], fallback: T | 'onbekend' = 'onbekend'): T | 'onbekend' {
  return typeof value === 'string' && (values as readonly string[]).includes(value) ? value as T : fallback;
}
const count=(value:unknown)=>Array.isArray(value)?Math.min(value.length,100):null;

export type MatchReviewCandidate = {
  // All of these identifying fields remain local. The canonical selection
  // already excludes sellers, linked candidates and rejections.
  id:string; label:string; route:ProfielRoute; rendement:RendementsOordeel;
  prioriteit:VoorstelPrioriteit; kwaliteit:MatchBewijskwaliteit|null;
  shortlisted:boolean;
};
export function buildMatchReview(candidates:readonly MatchReviewCandidate[], portfolio:boolean) {
  if(!candidates.length||candidates.length>MAX_MATCH_REVIEW||
    new Set(candidates.map(c=>c.id)).size!==candidates.length) return null;
  const rows=candidates.map((c,index)=>{
    const conditionTypes=Object.fromEntries(CONDITIONS.map(t=>[t,
      Math.min(100,(c.route.toelichting.voorwaarden??[]).filter(v=>v.soort===t).length)]));
    const criteria=Object.fromEntries(CRITERIA.map(k=>[k,
      allowed(c.kwaliteit?.onderdelen[k]??c.route.criteriaStatus?.[k as keyof NonNullable<ProfielRoute['criteriaStatus']>],statuses)]));
    return {
      code:'K'+(index+1),
      crmPrioriteit:allowed(c.prioriteit,priorities),
      crmKwalificatie:allowed(c.route.kwalificatie,qualifications),
      routeBron:allowed(c.route.bron,source),
      bevestiging:allowed(c.route.bevestiging,confirmation),
      shortlist:c.shortlisted===true,
      criteria:criteria as Record<typeof CRITERIA[number],MatchCriteriumStatus|'onbekend'>,
      rendementsOordeel:allowed(c.rendement.status,financial),
      gecontroleerdePositievePunten:count(c.route.toelichting.matcht),
      openControlepunten:count(c.route.toelichting.controleer),
      afwijkendePunten:count(c.route.toelichting.afwijkend),
      voorwaardenPerSoort:conditionTypes,
    };
  });
  const text=[
    'Bito CRM — gecodeerde beoordeling van een beperkte bestaande kopersselectie.',
    'Beoordelingsvraag: geef per kandidaatcode de belangrijkste redenen voor commerciële opvolging, ontbrekende informatie en concrete verificatievragen. Benoem ook zwak onderbouwde matches en gedeelde blinde vlekken.',
    'De CRM-volgorde en kwalificaties zijn leidend. Wijzig geen scores, voeg geen kandidaten toe, behandel onbekend/niet_ingevuld niet als passend of afgewezen. Een voorwaarde-aantal zegt niets over de inhoud of vervulling. Rendement is indicatief. Geef geen verzonnen feiten, geen aankoop- of contactbesluit en geen claim dat het hele netwerk is onderzocht.',
    JSON.stringify({isPortefeuille:portfolio===true,kandidaten:rows},null,2),
  ].join('\n\n');
  return {text,labels:candidates.map((c,index)=>({code:'K'+(index+1),label:c.label,id:c.id})),rows};
}
