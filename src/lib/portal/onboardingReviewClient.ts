import {z} from 'zod';
import {onboardingParty} from '../../../portal/onboardingContract';
const id=z.string().uuid(),revision=z.number().int().nonnegative().max(2147483647),hash=z.string().regex(/^[a-f0-9]{64}$/),date=z.string().datetime({offset:true});
export const reviewRead=z.object({actie:z.literal('lezen'),accountId:id}).strict();
export const reviewApprove=z.object({actie:z.literal('goedkeuren'),accountId:id,expectedRevision:revision,bewijs:id,relatieId:id,contactpersoonId:id,partij:onboardingParty,bevoegdheidGecontroleerd:z.literal(true),partijGecontroleerd:z.literal(true),referentie:z.string().trim().min(1).max(500),vervangAkkoordbewijs:id.optional()}).strict();
export const reviewCorrection=z.object({actie:z.literal('correctie'),accountId:id,expectedRevision:revision,bewijs:id,reden:z.enum(['partijgegevens','vertegenwoordiger','bevoegdheid','overig']),referentie:z.string().trim().min(1).max(500)}).strict();
export const onboardingCorrection=z.object({accountId:id,revision,status:z.literal('in_beoordeling'),vervangenBewijs:id,correctie:id}).strict();
export type OnboardingCorrection=z.infer<typeof onboardingCorrection>;
export type OnboardingCorrectionCommand=z.infer<typeof reviewCorrection>;
export const reactivationRead=z.object({actie:z.literal('heractivatie_lezen'),accountId:id}).strict();
export const reactivationCommand=z.object({actie:z.literal('heractiveren'),accountId:id,expectedRevision:revision,registratiebewijs:id,akkoordbewijs:id,relatieId:id,contactpersoonId:id,partij:onboardingParty,ongewijzigdGecontroleerd:z.literal(true),referentie:z.string().trim().min(1).max(500)}).strict();
export const reactivationWorkspace=z.object({accountId:id,revision,bewijs:z.object({registratiebewijs:id,akkoordbewijs:id,relatieId:id,contactpersoonId:id,partij:onboardingParty,datum:date,versie:id,hash}).strict().nullable()}).strict();
export const onboardingReviewCommand=z.discriminatedUnion('actie',[reviewRead,reviewApprove,reviewCorrection,reactivationRead,reactivationCommand]);
export const onboardingReviewWorkspace=z.object({accountId:id,revision,bewijs:z.object({id,partij:onboardingParty,versie:id,hash,datum:date,actueel:z.boolean()}).strict().nullable(),vervanging:z.object({akkoordbewijs:id,relatieId:id,contactpersoonId:id,bewijsrevisie:z.number().int().positive(),zelfdePartij:z.boolean()}).strict().optional()}).strict();
export const onboardingApproval=z.object({accountId:id,revision,status:z.literal('goedgekeurd'),registratiebewijs:id,akkoordbewijs:id,akkoordOp:date}).strict();
export const reactivationResult=onboardingApproval.extend({heractivatie:id}).strict();
export type ReactivationCommand=z.infer<typeof reactivationCommand>;
export type ReactivationWorkspace=z.infer<typeof reactivationWorkspace>;
export type ReactivationResult=z.infer<typeof reactivationResult>;
export type OnboardingReviewCommand=z.infer<typeof onboardingReviewCommand>;
export type OnboardingReviewWorkspace=z.infer<typeof onboardingReviewWorkspace>;
export type OnboardingApproval=z.infer<typeof onboardingApproval>;
export type OnboardingReviewApprove=z.infer<typeof reviewApprove>;
export function maakOnboardingReviewClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function post(cmd:OnboardingReviewCommand){const c=onboardingReviewCommand.parse(cmd),t=await token();if(!t)throw Error('Geen interne sessie');const r=await send('/api/internal/connect/onboarding-review',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Beoordeling niet bevestigd. Vernieuw het dossier.');return r.json();}
 return {async readReactivation(accountId:string){const w=reactivationWorkspace.parse(await post({actie:'heractivatie_lezen',accountId}));if(w.accountId!==accountId)throw Error('Onjuist dossier');return w;},async reactivate(cmd:ReactivationCommand){const w=reactivationResult.parse(await post(cmd));if(w.accountId!==cmd.accountId||w.revision!==cmd.expectedRevision+1||w.registratiebewijs!==cmd.registratiebewijs||w.akkoordbewijs!==cmd.akkoordbewijs)throw Error('Onjuiste heractivatiebevestiging');return w;},async read(accountId:string){const w=onboardingReviewWorkspace.parse(await post({actie:'lezen',accountId}));if(w.accountId!==accountId)throw Error('Onjuist dossier');return w;},async correct(cmd:OnboardingCorrectionCommand){const w=onboardingCorrection.parse(await post(cmd));if(w.accountId!==cmd.accountId||w.revision!==cmd.expectedRevision+1||w.vervangenBewijs!==cmd.bewijs)throw Error('Onjuiste correctiebevestiging');return w;},async approve(cmd:OnboardingReviewApprove){const w=onboardingApproval.parse(await post(cmd));if(w.accountId!==cmd.accountId||w.revision!==cmd.expectedRevision+1||w.registratiebewijs!==cmd.bewijs)throw Error('Onjuiste bevestiging');return w;}};
}
