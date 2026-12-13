import {z} from 'zod';
export type TypedRuntimeMode='voorbereiding'|'typed_v1'|'geblokkeerd';
export const TYPED_RUNTIME_MODE_HEADER='X-Bito-Connect-Terms-Mode';
export function readTypedRuntimeMode(value:string|null):TypedRuntimeMode|undefined{
 if(value===null)return undefined;
 return value==='voorbereiding'||value==='typed_v1'?value:'geblokkeerd';
}
const id=z.string().uuid(),rev=z.number().int().min(0).max(2147483646),positive=rev.min(1);
const field=z.string().min(1).max(4000).refine(v=>v.trim()===v&&!/[\[\]{}]/.test(v));
export const STANDARD_TYPED_PAYMENT='Binnen 14 kalenderdagen na het passeren van de notariële leveringsakte, op basis van de factuur.' as const;
export const typedClauseKeys=['c01','c02','c03','c04','c05','c06','c07'] as const;
const actions=z.array(z.enum(['bod','bezichtiging','introductie'])).min(1).max(3).refine(a=>a.includes('bod')&&new Set(a).size===a.length&&a.join(',')===[...a].sort().join(','));
const bp=z.number().int().min(1).max(10000);
const clause=z.object({key:z.enum(typedClauseKeys),releaseId:id,values:z.record(z.string(),z.union([field,z.number().int().min(1).max(30)]))}).strict().superRefine((c,ctx)=>{
 const k=c.key==='c03'?'document_scope':c.key==='c05'?'recipient_scope':c.key==='c06'?'confidentiality_years':null;
 const value=k?c.values[k]:undefined;
 if(Object.keys(c.values).length!==(k?1:0)||(k&&(c.key==='c06'?typeof value!=='number':typeof value!=='string')))ctx.addIssue({code:'custom',message:'Onjuiste NDA-parameter'});
});
const fee=z.discriminatedUnion('vereist',[
 z.object({vereist:z.literal(false)}).strict(),
 z.object({vereist:z.literal(true),percentageBp:bp,voor:actions,releaseId:id,values:z.object({transaction_scope:field,buyer_work:field,fee_bp:bp,fee_basis:field,payment:z.literal(STANDARD_TYPED_PAYMENT)}).strict()}).strict()
]);
export const typedSelection=z.object({schema:z.literal('typed_v1'),publicationId:id,objectId:id,roleRevision:positive,operatorRevision:positive,side:z.enum(['koper','verkoper']),clauses:z.array(clause).max(7),fee}).strict().superRefine((s,ctx)=>{
 if(new Set(s.clauses.map(c=>c.key)).size!==s.clauses.length||(s.side==='koper')!==s.fee.vereist||(s.fee.vereist&&s.fee.percentageBp!==s.fee.values.fee_bp))ctx.addIssue({code:'custom',message:'Bemiddelingsrol, clausules of courtage komen niet overeen'});
});
export type TypedSelection=z.infer<typeof typedSelection>;
const scope={publicationId:id,objectId:id},expected={expectedPublicationRevision:rev,expectedConfigRevision:rev};
export const typedConfigCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),...scope}).strict(),
 z.object({actie:z.literal('opslaan'),...scope,...expected,selection:typedSelection}).strict(),
 z.object({actie:z.literal('beoordelen'),...scope,...expected,reviewer:z.string().trim().min(1).max(200),reference:z.string().trim().min(1).max(500)}).strict()
]);
export type TypedConfigCommand=z.infer<typeof typedConfigCommand>;
const hash=z.string().regex(/^[0-9a-f]{64}$/);
export const typedConfigWorkspace=z.object({...scope,publicationRevision:rev,configRevision:rev,
 legalContext:z.object({roleRevision:positive,operatorRevision:positive,side:z.enum(['koper','verkoper']),buyerReleaseId:id.nullable()}).strict(),
 available:z.array(z.object({key:z.string(),version:positive,releaseId:id}).strict()).max(8),
 config:z.object({revision:positive,selection:typedSelection,sources:z.array(z.object({key:z.string(),releaseId:id,version:positive,snapshotId:id,reviewId:id,sourceHash:hash,titleHash:hash,renderedHash:hash,operatorRevision:positive}).strict()).max(8),nda:z.string().min(1).max(12000).nullable(),fee:z.string().min(1).max(12000).nullable(),current:z.boolean(),reviewed:z.boolean()}).strict().nullable()
}).strict().superRefine((w,ctx)=>{
 const c=w.config;
 if((w.legalContext.side==='koper')!==(w.legalContext.buyerReleaseId!==null)||(c&&(c.revision!==w.configRevision||c.selection.publicationId!==w.publicationId||c.selection.objectId!==w.objectId||(c.reviewed&&!c.current)||(c.current&&!matchesTypedScope(c.selection,w)))))ctx.addIssue({code:'custom',message:'Onjuiste voorwaardencontext'});
});
export type TypedConfigWorkspace=z.infer<typeof typedConfigWorkspace>;
export function matchesTypedScope(s:TypedSelection,w:Pick<TypedConfigWorkspace,'publicationId'|'objectId'|'legalContext'|'available'>){
 return s.publicationId===w.publicationId&&s.objectId===w.objectId&&s.roleRevision===w.legalContext.roleRevision&&s.operatorRevision===w.legalContext.operatorRevision&&s.side===w.legalContext.side&&s.clauses.every(c=>w.available.some(a=>a.key==='object_nda_'+c.key+'_nl'&&a.releaseId===c.releaseId))&&(!s.fee.vereist||s.fee.releaseId===w.legalContext.buyerReleaseId);
}
export function canonicalTyped(v:unknown):string{
 if(v===null||typeof v!=='object')return JSON.stringify(v)??'null';
 if(Array.isArray(v))return '['+v.map(canonicalTyped).join(',')+']';
 const o=v as Record<string,unknown>;return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonicalTyped(o[k])).join(',')+'}';
}
export function matchesTypedCommand(c:TypedConfigCommand,w:TypedConfigWorkspace){
 if(c.publicationId!==w.publicationId||c.objectId!==w.objectId)return false;
 if(c.actie==='lezen')return true;
 if(w.publicationRevision!==c.expectedPublicationRevision||!w.config?.current)return false;
 if(c.actie==='beoordelen')return w.config.reviewed&&w.configRevision===c.expectedConfigRevision;
 return matchesTypedScope(c.selection,w)&&canonicalTyped(c.selection)===canonicalTyped(w.config.selection)&&(w.configRevision===c.expectedConfigRevision||w.configRevision===c.expectedConfigRevision+1);
}
export function maakTypedObjectConfigClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:TypedConfigCommand,signal?:AbortSignal)=>{
  const c=typedConfigCommand.parse(cmd),t=await token();if(!t)throw Error('Geen interne sessie');
  const r=await send('/api/internal/connect/objectvoorwaarden',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json')){
   const generic='Voorwaarden niet bevestigd. Controleer bemiddelingsrol, mandaat, officiële documenten en revisie.';
   let code:unknown;try{code=(await r.json())?.reason;}catch{/* No raw error disclosure. */}
   const messages:Record<string,string>={rol:'Leg de actuele bemiddelingsrol en verkopende partij vast en laat deze juridisch bevestigen.',mandaat:'Controleer het actuele verkopersmandaat en de publicatietoestemming.',documenten:'De toepasselijke officiële documentversie ontbreekt of is gewijzigd.',bedrijfsprofiel:'Controleer de centrale bedrijfsgegevens.',conflict:'De juridische opdracht of courtage is gewijzigd; herbeoordeling is nodig.',overgang:'De juridische versie wordt nog voorbereid. Vernieuw het dossier voordat je verdergaat.'};
   throw Error(typeof code==='string'&&Object.hasOwn(messages,code)?messages[code]:generic);
  }
  const w=typedConfigWorkspace.parse(await r.json());if(!matchesTypedCommand(c,w))throw Error('Onjuiste bevestiging');return w;
 };
}
