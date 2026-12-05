import {z} from 'zod';
import {additionalClauseCatalog,validateClauseSelection,type ClauseSelection} from './agreementTemplates';
const id=z.string().uuid(),rev=z.number().int().min(0).max(2147483646);
const feeActions=z.array(z.enum(['introductie','bezichtiging','bod'])).min(1).max(3).refine(x=>x.includes('bod')&&new Set(x).size===x.length);
const clause=z.object({key:z.enum(['c01','c02','c03','c04','c05','c06','c07','c08']),value:z.string().max(4000).optional()}).strict();
const selection=z.object({clauses:z.array(clause).max(8),fee:z.discriminatedUnion('vereist',[
 z.object({vereist:z.literal(false)}).strict(),
 z.object({vereist:z.literal(true),percentageBp:z.number().int().min(1).max(10000),voor:feeActions}).strict()
])}).strict().superRefine((v,ctx)=>{try{validateClauseSelection(v.clauses);if(v.clauses.some(c=>c.value&&(c.value.includes('{{')||c.value.includes('}}'))))throw Error('Ongeldige parameter');}catch{ctx.addIssue({code:'custom',message:'Controleer de geselecteerde NDA-clausules en hun parameters.'});}});
export type ObjectTermsSelection=z.infer<typeof selection>;
export const newObjectTermsSelection=():ObjectTermsSelection=>({clauses:[],fee:{vereist:true,percentageBp:200,voor:['bod']}});
const scope={publicationId:id,objectId:id},expected={expectedPublicationRevision:rev,expectedConfigRevision:rev};
export const objectConfigCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),...scope}).strict(),
 z.object({actie:z.literal('opslaan'),...scope,...expected,selection}).strict(),
 z.object({actie:z.literal('beoordelen'),...scope,...expected,reviewer:z.string().trim().min(1).max(200),reference:z.string().trim().min(1).max(500)}).strict()
]);
export const objectConfigWorkspace=z.object({...scope,publicationRevision:rev,available:z.array(z.object({key:z.string(),version:z.number().int().positive()}).strict()).max(9),
 config:z.object({revision:rev.min(1),selection,sources:z.array(z.object({key:z.string(),releaseId:id,version:z.number().int().positive()}).strict()).max(9),nda:z.string().min(1).max(12000).nullable(),fee:z.string().min(1).max(12000).nullable(),reviewed:z.boolean()}).strict().nullable()
}).strict();
export type ObjectConfigCommand=z.infer<typeof objectConfigCommand>;
export type ObjectConfigWorkspace=z.infer<typeof objectConfigWorkspace>;
export function matchesObjectConfig(c:ObjectConfigCommand,w:ObjectConfigWorkspace){
 if(w.publicationId!==c.publicationId||w.objectId!==c.objectId)return false;
 if(c.actie==='lezen')return true;
 if(w.publicationRevision!==c.expectedPublicationRevision||!w.config)return false;
 if(c.actie==='beoordelen')return w.config.reviewed&&w.config.revision===c.expectedConfigRevision;
 return (w.config.revision===c.expectedConfigRevision+1||w.config.revision===c.expectedConfigRevision)&&JSON.stringify(w.config.selection)===JSON.stringify(c.selection);
}
export function maakObjectConfigClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:ObjectConfigCommand,signal?:AbortSignal)=>{
  const c=objectConfigCommand.parse(cmd);const t=await token();if(!t)throw Error('Geen interne sessie');
  const r=await send('/api/internal/connect/objectvoorwaarden',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Objectvoorwaarden niet bevestigd. Controleer officiële templates en revisie.');
  const w=objectConfigWorkspace.parse(await r.json());if(!matchesObjectConfig(c,w))throw Error('Onjuiste bevestiging');return w;
 };
}
export {additionalClauseCatalog,type ClauseSelection};
