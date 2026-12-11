// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakVersionedTermsHttp} from './versionedTermsHttp';
import {maakInternalPublicationHttp} from './internalPublicationHttp';
import {ownRegistrationProofDownload,relationRegistrationProofDownload} from '../../../../portal/pilotRegistrationProofDownload';
const externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const origin='https://connect.example.invalid',crmOrigin='https://crm.example.invalid';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const own={bewijs:id(5),soort:'juridische_registratie'},relation={...own,relatieId:id(6)};
const ext={issuer:externalIssuer,subject:id(9),emailVerified:true},staff={issuer:internalIssuer,subject:id(10),emailVerified:true};
const pdf=()=>new Response('%PDF-test',{headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store'}});
function setup(enabled:boolean){
 const externalProof=vi.fn(async()=>pdf()),internalProof=vi.fn(async()=>pdf()),legacyOwn=vi.fn(async()=>[]),legacyRelation=vi.fn(async()=>[]);
 const verify=async(t:string)=>t==='ext'?ext:t==='staff'?staff:null;
 const allowRequest=vi.fn(async()=>true);
 const external=maakVersionedTermsHttp({origin,externalIssuer,internalIssuer,verify,allowRequest,platform:async()=>null,object:async()=>null,receipts:legacyOwn,...(enabled?{registrationProof:externalProof}:{})});
 const internal=maakInternalPublicationHttp({origin:crmOrigin,externalIssuer,internalIssuer,verify,allowRequest,execute:async()=>null,receipts:legacyRelation,...(enabled?{registrationProof:internalProof}:{})});
 const call=(isCrm:boolean,body:unknown,token=isCrm?'staff':'ext',source=isCrm?crmOrigin:origin)=>{
 const base=isCrm?crmOrigin:origin,path=isCrm?'/api/internal/connect/relatieakkoord-pdf':'/api/portal/akkoorden/bewijs-pdf';
 return (isCrm?internal:external)(new Request(base+path,{method:'POST',headers:{Origin:source,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 };
 return {call,externalProof,internalProof,legacyOwn,legacyRelation,allowRequest};
}
describe('registration proof download extension',()=>{
 it('is closed without an explicitly configured proof adapter, without legacy fallback',async()=>{
 const s=setup(false);expect((await s.call(false,own)).status).toBe(503);expect((await s.call(true,relation)).status).toBe(503);
 expect(s.legacyOwn).not.toHaveBeenCalled();expect(s.legacyRelation).not.toHaveBeenCalled();
 });
 it('passes only verified actor and exact scope to separate adapters',async()=>{
 const s=setup(true);expect((await s.call(false,own)).headers.get('Content-Type')).toBe('application/pdf');expect((await s.call(true,relation)).status).toBe(200);
 expect(s.externalProof).toHaveBeenCalledWith(ext,id(5));expect(s.internalProof).toHaveBeenCalledWith(staff.subject,id(6),id(5));
 expect(s.legacyOwn).not.toHaveBeenCalled();expect(s.legacyRelation).not.toHaveBeenCalled();
 });
 it('denies cross issuer, extra actor, incorrect origin and rate limit',async()=>{
 const s=setup(true);expect((await s.call(false,own,'staff')).status).toBe(401);expect((await s.call(true,relation,'ext')).status).toBe(401);
 expect((await s.call(false,{...own,subject:id(1)})).status).toBe(400);expect((await s.call(true,{...relation,actor:id(1)})).status).toBe(400);
 expect((await s.call(false,own,'ext',crmOrigin)).status).toBe(403);s.allowRequest.mockResolvedValueOnce(false);expect((await s.call(true,relation)).status).toBe(429);
 expect(s.externalProof).not.toHaveBeenCalled();expect(s.internalProof).not.toHaveBeenCalled();
 });
 it('retains the original receipt route and propagates proof denial',async()=>{
 const s=setup(true);expect((await s.call(false,{bewijs:id(5)})).status).toBe(404);expect((await s.call(true,{bewijs:id(5),relatieId:id(6)})).status).toBe(404);
 s.externalProof.mockRejectedValueOnce(Object.assign(Error('denied'),{code:'42501'}));expect((await s.call(false,own)).status).toBe(404);
 s.internalProof.mockRejectedValueOnce(Object.assign(Error('denied'),{code:'42501'}));expect((await s.call(true,relation)).status).toBe(403);
 expect(ownRegistrationProofDownload.safeParse(relation).success).toBe(false);expect(relationRegistrationProofDownload.safeParse(own).success).toBe(false);
 });
});
