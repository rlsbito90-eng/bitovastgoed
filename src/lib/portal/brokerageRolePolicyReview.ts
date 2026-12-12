import {z} from 'zod';
import {suggestedCommercialFeeBp} from '../courtageStaffel';

/** Pure REVIEW contract. Facts must be obtained from independently verified,
 * current database records, never from browser assertions. No release, SQL,
 * agreement creation, payment entitlement or production authorization here. */
const id=z.string().uuid();
const revision=z.number().int().min(1).max(2147483646);
const side=z.enum(['koper','verkoper']);
const bound=z.object({objectId:id,roleRevision:revision,partyId:id,referenceId:id,verified:z.literal(true)}).strict();
const roleSchema=z.object({
 objectId:id,revision,sellerId:id,role:z.enum(['onbekend','koper','verkoper']),
 choiceConfirmed:z.boolean(),conflictReviewed:z.boolean(),changePending:z.boolean(),
 publicationPermission:bound.nullable(),sellerEngagement:bound.nullable(),sellerFee:bound.nullable(),
 // Includes known active or unresolved incompatible mandates, not merely fee rows.
 incompatibleSellerObligation:z.boolean(),incompatibleBuyerObligation:z.boolean(),
 buyerFeeRequired:z.boolean(),
 buyerTermsVersionId:id.nullable()
}).strict();
const buyerSchema=z.object({partyId:id,engagement:bound.nullable(),fee:bound.extend({termsVersionId:id}).strict().nullable()}).strict();
export type BrokerageRoleFacts=z.infer<typeof roleSchema>;
export type BuyerRoleFacts=z.infer<typeof buyerSchema>;
type Decision='toegestaan'|'rol_niet_bevestigd'|'herbeoordeling_verplicht'|'publicatietoestemming_verplicht'|'verkopersopdracht_verplicht'|'verkopersfee_verplicht'|'tegenstrijdige_opdracht'|'koperfee_onjuist'|'koperopdracht_verplicht'|'koperfee_verplicht';

function matches(f:z.infer<typeof bound>|null,s:BrokerageRoleFacts,partyId:string){
 return !!f&&f.objectId===s.objectId&&f.roleRevision===s.revision&&f.partyId===partyId;
}
export function reviewPublicationRole(raw:unknown):Decision{
 const p=roleSchema.safeParse(raw);
 if(!p.success)return 'rol_niet_bevestigd';
 const s=p.data;
 if(s.role==='onbekend'||!s.choiceConfirmed)return 'rol_niet_bevestigd';
 if(!s.conflictReviewed||s.changePending)return 'herbeoordeling_verplicht';
 if(!matches(s.publicationPermission,s,s.sellerId))return 'publicatietoestemming_verplicht';
 if(s.role==='verkoper'){
  if(s.incompatibleBuyerObligation)return 'tegenstrijdige_opdracht';
  if(s.buyerFeeRequired||s.buyerTermsVersionId!==null)return 'koperfee_onjuist';
  if(!matches(s.sellerEngagement,s,s.sellerId))return 'verkopersopdracht_verplicht';
  if(!matches(s.sellerFee,s,s.sellerId))return 'verkopersfee_verplicht';
 }else{
  if(s.incompatibleSellerObligation||s.sellerEngagement!==null||s.sellerFee!==null)return 'tegenstrijdige_opdracht';
  if(!s.buyerFeeRequired||s.buyerTermsVersionId===null)return 'koperfee_onjuist';
 }
 return 'toegestaan';
}
/** A buyer need not be known when publishing. Before a buyer-side bid,
 * require that buyer's own current engagement and exact fee terms. */
export function reviewBidRole(raw:unknown,buyerRaw:unknown):Decision{
 const gate=reviewPublicationRole(raw);if(gate!=='toegestaan')return gate;
 const s=roleSchema.parse(raw);
 const p=buyerSchema.safeParse(buyerRaw);
 if(!p.success||p.data.partyId===s.sellerId)return 'tegenstrijdige_opdracht';
 const b=p.data;
 if(s.role==='verkoper')return b.engagement!==null||b.fee!==null?'tegenstrijdige_opdracht':'toegestaan';
 if(!matches(b.engagement,s,b.partyId))return 'koperopdracht_verplicht';
 if(!matches(b.fee,s,b.partyId)||b.fee?.termsVersionId!==s.buyerTermsVersionId)return 'koperfee_verplicht';
 return 'toegestaan';
}
/** Suggested only. Never recalculate existing or agreed fees on role change. */
export function reviewRoleFeeSuggestion(role:unknown,value:number|null){
 const p=side.safeParse(role);if(!p.success)return null;
 const percentageBp=suggestedCommercialFeeBp(value);
 return percentageBp===null?null:{payerSide:p.data,percentageBp};
}
