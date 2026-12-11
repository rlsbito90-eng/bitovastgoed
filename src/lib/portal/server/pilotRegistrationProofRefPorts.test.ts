// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakPilotRefsPorts,OWN_PILOT_REFS_SQL,CRM_PILOT_REFS_SQL} from './pilotRegistrationProofRefPorts';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const issuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const identity={issuer,subject:id(9),emailVerified:true};
const item={bewijs:id(5),ndaBewijs:id(4),datum:'2026-12-10T00:00:00Z',termsVersion:1,privacyVersion:1};
function setup(){
 const receiptDb={query:vi.fn(async(_sql:string,_params:readonly (string|null)[])=>({rows:[{result:[item]}]}))};
 const historyDb={query:vi.fn(async(_sql:string,_params:readonly (string|null)[])=>({rows:[{result:[item]}]}))};
 const lookup=vi.fn(async()=>({...identity,email:'test@example.invalid'}));
 const deps={externalIssuer:issuer,receiptDb,historyDb,lookup};
 return {...deps,...maakPilotRefsPorts(deps)};
}
describe('scoped historical reference adapters',()=>{
 it('passes exact scope to separate fixed queries',async()=>{
  const s=setup();expect(await s.own(identity,id(4))).toEqual([item]);expect(await s.internal(id(10),id(11),id(4))).toEqual([item]);
  expect(s.receiptDb.query).toHaveBeenCalledWith(OWN_PILOT_REFS_SQL,[issuer,id(9),'test@example.invalid',id(4)]);
  expect(s.historyDb.query).toHaveBeenCalledWith(CRM_PILOT_REFS_SQL,[id(10),id(11),id(4)]);
 });
 it('denies mismatched scope, malformed refs and duplicate connections',async()=>{
  const s=setup();await expect(s.own(identity,id(6))).rejects.toThrow();await expect(s.internal(id(10),id(11),id(6))).rejects.toThrow();
  expect(()=>maakPilotRefsPorts({...s,historyDb:s.receiptDb})).toThrow();
  s.receiptDb.query.mockResolvedValueOnce({rows:[{result:[item,item]}]});await expect(s.own(identity,id(4))).rejects.toThrow();
  s.receiptDb.query.mockResolvedValueOnce({rows:[{result:[]} ]});expect(await s.own(identity,id(4))).toEqual([]);
 });
 it('denies invalid identity before querying',async()=>{
  const s=setup();await expect(s.own({...identity,emailVerified:false},id(4))).rejects.toThrow();
  s.lookup.mockResolvedValueOnce({...identity,subject:id(8),email:'test@example.invalid'});await expect(s.own(identity,id(4))).rejects.toThrow();
  expect(s.receiptDb.query).not.toHaveBeenCalled();
 });
});
