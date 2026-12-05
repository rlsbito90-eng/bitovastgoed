import {z} from 'zod';
const text=z.string().trim().min(1).max(12000);
const feeAction=z.enum(['introductie','bezichtiging','bod']);
export const agreementPolicySchema=z.object({
 nda:z.discriminatedUnion('vereist',[
  z.object({vereist:z.literal(false)}).strict(),
  z.object({vereist:z.literal(true),tekst:text}).strict()
 ]),
 koperfee:z.discriminatedUnion('vereist',[
  z.object({vereist:z.literal(false)}).strict(),
  z.object({vereist:z.literal(true),tekst:text,voor:z.array(feeAction).min(1).max(3).refine(a=>a.includes('bod')&&new Set(a).size===a.length)}).strict()
 ])
}).strict();
export type AgreementPolicy=z.infer<typeof agreementPolicySchema>;
export type AgreementAction='detail'|'media'|'brochure'|'interesse'|'introductie'|'bezichtiging'|'bod';
/** Authorization is a separate prerequisite. An unset policy never means
 * that a fee or NDA is waived. Do not infer from internal fee or mandate. */
export function agreementGate(input:{authorized:boolean;policy:AgreementPolicy|null;ndaAccepted:boolean;feeAccepted:boolean;action:AgreementAction}){
 if(!input.authorized)return 'geen_toegang';
 if(!input.policy)return 'niet_ingesteld';
 if(input.policy.nda.vereist&&!input.ndaAccepted)return 'nda_verplicht';
 if(input.policy.koperfee.vereist&&!input.feeAccepted&&input.policy.koperfee.voor.some(a=>a===input.action))return 'fee_verplicht';
 return 'toegestaan';
}

/** Drafts may be incomplete, unlike released policies. Keep both switches
 * independent; no amount or legal language is invented. */
export const agreementDraftSchema=z.object({
 nda:z.object({vereist:z.boolean(),tekst:z.string().max(12000)}).strict(),
 koperfee:z.object({vereist:z.boolean(),tekst:z.string().max(12000),voor:z.array(feeAction).min(1).max(3).refine(a=>a.includes('bod')&&new Set(a).size===a.length)}).strict()
}).strict();
export type AgreementDraft=z.infer<typeof agreementDraftSchema>;
/** Only use on creation or an as-yet unconfigured concept. Explicit off
 * survives reopening, refresh and other object changes. */
export function maakAgreementConcept(saved?:AgreementDraft|AgreementPolicy|null):AgreementDraft{
 if(saved)return {
  nda:{vereist:saved.nda.vereist,tekst:'tekst' in saved.nda?saved.nda.tekst:''},
  koperfee:{vereist:saved.koperfee.vereist,tekst:'tekst' in saved.koperfee?saved.koperfee.tekst:'',voor:'voor' in saved.koperfee?[...saved.koperfee.voor]:['bezichtiging','bod']}
 };
 return {nda:{vereist:false,tekst:''},koperfee:{vereist:true,tekst:'',voor:['bezichtiging','bod']}};
}
/** Never copy disabled text to a release, never release empty required terms. */
export function finaliseerAgreementConcept(draft:AgreementDraft):AgreementPolicy{
 return agreementPolicySchema.parse({
  nda:draft.nda.vereist?{vereist:true,tekst:draft.nda.tekst}:{vereist:false},
  koperfee:draft.koperfee.vereist?{vereist:true,tekst:draft.koperfee.tekst,voor:draft.koperfee.voor}:{vereist:false}
 });
}
