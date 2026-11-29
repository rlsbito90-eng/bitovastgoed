// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {maakBrochureJobWorker} from './brochureJobWorker';
import {maakBrochureGenerator} from './brochureGeneration';
const enabled=process.env.BITO_PORTAL_GENERATION_CI==='1';
describe.skipIf(!enabled)('automatic generation job after internal release',()=>{
 it('claims once, retries a failure, renders and stores the exact released version',async()=>{
  expect(process.env.PGHOST).toBe('127.0.0.1');expect(process.env.PGDATABASE).toBe('portal_ci');expect(process.env.PGUSER).toBe('postgres');expect(process.env.PGPASSWORD).toBe('disposable_ci_only');
  const {createBrochureGenerationDb}=await import('../../../../portal-server/brochure-generation-db.mjs');
  const {default:postgres}=await import('../../../../portal-server/node_modules/postgres/src/index.js');
  const cfg={host:'127.0.0.1',port:Number(process.env.PGPORT),database:'portal_ci'};
  const db=createBrochureGenerationDb({...cfg,user:'portal_ci_brochure_generator',password:'fixture_brochure_generator_only',ciFixture:true});
  const admin=postgres({...cfg,username:'postgres',password:'disposable_ci_only',max:1});
  try{
   const job=await db.claim();expect(job).toBeTruthy();expect(job!.revision).toBe(6);
   expect(await db.claim()).toBeNull();expect(await db.finish({...job!,lease:'00000000-0000-4000-8000-000000000001'})).toBe('verouderd');
   expect(await db.finish(job!)).toBe('wachtrij');expect(await db.claim()).toBeNull();
   await admin`update bito_portal_private.brochure_jobs set next_attempt=now() where publication_id=${job!.id}`;
   expect(await maakBrochureJobWorker(db,maakBrochureGenerator(db))()).toBe('gereed');
   expect(await db.claim()).toBeNull();
   const rows=await admin`select j.status,j.attempts,substring(b.data from 1 for 5) as signature from bito_portal_private.brochure_jobs j join bito_portal_private.released_brochures b on b.publication_id=j.publication_id and b.revision=j.revision where j.publication_id=${job!.id}`;
   expect(rows[0].status).toBe('gereed');expect(rows[0].attempts).toBe(2);expect(Buffer.from(rows[0].signature).toString()).toBe('%PDF-');
  }finally{await db.close();await admin.end({timeout:5});}
 },30000);
});
