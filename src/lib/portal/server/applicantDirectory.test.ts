// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakApplicantLookup,maakStagingApplicantLookup} from './applicantDirectory';
const external='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internal='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',id='20000000-0000-4000-8000-000000000001',now=()=>Date.parse('2026-11-30T12:00:00Z');
const user={id,email:'Buyer@example.invalid',email_confirmed_at:'2026-11-29T12:00:00Z',is_anonymous:false};
describe('external applicant directory',()=>{
 it('retrieves only a fixed external subject and projects current email',async()=>{
  const read=vi.fn(async()=>user),verify=maakApplicantLookup(external,internal,read,now);
  expect(await verify(internal,id)).toBeNull();expect(await verify(external,'not-a-uuid')).toBeNull();expect(read).not.toHaveBeenCalled();
  expect(await verify(external,id)).toEqual({issuer:external,subject:id,emailVerified:true,email:'buyer@example.invalid'});expect(read).toHaveBeenCalledWith(id);
 });
 it('fails closed on anonymous, banned, missing, mismatched and unconfirmed provider users',async()=>{
  const read=vi.fn(async():Promise<unknown>=>user),verify=maakApplicantLookup(external,internal,read,now);
  for(const u of [null,{...user,id:'other'},{...user,is_anonymous:true},{...user,banned_until:'2027-01-01T00:00:00Z'},{...user,deleted_at:'2026-11-30'}]){read.mockResolvedValue(u);expect(await verify(external,id)).toBeNull();}
  read.mockResolvedValue({...user,email_confirmed_at:null});expect(await verify(external,id)).toMatchObject({emailVerified:false,email:null});
  read.mockRejectedValue(new Error('private details'));expect(await verify(external,id)).toBeNull();
 });
 it('refuses disabled or nonseparate provider configuration before creating a client',()=>{
  expect(()=>maakStagingApplicantLookup({enabled:false,externalIssuer:external,internalIssuer:internal,externalSecret:'sb_secret_test'})).toThrow();
  expect(()=>maakStagingApplicantLookup({enabled:true,externalIssuer:internal,internalIssuer:internal,externalSecret:'sb_secret_test'})).toThrow();
  expect(()=>maakStagingApplicantLookup({enabled:true,externalIssuer:external,internalIssuer:internal,externalSecret:'sb_publishable_test'})).toThrow();
 });
});
