import {describe,expect,it} from 'vitest';
import {addPreparationDays,amsterdamCalendarDate,DEFAULT_PREPARATION_DAYS} from './mandatePreparation';
describe('mandaatvoorbereiding',()=>{
 it('uses the agreed calendar date and the seven-day default',()=>{
  expect(DEFAULT_PREPARATION_DAYS).toBe(7);
  expect(addPreparationDays('2026-12-01')).toBe('2026-12-08');
  expect(addPreparationDays('2026-12-01',3)).toBe('2026-12-04');
 });
 it('handles Dutch midnight and DST without shifting the deadline',()=>{
  expect(amsterdamCalendarDate(new Date('2026-10-23T22:30:00Z'))).toBe('2026-10-24');
  expect(addPreparationDays('2026-10-24')).toBe('2026-10-31');
  expect(addPreparationDays('2026-12-29')).toBe('2027-01-05');
 });
 it('rejects invalid dates and duration instead of inventing a deadline',()=>{
  for(const date of ['', '2026-02-30','2026-13-01','2026-1-1'])expect(addPreparationDays(date)).toBe('');
  for(const duration of [0,90,1.5,NaN])expect(addPreparationDays('2026-12-01',duration)).toBe('');
  expect(amsterdamCalendarDate(new Date(NaN))).toBe('');
 });
});
