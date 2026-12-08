// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakFreshInternalAdminPorts,maakFreshAdminPorts,ADMIN_SQL} from './freshAdminPorts';
import {maakFreshInternalHistoryPorts,maakFreshHistoryPorts,FRESH_RELATION_RECEIPTS_SQL} from './freshHistoryPorts';

const actor='11111111-1111-4111-8111-111111111111';
const relation='22222222-2222-4222-8222-222222222222';
const externalIssuer='https://example.invalid/auth/v1';
const db=(result:unknown=[])=>({query:vi.fn(async(_sql:string,_values:readonly (string|number|boolean|null)[])=>({rows:[{result}]}))});
const lookup=vi.fn(async()=>null);
describe('isolated internal CRM adapters',()=>{
 it('uses only three dedicated internal admin transports without a seller credential',async()=>{
  const accountDb=db(),legalDb=db(),mandateDb=db();
  const ports=maakFreshInternalAdminPorts({externalIssuer,accountDb,legalDb,mandateDb,lookup});
  expect(Object.keys(ports).sort()).toEqual(['inbox','invite','legal','review']);
  await ports.inbox.rows(actor,null);
  expect(accountDb.query).toHaveBeenCalledWith(ADMIN_SQL.inbox,[actor,null]);
  expect(legalDb.query).not.toHaveBeenCalled();
  expect(mandateDb.query).not.toHaveBeenCalled();
  expect(()=>ports.inbox.rows('invalid',null)).toThrow();
  expect(accountDb.query).toHaveBeenCalledTimes(1);
 });
 it('rejects shared admin ports and shared seller transport in staging',()=>{
  const accountDb=db(),legalDb=db(),mandateDb=db();
  expect(()=>maakFreshInternalAdminPorts({externalIssuer,accountDb,legalDb:accountDb,mandateDb,lookup})).toThrow();
  expect(()=>maakFreshAdminPorts({externalIssuer,accountDb,legalDb,mandateDb,sellerDb:mandateDb,lookup})).toThrow();
  expect(typeof maakFreshAdminPorts({externalIssuer,accountDb,legalDb,mandateDb,sellerDb:db(),lookup}).seller).toBe('function');
 });
 it('reads internal history without an investor receipt credential or external identity lookup',async()=>{
  const historyDb=db();
  const ports=maakFreshInternalHistoryPorts({historyDb});
  expect(Object.keys(ports).sort()).toEqual(['object','relation']);
  await expect(ports.relation(actor,relation,null)).resolves.toEqual([]);
  expect(historyDb.query).toHaveBeenCalledWith(FRESH_RELATION_RECEIPTS_SQL,[actor,relation,null,null]);
  await expect(ports.relation('invalid',relation,null)).rejects.toThrow();
  expect(historyDb.query).toHaveBeenCalledTimes(1);
 });
 it('retains the separate external receipt transport in staging',()=>{
  const historyDb=db(),receiptDb=db();
  expect(()=>maakFreshHistoryPorts({externalIssuer,historyDb,receiptDb:historyDb,lookup})).toThrow();
  expect(typeof maakFreshHistoryPorts({externalIssuer,historyDb,receiptDb,lookup}).own).toBe('function');
 });
});
