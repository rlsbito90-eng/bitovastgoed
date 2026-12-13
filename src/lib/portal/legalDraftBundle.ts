import {z} from 'zod';
import {templateCatalog,templateWorkspaceSchema,type TemplateClient,type TemplateWorkspace} from './agreementTemplateClient';
import {templateDraftSchema} from './agreementTemplates';

// Local file import, never a server command or proof of approval.
// Accept only known catalog entries, with no release, review or approval fields.
export const LEGAL_DRAFT_BUNDLE_MAX_BYTES=256*1024;
const entry=templateDraftSchema.omit({revision:true}).strict().refine(d=>d.text.trim().length>0);
const schema=z.object({
 format:z.literal('bito-connect-draft-bundle-v1'),
 status:z.literal('concept'),
 documents:z.array(entry).min(1).max(templateCatalog.length)
}).strict().superRefine((bundle,ctx)=>{
 const seen=new Set<string>();
 for(const [i,d] of bundle.documents.entries()){
  const expected=templateCatalog.find(c=>c.key===d.key);
  if(seen.has(d.key)||!expected||expected.kind!==d.kind||expected.language!==d.language)
   ctx.addIssue({code:'custom',path:['documents',i],message:'Onbekend, dubbel of onjuist document'});
  seen.add(d.key);
 }
});
export type LegalDraftBundle=z.infer<typeof schema>;
export function parseLegalDraftBundle(raw:string):LegalDraftBundle{
 if(typeof raw!=='string'||new TextEncoder().encode(raw).byteLength>LEGAL_DRAFT_BUNDLE_MAX_BYTES)throw Error('Conceptbestand te groot');
 return schema.parse(JSON.parse(raw));
}
export function importedDraftFor(bundle:LegalDraftBundle|null,key:string){
 return bundle?.documents.find(d=>d.key===key)??null;
}
// Advisory signal only, not a legal review or approval decision.
export function unresolvedDraftFields(text:string){
 return [...new Set(text.match(/\[[^\[\]\r\n]{1,500}\]/g)??[])];
}

export type LegalImportReport={saved:string[];skipped:string[]};
function checkedWorkspace(raw:unknown,key:string):TemplateWorkspace{
 const w=templateWorkspaceSchema.parse(raw);
 if(w.key!==key)throw Error('Document komt niet overeen');
 return w;
}
/** Explicit internal concept-only batch. Read all targets first, preserve every
 * existing document, and use optimistic revision zero for each missing one.
 * An interrupted/uncertain write is never retried automatically. The caller
 * must reload; prior confirmed writes are deliberately not rolled back. */
export async function importMissingLegalDrafts(client:TemplateClient,bundle:LegalDraftBundle,signal:AbortSignal,onProgress:(report:LegalImportReport)=>void=()=>{}):Promise<LegalImportReport>{
 const documents=parseLegalDraftBundle(JSON.stringify(bundle)).documents;
 const report:LegalImportReport={saved:[],skipped:[]};
 const progress=()=>onProgress({saved:[...report.saved],skipped:[...report.skipped]});
 const check=()=>{if(signal.aborted)throw Error('Import onderbroken');};
 const missing:typeof documents=[];
 for(const d of documents){
  check();
  const w=checkedWorkspace(await client.request({actie:'lezen',key:d.key},signal),d.key);
  check();
  if(w.concept){report.skipped.push(d.key);progress();}
  else missing.push(d);
 }
 for(const d of missing){
  check();
  const saved=checkedWorkspace(await client.request({actie:'opslaan',...d,expectedRevision:0},signal),d.key);
  check();
  const verify=(w:TemplateWorkspace)=>w.concept?.revision===1&&w.concept.key===d.key&&w.concept.kind===d.kind&&w.concept.language===d.language&&w.concept.title===d.title&&w.concept.text===d.text&&!w.beoordeeld&&w.laatsteVersie===null;
  if(!verify(saved))throw Error('Conceptregistratie niet bevestigd');
  const reread=checkedWorkspace(await client.request({actie:'lezen',key:d.key},signal),d.key);
  check();
  if(!verify(reread))throw Error('Conceptregistratie niet teruggelezen');
  report.saved.push(d.key);progress();
 }
 return report;
}
