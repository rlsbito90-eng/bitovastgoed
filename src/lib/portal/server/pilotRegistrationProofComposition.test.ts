// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {maakCompleteFreshExternalComposition,EXTERNAL_HTTP_PORTS,type ExternalHttpDbs} from './connectExternalComposition';
import {maakCompleteFreshInternalComposition,INTERNAL_HTTP_PORTS,type InternalHttpDbs} from './connectInternalComposition';
import {OWN_PILOT_PROOF_SQL,CRM_PILOT_PROOF_SQL} from './pilotRegistrationProofPorts';
import {OWN_PILOT_REFS_SQL,CRM_PILOT_REFS_SQL} from './pilotRegistrationProofRefPorts';
import {FRESH_OWN_RECEIPTS_SQL,FRESH_RELATION_RECEIPTS_SQL,FRESH_LIVE_SQL} from './freshHistoryPorts';
import {LIVE_SESSION_SQL,CRM_LIVE_SESSION_SQL} from './identityVerifier';
const uid=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const date='2026-12-10T00:00:00Z';
const extRef='abcdefghijklmnopqrst',crmRef='zyxwvutsrqponmlkjihg';
const extIssuer='https://'+extRef+'.supabase.co/auth/v1',crmIssuer='https://'+crmRef+'.supabase.co/auth/v1';
const portal='https://connect.example.invalid',crm='https://crm.example.invalid';
const documents={terms:{releaseId:uid(1),title:'Voorwaarden',version:1,text:'Fictieve voorwaarden',hash:sha('Fictieve voorwaarden')},privacy:{releaseId:uid(2),title:'Privacy',version:1,text:'Fictieve privacy',hash:sha('Fictieve privacy')}};
const party={naam:'Fictief BV',adres:'Testadres',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Testpersoon'};
const nda={status:'registratieakkoord',bewijs:uid(4),accountRevision:2,versie:uid(3),nummer:1,tekst:'NDA',hash:sha('NDA'),geldigTot:null,toegang:false,datum:date,partij:party};
const legal={bewijs:uid(5),ndaBewijs:uid(4),datum:date,termsAccepted:true,terms:{releaseId:uid(1),hash:documents.terms.hash},privacy:{releaseId:uid(2),hash:documents.privacy.hash}};
const metadata={bewijs:uid(5),ndaBewijs:uid(4),datum:date,termsVersion:1,privacyVersion:1};
const receipt={bewijs:uid(6),soort:'platform_nda',objectId:null,voorwaardenId:uid(3),versie:1,hash:nda.hash,tekst:nda.tekst,partij:party.naam,contact:party.vertegenwoordiger,datum:date,bevoegd:true,ingetrokken:false,registratie:{bewijs:uid(4),partij:party,gecontroleerdOp:date}};
const actor=uid(10),subject=uid(9),relation=uid(11);
vi.mock('./identityVerifier',async original=>{
 const actual=await original<typeof import('./identityVerifier')>();
 return {...actual,maakSupabaseIdentityVerifier:({issuer,sessionActive}:Parameters<typeof actual.maakSupabaseIdentityVerifier>[0])=>async(token:string)=>{
  // Mock only provider signature and current user, retain real session SQL check.
  const expected=issuer==='https://abcdefghijklmnopqrst.supabase.co/auth/v1'?'ext.a.b':'crm.a.b';
  const sub=issuer==='https://abcdefghijklmnopqrst.supabase.co/auth/v1'?'20000000-0000-4000-8000-000000000009':'20000000-0000-4000-8000-000000000010';
  if(token!==expected||!sessionActive||!await sessionActive(issuer,sub,'20000000-0000-4000-8000-000000000012'))return null;
  return {issuer,subject:sub,emailVerified:true};
 }};
});
vi.mock('./applicantDirectory',async original=>{
 const actual=await original<typeof import('./applicantDirectory')>();
 return {...actual,maakStagingApplicantLookup:()=>async(issuer:string,subject:string)=>({issuer,subject,emailVerified:true,email:'test@example.invalid'})};
});
const extConfig={crmProjectRef:crmRef,externalProjectRef:extRef,crmOrigin:crm,portalOrigin:portal,externalPublishableKey:'sb_publishable_synthetic_test',externalSecret:'sb_secret_synthetic_test'};
const crmConfig={enabled:true,crmOrigin:crm,sellerOrigin:portal,crmProjectRef:crmRef,externalProjectRef:extRef,crmPublishableKey:'sb_publishable_synthetic_test'};
function setup(review:boolean){
 let live=true,session=true;
 const no=()=>({query:vi.fn(async(_s:string,_p:readonly unknown[])=>{throw Error('unexpected port');})});
 const ext=Object.fromEntries(EXTERNAL_HTTP_PORTS.map(k=>[k,no()])) as ExternalHttpDbs;
 const staff=Object.fromEntries(INTERNAL_HTTP_PORTS.map(k=>[k,no()])) as InternalHttpDbs;
 ext.budget.query=vi.fn(async()=>({rows:[{allowed:true}]}));
 staff.internalBudget.query=vi.fn(async()=>({rows:[{allowed:true}]}));
 ext.session.query=vi.fn(async(sql)=>({rows:[{allowed:sql===LIVE_SESSION_SQL&&session}]}));
 staff.account.query=vi.fn(async(sql)=>({rows:[{allowed:sql===CRM_LIVE_SESSION_SQL&&session}]}));
 ext.live.query=vi.fn(async(sql)=>({rows:[{allowed:sql===FRESH_LIVE_SQL&&live}]}));
 ext.receipt.query=vi.fn(async(sql,params)=>{
  if(params[0]!==extIssuer||params[1]!==subject||params[2]!=='test@example.invalid'||!live)throw Object.assign(Error('denied'),{code:'42501'});
  if(sql===FRESH_OWN_RECEIPTS_SQL)return {rows:[{result:[receipt]}]};
  if(sql===OWN_PILOT_REFS_SQL&&params[3]===uid(4))return {rows:[{result:[metadata]}]};
  if(sql===OWN_PILOT_PROOF_SQL&&params[3]===uid(5))return {rows:[{result:{proof:{nda,legal},documents}}]};
  throw Object.assign(Error('denied'),{code:'42501'});
 });
 staff.history.query=vi.fn(async(sql,params)=>{
  if(params[0]!==actor||params[1]!==relation)throw Object.assign(Error('denied'),{code:'42501'});
  if(sql===FRESH_RELATION_RECEIPTS_SQL)return {rows:[{result:[receipt]}]};
  if(sql===CRM_PILOT_REFS_SQL&&params[2]===uid(4))return {rows:[{result:[metadata]}]};
  if(sql===CRM_PILOT_PROOF_SQL&&params[2]===uid(5))return {rows:[{result:{proof:{nda,legal},documents}}]};
  throw Object.assign(Error('denied'),{code:'42501'});
 });
 const external=maakCompleteFreshExternalComposition(extConfig,ext,async()=>'a'.repeat(64),i=>i.subject===subject,documents,review?true:undefined);
 const internal=maakCompleteFreshInternalComposition(crmConfig,{createDbs:()=>staff,lookupApplicant:async()=>null,trustedClientKey:async()=>'a'.repeat(64)},review?true:undefined);
 const call=(isCrm:boolean,download:boolean,body:unknown,token=isCrm?'crm.a.b':'ext.a.b')=>{
 const origin=isCrm?crm:portal,path=isCrm?(download?'/api/internal/connect/relatieakkoord-pdf':'/api/internal/connect/relatieakkoorden'):(download?'/api/portal/akkoorden/bewijs-pdf':'/api/portal/akkoorden/historie');
 return (isCrm?internal:external)(new Request(origin+path,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 };
 return {ext,staff,call,setLive:(v:boolean)=>{live=v;},setSession:(v:boolean)=>{session=v;}};
}
const own={bewijs:uid(5),soort:'juridische_registratie'},linked={...own,relatieId:relation};
describe('synthetic complete registration proof composition',()=>{
 it('lists linked proof and returns real PDF bytes through both existing handlers',async()=>{
  const s=setup(true);
  for(const [isCrm,body,dl] of [[false,{cursor:null},own],[true,{cursor:null,relatieId:relation},linked]] as const){
   const history=await s.call(isCrm,false,body);expect(history.status).toBe(200);
   expect((await history.json()).items[0].juridischeBewijzen).toEqual([metadata]);
   const pdf=await s.call(isCrm,true,dl);expect(pdf.status).toBe(200);expect(pdf.headers.get('Cache-Control')).toBe('private, no-store');expect(pdf.headers.get('Content-Type')).toContain('application/pdf');
   expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
  }
  expect(s.ext.receipt.query).toHaveBeenCalledWith(OWN_PILOT_REFS_SQL,[extIssuer,subject,'test@example.invalid',uid(4)]);
  expect(s.staff.history.query).toHaveBeenCalledWith(CRM_PILOT_PROOF_SQL,[actor,relation,uid(5)]);
 });
 it('keeps new feature closed by default and original history intact',async()=>{
  const s=setup(false);const h=await s.call(false,false,{cursor:null});expect(h.status).toBe(200);expect((await h.json()).items[0].juridischeBewijzen).toBeUndefined();
  expect((await s.call(false,true,own)).status).toBe(503);expect((await s.call(true,true,linked)).status).toBe(503);
 });
 it('rechecks live session and account access at download, denies cross scope',async()=>{
  const s=setup(true);expect((await s.call(false,false,{cursor:null})).status).toBe(200);
  s.setLive(false);expect((await s.call(false,true,own)).status).toBe(403);
  s.setLive(true);s.setSession(false);expect((await s.call(false,true,own)).status).toBe(401);expect((await s.call(true,true,linked)).status).toBe(401);
  s.setSession(true);expect((await s.call(false,true,{...own,bewijs:uid(99)})).status).toBe(404);expect((await s.call(true,true,{...linked,relatieId:uid(99)})).status).toBe(403);
 });
 it('refuses real hostnames and missing pilot restriction for review composition',()=>{
  const s=setup(false);
  expect(()=>maakCompleteFreshExternalComposition({...extConfig,portalOrigin:'https://connect.example.com'},s.ext,async()=>null,()=>true,documents,true)).toThrow();
  expect(()=>maakCompleteFreshExternalComposition(extConfig,s.ext,async()=>null,undefined,documents,true)).toThrow();
  expect(()=>maakCompleteFreshInternalComposition({...crmConfig,crmOrigin:'https://crm.example.com'},{createDbs:()=>s.staff,lookupApplicant:async()=>null,trustedClientKey:async()=>null},true)).toThrow();
 });
});
