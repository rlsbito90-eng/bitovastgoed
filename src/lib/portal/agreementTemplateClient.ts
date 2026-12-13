import {z} from 'zod';
import {downloadAgreementPdf} from '../../../portal/receiptContract';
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
  if(cmd.actie==='lezen'&&[500,502,503,504].includes(response.status))throw Error('template_read_temporary');
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Templatebeheer niet beschikbaar');
  const result=templateWorkspaceSchema.parse(await response.json());if(!matchesTemplateCommand(cmd,result))throw Error('Opdracht niet bevestigd');
  return result;
 }};
}

const snapshotId=z.string().uuid();
const hash=z.string().regex(/^[0-9a-f]{64}$/);
const datetime=z.string().datetime({offset:true});
export const documentAdminCommandSchema=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('historie'),key}).strict(),
 z.object({actie:z.literal('vrijgeven'),key,expectedRevision:expectedRevision.min(1),snapshotId,expectedReleaseId:snapshotId.nullable(),bevestigd:z.literal(true)}).strict()
]);
export const documentHistorySchema=z.object({key,items:z.array(z.object({
 snapshotId,conceptRevisie:z.number().int().positive(),titel:z.string().min(1).max(200),tekst:z.string().min(1).max(12000),hash,goedgekeurdOp:datetime,reviewer:z.string().min(1).max(200),reviewReference:z.string().min(1).max(500),
 releaseId:snapshotId.nullable(),versie:z.number().int().positive().nullable(),vrijgegevenOp:datetime.nullable()
}).strict().refine(x=>(x.releaseId===null)===(x.versie===null)&&(x.versie===null)===(x.vrijgegevenOp===null))).max(100)}).strict();
export const documentReleaseSchema=z.object({key,id:snapshotId,versie:z.number().int().positive(),snapshotId,hash,vrijgegevenOp:datetime}).strict();
export type DocumentAdminCommand=z.infer<typeof documentAdminCommandSchema>;
export type DocumentHistory=z.infer<typeof documentHistorySchema>;
export type DocumentRelease=z.infer<typeof documentReleaseSchema>;
export function maakDocumentAdminClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function request(cmd:DocumentAdminCommand){
  const c=documentAdminCommandSchema.parse(cmd);const t=await token();if(!t)throw Error('Geen interne sessie');
  const r=await send('/api/internal/connect/documenten',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error'});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Documentopdracht niet bevestigd. Vernieuw de historie.');
  return r.json();
 }
 return {
  async download(k:string,releaseId:string){const cmd=z.object({key,releaseId:snapshotId}).strict().parse({key:k,releaseId});const t=await token();if(!t)throw Error('Geen interne sessie');await downloadAgreementPdf(t,'/api/internal/connect/document-pdf',cmd,'overeenkomst-'+releaseId+'.pdf',send);},
  async history(k:string){const result=documentHistorySchema.parse(await request({actie:'historie',key:k}));if(result.key!==k)throw Error('Onjuiste historie');return result;},
  async release(cmd:Extract<DocumentAdminCommand,{actie:'vrijgeven'}>){const result=documentReleaseSchema.parse(await request(cmd));if(result.key!==cmd.key||result.snapshotId!==cmd.snapshotId)throw Error('Onjuiste vrijgave');return result;}
 };
}

export const platformActivationCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('activeren'),releaseId:snapshotId,expectedTermsId:snapshotId.nullable(),hash,bevestigd:z.literal(true)}).strict()
]);
export const platformActivationStatus=z.object({latest:z.object({releaseId:snapshotId,versie:z.number().int().positive(),hash}).strict().nullable(),current:z.object({voorwaardenId:snapshotId,versie:z.number().int().positive(),releaseId:snapshotId.nullable(),usable:z.boolean()}).strict().nullable()}).strict();
export const platformActivationResult=z.object({releaseId:snapshotId,voorwaardenId:snapshotId,versie:z.number().int().positive(),hash}).strict();
export type PlatformActivationCommand=z.infer<typeof platformActivationCommand>;
export type PlatformActivationStatus=z.infer<typeof platformActivationStatus>;
export function maakPlatformActivationClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function post(cmd:PlatformActivationCommand){const c=platformActivationCommand.parse(cmd);const t=await token();if(!t)throw Error('Geen interne sessie');const r=await send('/api/internal/connect/platform-activering',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'omit',cache:'no-store',redirect:'error'});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Activering niet bevestigd. Vernieuw de status.');return r.json();}
 return {async status(){return platformActivationStatus.parse(await post({actie:'lezen'}));},async activate(c:Extract<PlatformActivationCommand,{actie:'activeren'}>){const r=platformActivationResult.parse(await post(c));if(r.releaseId!==c.releaseId||r.hash!==c.hash)throw Error('Onjuiste activering');return r;}};
}
