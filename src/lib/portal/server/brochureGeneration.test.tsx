// @vitest-environment node
import {describe,it,expect,vi} from 'vitest';
import {maakBrochureGenerator,type BrochureGenerationStore} from './brochureGeneration';
import {maakBrochureJobWorker} from './brochureJobWorker';
const id='00000000-0000-4000-8000-000000000001',fingerprint='a'.repeat(64);
const input={propositie:{id,revision:3,titel:'Testobject',regio:'Testregio',vastgoedtype:'Bedrijfspand',samenvatting:'Testomschrijving',vraagprijs:500000,jaarhuur:null,oppervlakte:300,verhuursituatie:null,strategie:null},fingerprint,datum:'2026-11-29'};
function setup(){
 const load=vi.fn(async()=>input as Awaited<ReturnType<BrochureGenerationStore['load']>>);
 const readImage=vi.fn(async()=>null);
 const save=vi.fn(async(_id:string,_revision:number,_fingerprint:string,_bytes:Uint8Array,_lease?:string)=>true);
 return {load,readImage,save,generate:maakBrochureGenerator({load,readImage,save})};
}
describe('server brochure generation',()=>{
 it('renders a real PDF, saves only the pinned version and fingerprint',async()=>{
  const s=setup();expect(await s.generate(id,3)).toBe('opgeslagen');
  const [savedId,rev,hash,bytes]=s.save.mock.calls[0];
  expect([savedId,rev,hash]).toEqual([id,3,fingerprint]);expect(Buffer.from(bytes).subarray(0,5).toString()).toBe('%PDF-');expect(bytes.length).toBeGreaterThan(1000);
 });
 it('passes the claimed lease to PDF storage and completes the same job',async()=>{
  const s=setup();
  const job={id,revision:3,lease:'00000000-0000-4000-8000-000000000099'};
  const finish=vi.fn(async(_job:typeof job)=>'gereed' as const);
  expect(await maakBrochureJobWorker({claim:async()=>job,finish},s.generate)()).toBe('gereed');
  expect(s.save.mock.calls[0][4]).toBe(job.lease);
  expect(finish).toHaveBeenCalledWith(job);
  s.save.mockClear();
  expect(await s.generate(id,3,'invalid')).toBe('niet_beschikbaar');
  expect(s.save).not.toHaveBeenCalled();
 });
 it('does not store a stale release or silently report success',async()=>{
  const s=setup();s.load.mockResolvedValueOnce(null);expect(await s.generate(id,3)).toBe('niet_beschikbaar');expect(s.save).not.toHaveBeenCalled();
  s.save.mockResolvedValueOnce(false);expect(await s.generate(id,3)).toBe('verouderd');
 });
});
