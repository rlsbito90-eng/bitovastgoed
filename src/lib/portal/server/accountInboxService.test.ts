import {describe,it,expect,vi} from 'vitest';
import {maakAccountInboxService} from './accountInboxService';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n:number)=>({id:id(n),status:'in_beoordeling',revision:0,relatieId:null,contactpersoonId:null,issuer,subject:'subject-'+n,naam:'Synthetic'});
describe('account inbox bounded provider projection',()=>{
 it('limits pages to 20, strips provider identity and omits unverified matches',async()=>{
  const contacts=vi.fn(async()=>[{relatieId:id(100),contactpersoonId:id(101),label:'Synthetic'}]);
  const service=maakAccountInboxService({externalIssuer:issuer,rows:async()=>Array.from({length:21},(_,i)=>row(i+1)),contacts,verifyApplicant:async(i,s)=>({issuer:i,subject:s,emailVerified:s==='subject-1',email:'buyer@example.invalid'}),transition:vi.fn()});
  const page=await service(id(99),{actie:'lezen',cursor:null});
  expect(page).toMatchObject({nextCursor:id(20),items:expect.any(Array)});
  expect(contacts).toHaveBeenCalledTimes(1);expect(JSON.stringify(page)).not.toContain('subject-');expect(JSON.stringify(page)).not.toContain(issuer);
 });
 it('fails closed on incorrect provider identity and excess matches',async()=>{
  const contacts=vi.fn(async()=>Array.from({length:11},(_,i)=>({relatieId:id(100),contactpersoonId:id(101+i),label:'Synthetic'})));
  const service=maakAccountInboxService({externalIssuer:issuer,rows:async()=>[row(1),row(2)],contacts,verifyApplicant:async(i,s)=>({issuer:i,subject:s==='subject-1'?'different':s,emailVerified:true,email:'buyer@example.invalid'}),transition:vi.fn()});
  expect(await service(id(99),{actie:'lezen',cursor:null})).toMatchObject({items:[{emailGeverifieerd:false,email:'',contactOpties:[]},{emailGeverifieerd:true,koppeling:'meerdere_matches',contactOpties:[]}]});
 });
});
