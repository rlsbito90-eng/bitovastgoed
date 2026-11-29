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
