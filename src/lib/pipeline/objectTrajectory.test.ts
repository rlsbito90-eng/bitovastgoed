import { describe, expect, it } from 'vitest';
import { determineObjectTrajectory } from '@/lib/pipeline/objectTrajectory';
import type { PipelineFase } from '@/data/mock-data';

const stages = [
  ['lead',10],['gekwalificeerd',20],['in_voorbereiding',30],['in_verkoop',40],
  ['kandidaten_benaderd',50],['nda_dataroom',60],['bezichtigingen',70],
  ['biedingen_ontvangen',80],['onderhandeling',90],['preferred_bidder',95],
  ['loi',100],['due_diligence',110],['koopovereenkomst',120],['closing',130],
  ['afgerond',140],['afgevallen',999],
].map(([slug, sortOrder]) => ({ id: String(slug), slug: String(slug), sortOrder: Number(sortOrder),
  isActive: true, isWon: slug === 'afgerond', isLost: slug === 'afgevallen' }));

const base = { stages, currentId: 'onderhandeling', locked: false, archived: false,
  status: 'beschikbaar', activeTransaction: false };
const candidate = (pipelineFase: PipelineFase, softDeletedAt?: string) => ({ pipelineFase, softDeletedAt });

describe('Object trajectory from all active candidates', () => {
  it('returns to the most advanced remaining candidate after a dropout', () => {
    expect(determineObjectTrajectory({ ...base, candidates: [candidate('afgevallen'),
      candidate('indicatieve_bieding'), candidate('bezichtiging_gepland')] })?.slug).toBe('biedingen_ontvangen');
  });
  it('advances and regresses independent of candidate ordering', () => {
    expect(determineObjectTrajectory({ ...base, currentId: 'in_verkoop',
      candidates: [candidate('teaser_verstuurd'), candidate('onderhandeling')] })?.slug).toBe('onderhandeling');
    expect(determineObjectTrajectory({ ...base, candidates: [candidate('informatie_gedeeld'),
      candidate('indicatieve_bieding','2026-11-28'), candidate('afgerond')] })?.slug).toBe('nda_dataroom');
  });
  it('returns to matching when all candidates are gone, without ending the object', () => {
    expect(determineObjectTrajectory({ ...base, candidates: [candidate('afgevallen')] })?.slug).toBe('in_verkoop');
    expect(determineObjectTrajectory({ ...base, candidates: [] })?.slug).toBe('in_verkoop');
    expect(determineObjectTrajectory({ ...base, currentId: 'in_voorbereiding', candidates: [] })).toBeUndefined();
  });
  it('preserves manually locked, archived and terminal objects', () => {
    for (const guard of [{ locked: true }, { archived: true }, { status: 'verkocht' },
      { status: 'ingetrokken' }, { currentId: 'afgerond' }, { currentId: 'afgevallen' }]) {
      expect(determineObjectTrajectory({ ...base, ...guard, candidates: [candidate('teaser_verstuurd')] })).toBeUndefined();
    }
  });
  it('protects a concrete transaction until the separate deal is closed', () => {
    expect(determineObjectTrajectory({ ...base, currentId: 'preferred_bidder',
      activeTransaction: true, candidates: [candidate('afgevallen')] })).toBeUndefined();
    expect(determineObjectTrajectory({ ...base, currentId: 'preferred_bidder',
      activeTransaction: false, candidates: [candidate('bezichtiging_gepland')] })?.slug).toBe('bezichtigingen');
  });
  it('leaves unchanged phases unchanged and does not regress on unmapped stages', () => {
    expect(determineObjectTrajectory({ ...base, candidates: [candidate('onderhandeling')] })).toBeUndefined();
    expect(determineObjectTrajectory({ ...base, stages: stages.filter(s => s.slug !== 'nda_dataroom'),
      candidates: [candidate('informatie_gedeeld')] })).toBeUndefined();
  });
});
