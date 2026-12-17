import {z} from 'zod';
import {onboardingCommand,onboardingResponse,matchesOnboarding,type OnboardingCommand} from './onboardingContract';
const id=z.string().uuid(),hash=z.string().regex(/^[a-f0-9]{64}$/);
const doc=z.object({releaseId:id,version:z.number().int().positive(),hash,title:z.string().min(1).max(200),text:z.string().min(1).max(12000)}).strict();
export const pilotLegalDocuments=z.object({terms:doc,privacy:doc}).strict().refine(d=>d.terms.releaseId!==d.privacy.releaseId&&d.terms.hash!==d.privacy.hash);
export type PilotLegalDocuments=z.infer<typeof pilotLegalDocuments>;
const reference=z.object({releaseId:id,hash}).strict();
export const legalReferences=z.object({terms:reference,privacy:reference}).strict();
export const pilotLegalAcceptance=legalReferences.extend({termsAccepted:z.literal(true)}).strict();
export function legalDocumentReferences(d:PilotLegalDocuments){return {terms:{releaseId:d.terms.releaseId,hash:d.terms.hash},privacy:{releaseId:d.privacy.releaseId,hash:d.privacy.hash}};}
export const pilotOnboardingCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('bevestigen'),nda:onboardingCommand,legal:pilotLegalAcceptance}).strict()
]).refine(c=>c.actie==='lezen'||c.nda.actie==='bevestigen');
export type PilotOnboardingCommand=z.infer<typeof pilotOnboardingCommand>;
export const pilotLegalEvidence=legalReferences.extend({bewijs:id,ndaBewijs:id,datum:z.string().datetime({offset:true}),termsAccepted:z.literal(true)}).strict();
export const pilotOnboardingResponse=z.object({nda:onboardingResponse,legal:pilotLegalEvidence.nullable()}).strict().refine(r=>r.nda.status==='registratieakkoord'?r.legal!==null&&r.legal.ndaBewijs===r.nda.bewijs:r.legal===null);
export type PilotOnboardingResponse=z.infer<typeof pilotOnboardingResponse>;
export function matchesPilotOnboarding(c:PilotOnboardingCommand,r:PilotOnboardingResponse,d:PilotLegalDocuments){
 if(r.legal){const refs=legalDocumentReferences(d);if(r.legal.terms.releaseId!==refs.terms.releaseId||r.legal.terms.hash!==refs.terms.hash||r.legal.privacy.releaseId!==refs.privacy.releaseId||r.legal.privacy.hash!==refs.privacy.hash)return false;}
 return c.actie==='lezen'||(c.nda.actie==='bevestigen'&&r.legal!==null&&matchesOnboarding(c.nda,r.nda)&&r.legal.terms.releaseId===c.legal.terms.releaseId&&r.legal.terms.hash===c.legal.terms.hash&&r.legal.privacy.releaseId===c.legal.privacy.releaseId&&r.legal.privacy.hash===c.legal.privacy.hash);
}
export function maakPilotOnboardingClient(token:()=>Promise<string|null>,documents:PilotLegalDocuments,send:typeof fetch=fetch){
 const d=pilotLegalDocuments.parse(documents);
 return async(cmd:PilotOnboardingCommand)=>{
  const c=pilotOnboardingCommand.parse(cmd),t=await token();if(!t)throw Error('Geen sessie');
  const response=await send('/api/portal/akkoorden/registratie',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Registratie niet bevestigd');
  const result=pilotOnboardingResponse.parse(await response.json());
  if(!matchesPilotOnboarding(c,result,d))throw Error('Juridisch registratiebewijs niet bevestigd');
  return result;
 };
}
