import {z} from 'zod';
import {templateCatalog} from './agreementTemplateClient';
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
