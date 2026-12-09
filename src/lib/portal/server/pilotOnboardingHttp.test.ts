// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakPilotOnboardingHttp,PILOT_ONBOARDING_SQL} from './pilotOnboardingHttp';
import {legalDocumentReferences} from '../../../../portal/pilotLegalContract';
import {assertProductionQuery} from '../../../../portal-server/production-db.mjs';
const uid=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const issuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',origin='https://connect.example.invalid';
const documents={terms:{releaseId:uid(1),hash:'a'.repeat(64),version:1,title:'Terms',text:'Fictief'},privacy:{releaseId:uid(2),hash:'b'.repeat(64),version:1,title:'Privacy',text:'Fictief 2'}};
const nda={status:'akkoord_verplicht',accountRevision:0,versie:uid(3),nummer:1,hash:'c'.repeat(64),tekst:'NDA',geldigTot:null,toegang:false,bewijs:null,datum:null,partij:null};
const party={naam:'Test',adres:'Straat 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Test'};
const date='2026-12-09T12:00:00Z',refs=legalDocumentReferences(documents);
const cmd={actie:'bevestigen',nda:{actie:'bevestigen',versie:uid(3),hash:'c'.repeat(64),accountRevision:0,partij:party,bevoegd:true,akkoord:true},legal:{...refs,termsAccepted:true}};
const response={nda:{...nda,status:'registratieakkoord',bewijs:uid(4),datum:date,partij:party},legal:{...refs,bewijs:uid(5),ndaBewijs:uid(4),datum:date,termsAccepted:true}};
function setup(){
 const db={query:vi.fn(async()=>({rows:[{result:response}]}))};
 const verify=vi.fn(async()=>({issuer,subject:uid(9),emailVerified:true}));
 const lookup=vi.fn(async()=>({issuer,subject:uid(9),emailVerified:true,email:'test@example.invalid'}));
 const handle=maakPilotOnboardingHttp({origin,externalIssuer:issuer,documents,verify,lookup,db,allowRequest:async()=>true});
 const post=(body:unknown,requestOrigin=origin)=>handle(new Request(origin+'/api/portal/akkoorden/registratie',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify(body)}));
 return {db,verify,lookup,post};
}
describe('pilot legal HTTP adapter',()=>{
 it('passes exact identity and combined command to one SQL operation',async()=>{const x=setup(),r=await x.post(cmd);expect(r.status).toBe(200);expect(await r.json()).toEqual(response);expect(x.db.query).toHaveBeenCalledOnce();expect(x.db.query).toHaveBeenCalledWith(PILOT_ONBOARDING_SQL,[issuer,uid(9),JSON.stringify(cmd)]);expect(r.headers.get('Cache-Control')).toContain('no-store')});
 it('rejects legacy writes, missing consent, stale manifest and foreign origin before SQL',async()=>{const x=setup();expect((await x.post(cmd.nda)).status).toBe(400);expect((await x.post({...cmd,legal:{...cmd.legal,termsAccepted:false}})).status).toBe(400);expect((await x.post({...cmd,legal:{...cmd.legal,terms:{...refs.terms,hash:'d'.repeat(64)}}})).status).toBe(409);expect((await x.post(cmd,'https://foreign.invalid')).status).toBe(403);expect(x.db.query).not.toHaveBeenCalled()});
 it('fails closed without verified identity and on invalid proof',async()=>{const x=setup();x.verify.mockResolvedValueOnce(null as any);expect((await x.post(cmd)).status).toBe(401);x.db.query.mockResolvedValueOnce({rows:[{result:{...response,legal:null}}]});expect((await x.post(cmd)).status).toBe(503)});
 it('allowlists exact production onboarding statement only on correct port and issuer',()=>{const values=[issuer,uid(9),JSON.stringify(cmd)],ref='zyxwvutsrqponmlkjihg';expect(()=>assertProductionQuery('onboarding',PILOT_ONBOARDING_SQL,values,ref)).not.toThrow();expect(()=>assertProductionQuery('terms',PILOT_ONBOARDING_SQL,values,ref)).toThrow();expect(()=>assertProductionQuery('onboarding',PILOT_ONBOARDING_SQL,['wrong',uid(9),values[2]],ref)).toThrow();expect(()=>assertProductionQuery('onboarding',PILOT_ONBOARDING_SQL+';select 1',values,ref)).toThrow()});
});
