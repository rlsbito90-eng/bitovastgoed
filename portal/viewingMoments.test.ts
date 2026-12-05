import {describe,it,expect} from 'vitest';
import {monthDays,shiftMonth,toggleMoment,viewingMomentsSchema} from './viewingMoments';
describe('viewing preferences',()=>{
 it('keeps selections across days and months, sorted, max five, removable',()=>{
  const all=[{datum:'2026-12-30',tijd:'10:00'},{datum:'2026-12-30',tijd:'14:30'},{datum:'2027-01-02',tijd:'11:00'},{datum:'2027-01-03',tijd:'12:00'},{datum:'2027-01-04',tijd:'13:00'},{datum:'2027-01-05',tijd:'14:00'}];
  const selected=all.reduce((a,m)=>toggleMoment(a,m),[] as typeof all);
  expect(selected).toEqual(all.slice(0,5));expect(toggleMoment(selected,all[1])).toHaveLength(4);expect(viewingMomentsSchema.safeParse(selected).success).toBe(true);
  expect(viewingMomentsSchema.safeParse([all[0],all[0]]).success).toBe(false);expect(viewingMomentsSchema.safeParse([]).success).toBe(false);expect(viewingMomentsSchema.safeParse([{datum:'2027-02-30',tijd:'10:00'}]).success).toBe(false);expect(viewingMomentsSchema.safeParse([{datum:'2027-02-01',tijd:'10:15'}]).success).toBe(false);
 });
 it('handles month and year rollover',()=>{expect(shiftMonth('2026-12',1)).toBe('2027-01');expect(monthDays('2028-02').days).toHaveLength(29);expect(monthDays('2026-12').offset).toBe(1);});
});
