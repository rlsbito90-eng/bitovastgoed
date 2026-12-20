import {describe,it,expect} from 'vitest';
import {comparePipelineRows,earliestPipelineDate,type PipelineSort} from './pipelineSort';
import type {CommercielePrioriteit} from '@/lib/commercielePrioriteit';
const rows=[
 {id:'unknown',priority:'hoog' as CommercielePrioriteit,created:undefined,action:undefined,amount:undefined},
 {id:'a',priority:'laag' as CommercielePrioriteit,created:'2026-10-10',action:'2026-12-20',amount:200},
 {id:'b',priority:'normaal' as CommercielePrioriteit,created:'2026-12-10',action:'2026-12-25',amount:300},
];
const project={priority:(r:typeof rows[number])=>r.priority,created:(r:typeof rows[number])=>r.created,action:(r:typeof rows[number])=>r.action,amount:(r:typeof rows[number])=>r.amount};
const ids=(sort:PipelineSort)=>[...rows].sort((a,b)=>comparePipelineRows(sort,a,b,project)).map(r=>r.id);
describe('Pipeline presentation sorting',()=>{
 it('preserves established commercial priority as the default',()=>expect(ids('priority')).toEqual(['unknown','b','a']));
 it('sorts by newest, earliest action and largest amount without treating missing data as zero',()=>{
  expect(ids('newest')).toEqual(['b','a','unknown']);
  expect(ids('nextAction')).toEqual(['a','b','unknown']);
  expect(ids('amount')).toEqual(['b','a','unknown']);
 });
 it('ignores unknown action dates and chooses the earliest actual date',()=>{
  expect(earliestPipelineDate([undefined,'invalid','2026-12-22','2026-12-21'])).toBe('2026-12-21');
  expect(earliestPipelineDate([null,undefined,'invalid'])).toBeUndefined();
 });
});
