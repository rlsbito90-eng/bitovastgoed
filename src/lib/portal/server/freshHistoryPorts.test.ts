// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakFreshHistoryPorts,FRESH_OWN_RECEIPTS_SQL,FRESH_RELATION_RECEIPTS_SQL,FRESH_OBJECT_HISTORY_SQL,FRESH_LIVE_SQL} from './freshHistoryPorts';
import {maakLiveCrmAccess} from './connectStagingComposition';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const identity={issuer,subject:'fixture',emailVerified:true};
const actor='00000000-0000-4000-8000-000000000001',rel='00000000-0000-4000-8000-000000000010',obj='00000000-0000-4000-8000-000000000012';
function setup(){
 const receiptDb={query:vi.fn(async(_sql:string,_values:readonly(string|null)[])=>({rows:[{result:[]}]}))};
 const historyDb={query:vi.fn(async(_sql:string,_values:readonly(string|null)[])=>({rows:[{result:[]}]}))};
 const lookup=vi.fn(async()=>({...identity,email:' Person@Example.Invalid '}));
 const ports=maakFreshHistoryPorts({externalIssuer:issuer,receiptDb,historyDb,lookup});
 return {receiptDb,historyDb,lookup,ports};
}
describe('fresh receipt transport',()=>{
 it('uses only current provider email and separates CRM history',async()=>{
  const s=setup();
  expect(await s.ports.own(identity,null)).toEqual([]);
  expect(s.receiptDb.query).toHaveBeenCalledWith(FRESH_OWN_RECEIPTS_SQL,[issuer,'fixture','person@example.invalid',null,null]);
  await s.ports.relation(actor,rel,null);
  expect(s.historyDb.query).toHaveBeenCalledWith(FRESH_RELATION_RECEIPTS_SQL,[actor,rel,null,null]);
  const cmd={actie:'historie' as const,objectId:obj,relatieId:rel,cursor:null};
  await s.ports.object(actor,cmd);
  expect(s.historyDb.query).toHaveBeenLastCalledWith(FRESH_OBJECT_HISTORY_SQL,[actor,JSON.stringify(cmd)]);
  expect(s.receiptDb.query).toHaveBeenCalledTimes(1);
 });
 it('denies current identity mismatch, malformed proof and shared ports',async()=>{
  const s=setup();
  s.lookup.mockResolvedValueOnce({...identity,subject:'different',email:'person@example.invalid'});
  await expect(s.ports.own(identity,null)).rejects.toMatchObject({code:'42501'});
  await expect(s.ports.own(identity,null,'invalid')).rejects.toMatchObject({code:'42501'});
  await expect(s.ports.relation('invalid',rel,null)).rejects.toThrow();
  expect(s.receiptDb.query).not.toHaveBeenCalled();expect(s.historyDb.query).not.toHaveBeenCalled();
  expect(()=>maakFreshHistoryPorts({externalIssuer:issuer,receiptDb:s.receiptDb,historyDb:s.receiptDb,lookup:s.lookup})).toThrow('Missing isolated history ports');
 });
 it('opts into the dedicated live access facade, without legacy fallback',async()=>{
  const db={query:vi.fn(async(_sql:string,_values:readonly string[])=>({rows:[{allowed:true}]}))};
  const lookup=async()=>({...identity,email:'person@example.invalid'});
  const check=maakLiveCrmAccess(db,issuer,lookup,FRESH_LIVE_SQL);
  expect(await check(identity)).toBe(true);
  expect(db.query).toHaveBeenCalledWith(FRESH_LIVE_SQL,[issuer,'fixture','person@example.invalid']);
  db.query.mockRejectedValueOnce(Error('role denied'));
  await expect(check(identity)).rejects.toThrow('role denied');
  expect(db.query).toHaveBeenCalledTimes(2);
 });
});
