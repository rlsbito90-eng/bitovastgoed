import {z} from 'zod';
import {templateDraftSchema,templateKinds,templateLabels,additionalClauseCatalog} from './agreementTemplates';
const key=z.string().regex(/^[a-z][a-z0-9_]{0,79}$/);
const expectedRevision=z.number().int().min(0).max(2147483646);
export const templateCommandSchema=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),key}).strict(),
 z.object({actie:z.literal('opslaan'),key,expectedRevision,kind:z.enum(templateKinds),language:z.enum(['nl','en']),title:z.string().trim().min(1).max(200),text:z.string().max(12000)}).strict(),
 z.object({actie:z.literal('beoordeling_registreren'),key,expectedRevision,reviewer:z.string().trim().min(1).max(200),reviewReference:z.string().trim().min(1).max(500)}).strict(),
 z.object({actie:z.literal('goedkeuren'),key,expectedRevision}).strict(),
]);
export const templateWorkspaceSchema=z.object({
 key,concept:templateDraftSchema.nullable(),beoordeeld:z.boolean(),
 laatsteVersie:z.object({id:z.string().uuid(),versie:z.number().int().positive(),conceptRevisie:z.number().int().positive(),hash:z.string().regex(/^[0-9a-f]{64}$/),goedgekeurdOp:z.string().datetime({offset:true})}).strict().nullable(),
}).strict().refine(x=>x.concept?x.concept.key===x.key&&(!x.laatsteVersie||x.laatsteVersie.conceptRevisie<=x.concept.revision):!x.beoordeeld&&x.laatsteVersie===null);
export type TemplateCommand=z.infer<typeof templateCommandSchema>;
export type TemplateWorkspace=z.infer<typeof templateWorkspaceSchema>;
export type TemplateClient={request(command:TemplateCommand,signal?:AbortSignal):Promise<TemplateWorkspace>};
export const templateCatalog=[
 ...templateKinds.filter(k=>k!=='object_nda_clause').map(kind=>({key:kind+'_nl',kind,title:templateLabels[kind],language:'nl' as const})),
 ...additionalClauseCatalog.map(c=>({key:'object_nda_'+c.key+'_nl',kind:'object_nda_clause' as const,title:c.title,language:'nl' as const})),
];
export function matchesTemplateCommand(c:TemplateCommand,w:TemplateWorkspace){
 if(c.key!==w.key)return false;
 if(c.actie==='lezen')return true;
 if(!w.concept)return false;
 if(c.actie==='opslaan')return w.concept.kind===c.kind&&w.concept.language===c.language&&w.concept.title===c.title&&w.concept.text===c.text&&
 (w.concept.revision===c.expectedRevision+1||w.concept.revision===c.expectedRevision);
 if(w.concept.revision!==c.expectedRevision||!w.beoordeeld)return false;
 return c.actie!=='goedkeuren'||w.laatsteVersie?.conceptRevisie===c.expectedRevision;
}
export function maakTemplateClient(token:()=>Promise<string|null>,send:typeof fetch=fetch):TemplateClient{
 return {async request(command,signal){
  const cmd=templateCommandSchema.parse(command);const t=await token();if(!t)throw Error('Geen interne sessie');
  const response=await send('/api/internal/connect/templates',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(response.status===409)throw Error('De revisie is gewijzigd. Kopieer je wijzigingen en laad het document opnieuw.');
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Templatebeheer niet beschikbaar');
  const result=templateWorkspaceSchema.parse(await response.json());if(!matchesTemplateCommand(cmd,result))throw Error('Opdracht niet bevestigd');
  return result;
 }};
}
