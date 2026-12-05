import { describe, expect, it } from 'vitest';
import { bepaalMandaatbewaking, mandaatOpvolgdatums } from './mandateMonitoring';
import { planMandaatOpvolgtaak } from './mandateFollowupTask';
import type { MandateStatus } from './connectPublicatieClient';

const active = {
  status: 'actief', id: 'mandate-fixture', vorm: 'publicatie', dagen: 45,
  nawerkingMaanden: 12, partij: 'Testverkoper', akkoordOp: '2026-10-01T09:00:00+02:00',
  uiterlijkPubliceren: '2026-10-18T23:59:59+02:00', start: '2026-10-18T10:00:00+02:00',
  einde: '2026-12-02T10:00:00+01:00', opgezegdOp: null, reden: null,
} as const satisfies MandateStatus;

describe('mandaatbewaking', () => {
  it.each([
    ['2026-11-17T12:00:00+01:00', 'actief', false, 15],
    ['2026-11-18T12:00:00+01:00', 'herinnering', true, 14],
    ['2026-11-25T12:00:00+01:00', 'hoog', true, 7],
    ['2026-11-29T12:00:00+01:00', 'urgent', true, 3],
    ['2026-12-02T09:59:59+01:00', 'urgent', true, 0],
    ['2026-12-02T10:00:00+01:00', 'verlopen', false, 0],
  ] as const)('classifies %s', (date, fase, opvolgen, resterendeDagen) => {
    expect(bepaalMandaatbewaking(active, new Date(date))).toMatchObject({
      fase, opvolgen, resterendeDagen, deadline: active.einde, mandaatId: active.id,
    });
  });

  it('uses Dutch calendar days across DST and local midnight', () => {
    expect(bepaalMandaatbewaking({
      ...active, einde: '2026-10-26T10:00:00+01:00',
    }, new Date('2026-10-22T22:30:00Z'))).toMatchObject({
      fase: 'urgent', resterendeDagen: 3,
    });
  });

  it('does not confuse preparation with renewal', () => {
    expect(bepaalMandaatbewaking({
      ...active, status: 'akkoord', start: null, einde: null,
    }, new Date('2026-10-12T10:00:00+02:00'))).toMatchObject({
      fase: 'voorbereiding_achterstallig', opvolgen: false, streefdatum: '2026-10-08', hardeDeadline: active.uiterlijkPubliceren,
    });
  });

  it('does not reactivate ended mandates or treat unknown records as active', () => {
    const now = new Date('2026-11-29T12:00:00+01:00');
    expect(bepaalMandaatbewaking({ ...active, status: 'opgezegd' }, now)).toEqual({ fase: 'beeindigd', opvolgen: false });
    expect(bepaalMandaatbewaking({ ...active, status: 'toestemming_vervallen' }, now)).toEqual({ fase: 'beeindigd', opvolgen: false });
    expect(bepaalMandaatbewaking({ ...active, status: 'verlopen' }, now)).toMatchObject({ fase: 'verlopen', opvolgen: false });
    expect(bepaalMandaatbewaking({ status: 'ontbreekt' }, now)).toEqual({ fase: 'geen', opvolgen: false });
    expect(bepaalMandaatbewaking(undefined, now)).toEqual({ fase: 'onbekend', opvolgen: false });
    expect(bepaalMandaatbewaking({ ...active, einde: 'invalid' }, now)).toEqual({ fase: 'onbekend', opvolgen: false });
    expect(bepaalMandaatbewaking({ ...active, einde: null }, now)).toEqual({ fase: 'onbekend', opvolgen: false });
  });
});

describe('mandaatopvolgdatums', () => {
  it('calculates all follow-up dates relative to the actual end', () => {
    expect(mandaatOpvolgdatums(active)).toEqual({
      eersteOpvolging: '2026-11-18', hogePrioriteit: '2026-11-25',
      urgenteOpvolging: '2026-11-29', einddatum: '2026-12-02',
    });
  });
  it('uses local dates at UTC midnight and across DST', () => {
    expect(mandaatOpvolgdatums({ ...active, einde: '2026-10-26T23:30:00Z' })).toEqual({
      eersteOpvolging: '2026-10-13', hogePrioriteit: '2026-10-20',
      urgenteOpvolging: '2026-10-24', einddatum: '2026-10-27',
    });
  });
  it('does not invent dates before the first release', () => {
    expect(mandaatOpvolgdatums({ ...active, status: 'akkoord', start: null, einde: null })).toBeNull();
    expect(mandaatOpvolgdatums({ ...active, einde: 'invalid' })).toBeNull();
    expect(mandaatOpvolgdatums({ status: 'ontbreekt' })).toBeNull();
  });
});

describe('canonical renewal task plan', () => {
  const dates = ['2026-11-18T12:00:00+01:00', '2026-11-25T12:00:00+01:00', '2026-11-29T12:00:00+01:00'];
  it('escalates one source identity without postponing its deadline', () => {
    const plans = dates.map(d => planMandaatOpvolgtaak(active, new Date(d)));
    expect(plans.map(p => p && 'prioriteit' in p ? p.prioriteit : null)).toEqual(['normaal','hoog','urgent']);
    for (const p of plans) expect(p).toMatchObject({
      actie: 'opvolgen', deadline: '2026-11-18',
      identity: { sourceKind: 'connect_mandaat', sourceId: active.id, sourceSlot: 'mandaat_verlenging' },
    });
  });
  it('closes expired or revoked tasks without granting publication', () => {
    expect(planMandaatOpvolgtaak(active, new Date('2026-12-02T10:00:00+01:00'))).toMatchObject({actie:'sluiten'});
    expect(planMandaatOpvolgtaak({...active,status:'opgezegd'},new Date(dates[0]))).toMatchObject({actie:'sluiten'});
    expect(planMandaatOpvolgtaak(active,new Date('2026-11-17T12:00:00+01:00'))).toBeNull();
  });
});

describe('internal preparation target versus hard deadline',()=>{
 const awaiting={...active,status:'akkoord' as const,start:null,einde:null,uiterlijkPubliceren:null};
 it('does not expire an agreement for missing the internal target',()=>{
  expect(bepaalMandaatbewaking(awaiting,new Date('2026-10-07T12:00:00+02:00'))).toMatchObject({fase:'voorbereiding',streefdatum:'2026-10-08'});
  expect(bepaalMandaatbewaking(awaiting,new Date('2026-10-12T12:00:00+02:00'))).toMatchObject({fase:'voorbereiding_achterstallig',hardeDeadline:null,opvolgen:false});
 });
 it('expires an explicitly agreed hard deadline at its exact cutoff',()=>{
  expect(bepaalMandaatbewaking({...awaiting,uiterlijkPubliceren:'2026-10-09T00:00:00+02:00'},new Date('2026-10-09T00:00:00+02:00'))).toMatchObject({fase:'verlopen'});
 });
});
