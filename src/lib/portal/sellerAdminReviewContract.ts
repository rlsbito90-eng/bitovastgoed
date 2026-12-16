import {z} from 'zod';
import {dashboardSummary,dashboardDrillCommand,dashboardDrillPage} from './connectDashboardSummary';
import {intakeFileList} from '../../../portal/sellerIntakeFileContract';
import {adminIntakes,intakeSummary} from '../../../portal/sellerIntakeContract';
import {conversationPage,messageText} from '../../../portal/sellerConversationContract';
import {sellerDossier,sellerPhotos} from '../../../portal/sellerDashboardContract';
const id=z.string().uuid(),revision=z.number().int().min(1).max(2147483646);
export const sellerReleaseProjection=sellerDossier.omit({id:true}).extend({fotos:sellerPhotos.optional()});
export const sellerInboxRow=z.object({accountId:id,releaseId:id,objectId:id,titel:z.string().min(1).max(160),email:z.string().email().max(254),laatsteBericht:z.object({id,richting:z.enum(['verkoper','bito']),samenvatting:z.string().max(180),datum:z.string().datetime()}).strict(),reactieNodig:z.boolean(),meldingToewijzing:z.enum(['niet_toegewezen','aan_mij','andere_beheerder']).optional(),meldingRoute:z.enum(['automatisch','handmatig','niet_ingesteld']).optional(),meldingTeam:z.boolean().optional()}).strict().refine(r=>r.reactieNodig===(r.laatsteBericht.richting==='verkoper'));
export const sellerInbox=z.object({items:z.array(sellerInboxRow).max(100),meer:z.boolean()}).strict().refine(v=>new Set(v.items.map(i=>i.releaseId)).size===v.items.length);
export type SellerInbox=z.infer<typeof sellerInbox>;
export type SellerInboxRow=z.infer<typeof sellerInboxRow>;
export const sellerAdminCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('dashboard_telling')}).strict(),
 dashboardDrillCommand,
 z.object({actie:z.literal('bronnen')}).strict(),
 z.object({actie:z.literal('aanmeldingen')}).strict(),
 z.object({actie:z.literal('aanmelding_bestanden'),intakeId:id}).strict(),
 z.object({actie:z.literal('aanmelding_bestand_overnemen'),intakeId:id,fileId:id,gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('aanmeldingen_telling')}).strict(),
 z.object({actie:z.literal('aanmelding_nieuwe_relatie'),intakeId:id,subject:id,objectId:id.nullable(),gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('aanmelding_verwerken'),intakeId:id,subject:id,relatieId:id,contactId:id,objectId:id.nullable(),gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('aanmelding_afwijzen'),intakeId:id}).strict(),
 z.object({actie:z.literal('inbox'),alleenReactieNodig:z.boolean()}).strict(),
 z.object({actie:z.literal('melding_toewijzen'),accountId:id,releaseId:id,aanMij:z.boolean()}).strict(),
 z.object({actie:z.literal('goedkeuren'),subject:id,relatieId:id,contactId:id,bevoegdheidGecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('vrijgeven'),accountId:id,objectId:id,expectedRevision:revision,projectie:sellerReleaseProjection,toelichtingenDelen:z.literal(true).optional(),gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('gesprek_lezen'),accountId:id,releaseId:id}).strict(),
 z.object({actie:z.literal('bericht_beantwoorden'),accountId:id,releaseId:id,requestId:id,tekst:messageText}).strict(),
 z.object({actie:z.literal('update_delen'),accountId:id,releaseId:id,titel:z.string().trim().min(1).max(100),tekst:z.string().trim().min(1).max(1000),gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('update_intrekken'),accountId:id,releaseId:id,updateId:id}).strict(),
 z.object({actie:z.literal('intrekken'),accountId:id,releaseId:id}).strict(),
 z.object({actie:z.enum(['opschorten','account_intrekken']),accountId:id,expectedRevision:revision}).strict()
]);
export const sellerAdminState=z.object({accounts:z.array(z.object({id,relatieId:id,contactId:id,email:z.string().email().max(254),status:z.enum(['approved','suspended','revoked']),revision,releases:z.array(z.object({id,objectId:id,actief:z.boolean(),titel:z.string().min(1).max(160),updates:z.array(z.object({id,titel:z.string().min(1).max(100),tekst:z.string().min(1).max(1000),datum:z.string().datetime(),actief:z.boolean()}).strict()).max(100).optional()}).strict()).max(100)}).strict()).max(100)}).strict();
const sourceChoice=z.object({id,label:z.string().trim().min(1).max(500)}).strict();
export const sellerSourceDirectory=z.object({applicants:z.array(sourceChoice.extend({relaties:z.array(sourceChoice.extend({contacts:z.array(sourceChoice).max(100)})).max(100)})).max(100),releaseChoices:z.array(sourceChoice.extend({accountId:id,projectie:sellerReleaseProjection})).max(100)}).strict();
export type SellerSourceDirectory=z.infer<typeof sellerSourceDirectory>;
export const sellerAdminResult=z.object({ok:z.literal(true),id:id.optional()}).strict();
export type SellerAdminCommand=z.infer<typeof sellerAdminCommand>;
export type SellerAdminState=z.infer<typeof sellerAdminState>;
export type SellerReleaseProjection=z.infer<typeof sellerReleaseProjection>;
export function maakSellerAdminReviewClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:SellerAdminCommand,signal?:AbortSignal)=>{
  const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele CRM-sessie');
  const r=await send('/api/internal/connect/verkopers-review',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(sellerAdminCommand.parse(cmd)),cache:'no-store',credentials:'omit',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Verkopersbeheer niet beschikbaar');
  const data=await r.json();return cmd.actie==='dashboard_selectie'?dashboardDrillPage.parse(data):cmd.actie==='dashboard_telling'?dashboardSummary.parse(data):cmd.actie==='lezen'?sellerAdminState.parse(data):cmd.actie==='bronnen'?sellerSourceDirectory.parse(data):cmd.actie==='aanmelding_bestanden'?intakeFileList.parse(data):cmd.actie==='aanmeldingen_telling'?intakeSummary.parse(data):cmd.actie==='aanmeldingen'?adminIntakes.parse(data):cmd.actie==='inbox'?sellerInbox.parse(data):cmd.actie==='gesprek_lezen'?conversationPage.parse(data):sellerAdminResult.parse(data);
 };
}
