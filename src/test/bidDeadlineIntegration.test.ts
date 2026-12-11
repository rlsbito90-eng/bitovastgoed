import {describe,it,expect} from 'vitest';
import {bidDeadlineInstant,isVerlopen} from '@/lib/biedingen/format';
import {biedingFromDb,biedingToDb} from '@/lib/biedingen/db';
describe('biedingsdeadline',()=>{
 it('gebruikt Amsterdam winter- en zomertijd',()=>{
  expect(bidDeadlineInstant('2026-12-15','17:00')).toBe(Date.parse('2026-12-15T16:00:00Z'));
  expect(bidDeadlineInstant('2026-07-15','17:00')).toBe(Date.parse('2026-07-15T15:00:00Z'));
 });
 it('weigert niet-bestaande lokale tijd en kiest de latere dubbele tijd',()=>{
  expect(bidDeadlineInstant('2027-03-28','02:30')).toBeNull();
  expect(bidDeadlineInstant('2027-10-31','02:30')).toBe(Date.parse('2027-10-31T01:30:00Z'));
 });
 it('gebruikt exact tijdstip, zonder historische datum-tijd te verzinnen',()=>{
  const bid={geldigTot:'2026-12-15',geldigTotTijd:'17:00:00',status:'ontvangen' as const};
  expect(isVerlopen(bid,new Date('2026-12-15T15:59:59Z'))).toBe(false);
  expect(isVerlopen(bid,new Date('2026-12-15T16:00:00Z'))).toBe(true);
  expect(isVerlopen({...bid,geldigTotTijd:null},new Date('2026-12-15T22:59:59Z'))).toBe(false);
 });
 it('slaat tijd op en wist deze wanneer de datum wordt verwijderd',()=>{
  expect(biedingToDb({geldigTot:'2026-12-15',geldigTotTijd:'17:00'})).toEqual({geldig_tot:'2026-12-15',geldig_tot_tijd:'17:00'});
  expect(biedingToDb({geldigTot:null})).toEqual({geldig_tot:null,geldig_tot_tijd:null});
  expect(biedingFromDb({geldig_tot:'2026-12-15',geldig_tot_tijd:'17:00:00'}).geldigTotTijd).toBe('17:00:00');
 });
});
