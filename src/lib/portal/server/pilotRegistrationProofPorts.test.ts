// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {maakPilotProofPorts,OWN_PILOT_PROOF_SQL,CRM_PILOT_PROOF_SQL} from './pilotRegistrationProofPorts';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const datum='2026-12-10T00:00:00Z';
const issuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const identity={issuer,subject:id(9),emailVerified:true};
const documents={terms:{releaseId:id(1),title:'Fictieve voorwaarden',version:1,text:'Voorwaarden',hash:sha('Voorwaarden')},privacy:{releaseId:id(2),title:'Fictieve privacy',version:1,text:'Privacy',hash:sha('Privacy')}};
const nda={status:'registratieakkoord',bewijs:id(3),accountRevision:2,versie:id(4),nummer:1,tekst:'NDA',hash:sha('NDA'),geldigTot:null,toegang:false,datum,partij:{naam:'Fictief BV',adres:'Testadres',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Testpersoon'}};
const legal={bewijs:id(5),ndaBewijs:id(3),datum,termsAccepted:true,terms:{releaseId:id(1),hash:documents.terms.hash},privacy:{releaseId:id(2),hash:documents.privacy.hash}};
const result={proof:{nda,legal},documents};
function setup(){
 const receiptDb={query:vi.fn(async(_sql:string,_params:readonly (string|null)[])=>({rows:[{result}]}))};
 const historyDb={query:vi.fn(async(_sql:string,_params:readonly (string|null)[])=>({rows:[{result}]}))};
 const lookup=vi.fn(async(_i:string,_s:string)=>({...identity,email:'test@example.invalid'}));
 const deps={externalIssuer:issuer,receiptDb,historyDb,lookup};
 return {...deps,...maakPilotProofPorts(deps)};
}
describe('review-only legal proof transport boundary',()=>{
 it('passes verified own and separate CRM scope to fixed parameterized SQL',async()=>{
  const s=setup();
  for(const response of [await s.own(identity,id(5)),await s.internal(id(10),id(11),id(5))]){
   expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');
   expect(Buffer.from(await response.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
  }
  expect(s.receiptDb.query).toHaveBeenCalledWith(OWN_PILOT_PROOF_SQL,[issuer,id(9),'test@example.invalid',id(5)]);
  expect(s.historyDb.query).toHaveBeenCalledWith(CRM_PILOT_PROOF_SQL,[id(10),id(11),id(5)]);
 });
 it('denies mismatched identities and malformed scope before SQL',async()=>{
  const s=setup();
  await expect(s.own({...identity,emailVerified:false},id(5))).rejects.toThrow();
  await expect(s.own({...identity,issuer:'https://wrong.invalid'},id(5))).rejects.toThrow();
  await expect(s.own(identity,'not-a-uuid')).rejects.toThrow();
  s.lookup.mockResolvedValueOnce({...identity,subject:id(8),email:'test@example.invalid'});
  await expect(s.own(identity,id(5))).rejects.toThrow();
  await expect(s.internal(id(10),'invalid',id(5))).rejects.toThrow();
  expect(s.receiptDb.query).not.toHaveBeenCalled();expect(s.historyDb.query).not.toHaveBeenCalled();
 });
 it('rejects shared connections, denied SQL and wrong proof IDs',async()=>{
  const s=setup();
  expect(()=>maakPilotProofPorts({...s,historyDb:s.receiptDb})).toThrow();
  s.receiptDb.query.mockRejectedValueOnce(Error('denied'));
  await expect(s.own(identity,id(5))).rejects.toThrow();
  await expect(s.own(identity,id(6))).rejects.toThrow();
  await expect(s.internal(id(10),id(11),id(6))).rejects.toThrow();
 });
});
