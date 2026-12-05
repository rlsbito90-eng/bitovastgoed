// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {once} from 'node:events';
import {writeFile,mkdir} from 'node:fs/promises';
import {maakBrochureGenerator} from './brochureGeneration';
import {maakBrochureHttp} from './brochureHttp';

const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
describe.skipIf(!enabled)('real PDF generation, PostgreSQL storage and HTTP download',()=>{
 it('generates and downloads the exact same versioned PDF using separate restricted logins',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGUSER).toBe('postgres');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createBrochureGenerationDb}=await import('../../../../portal-server/brochure-generation-db.mjs');
  const {createBrochureDb}=await import('../../../../portal-server/brochure-db.mjs');
  const {createBrochureHttpServer}=await import('../../../../portal-server/brochure-http.mjs');
  const connection={host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci',ciFixture:true};
  const externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
  const origin='https://connect.example.invalid',id='10000000-0000-4000-8000-000000000061';
  const gen=createBrochureGenerationDb({...connection,user:'portal_ci_brochure_generator',password:'fixture_brochure_generator_only'});
  const reader=createBrochureDb({...connection,user:'portal_ci_offer_reader',password:'fixture_offer_reader_only',externalIssuer});
  const handler=maakBrochureHttp({origin,externalIssuer,internalIssuer,allowRequest:async()=>true,verify:async token=>token==='fixture.approved'?{issuer:externalIssuer,subject:'http-approved',emailVerified:true}:token==='fixture.pending'?{issuer:externalIssuer,subject:'http-pending',emailVerified:true}:null,readBrochure:reader.readBrochure});
  const server=createBrochureHttpServer({origin,handler});
  try{
   const input=await gen.load(id,1);expect(input?.propositie.titel).toBe('Testobject');expect(JSON.stringify(input)).not.toContain('internal-only-canary');
   expect(input?.propositie.presentatie.media).toHaveLength(1);
   expect(await gen.readImage(id,1,input!.propositie.presentatie.media[0].id,'0'.repeat(64))).toBeNull();
   expect(await maakBrochureGenerator(gen)(id,1)).toBe('opgeslagen');
   expect(await maakBrochureGenerator(gen)(id,1)).toBe('verouderd');
   server.listen(0,'127.0.0.1');await once(server,'listening');
   const address=server.address();if(!address||typeof address==='string')throw Error('No loopback address');
   const base='http://127.0.0.1:'+address.port+'/api/portal/aanbod/brochure?id='+id+'&revision=1';
   const call=(token:string)=>fetch(base,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}});
   expect((await call('fixture.pending')).status).toBe(404);
   const response=await call('fixture.approved');expect(response.status).toBe(200);expect(response.headers.get('content-type')).toBe('application/pdf');
   const bytes=Buffer.from(await response.arrayBuffer());expect(bytes.subarray(0,5).toString()).toBe('%PDF-');expect(bytes.length).toBeGreaterThan(1000);
   const saved=await reader.readBrochure({issuer:externalIssuer,subject:'http-approved',emailVerified:true},id,1);
   expect(Buffer.from(saved!)).toEqual(bytes);
   // Test artifact only. Never include real objects or account data.
   await mkdir('portal-ci-artifacts',{recursive:true});await writeFile('portal-ci-artifacts/voorbeeld-brochure.pdf',bytes);
  }finally{server.closeAllConnections();if(server.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));await gen.close();await reader.close();}
 },30000);
});
