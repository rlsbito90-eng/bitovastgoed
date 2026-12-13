// Read-only internal object bundle; no persisted agreement, role write, or release.
import {z} from 'zod';
import {juridischeHoedanigheidSchema,juridischeHoedanigheidLabels,voorstelJuridischeHoedanigheid} from '@/lib/relaties/juridischeHoedanigheid';
import type {Relatie} from '@/data/mock-data';
import {makeLegalDraftPreview,operatorProfileSchema,type LegalPreviewKey} from './legalDraftBundlePreview';
import {templateWorkspaceSchema,type TemplateClient} from './agreementTemplateClient';
import {validateOperatorResult,type OperatorPort} from './legalDraftBundleOperatorProfile';
import {brokerageCommand,validateBrokerageResult,type BrokerageClient,type BrokerageSummary} from './brokerageRegisterContract';
import {brokerageRoundedShare} from './brokerageMoney';
import {splitPaymentSchema,splitPaymentText,applySplitPaymentVariant,fullSigningPaymentSchema,FULL_SIGNING_PAYMENT,applyFullSigningPaymentVariant} from './legalDraftBundleObjectDefaults';
import {additionalClauseCatalog,validateClauseSelection,type ClauseSelection} from './agreementTemplates';
const id=z.string().uuid();
const line=z.string().trim().min(1).max(500).refine(v=>!/[\[\]{}\x00-\x1f\x7f]/u.test(v));
const term=z.string().trim().min(1).max(2000).refine(v=>!/[\[\]{}\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(v));
const nullable=z.string().nullable();
export const OBJECT_PREVIEW_COLUMNS='id,objectnaam,adres,postcode,plaats,verkoper_relatie_id,eigenaar_relatie_id,is_archived,soft_deleted_at,updated_at';
export const PARTY_PREVIEW_COLUMNS='id,bedrijfsnaam,kvk_nummer,vestigingsadres,vestigingspostcode,vestigingsplaats,vestigingsland,contactpersoon,soft_deleted_at,updated_at,juridische_hoedanigheid';
export const objectPreviewRow=z.object({id,objectnaam:z.string(),adres:nullable,postcode:nullable,plaats:nullable,verkoper_relatie_id:id.nullable(),eigenaar_relatie_id:id.nullable(),is_archived:z.boolean(),soft_deleted_at:z.null(),updated_at:z.string().min(1)}).strict();
export const partyPreviewRow=z.object({id,bedrijfsnaam:z.string(),kvk_nummer:nullable,vestigingsadres:nullable,vestigingspostcode:nullable,vestigingsplaats:nullable,vestigingsland:nullable,contactpersoon:nullable,soft_deleted_at:z.null(),updated_at:z.string().min(1),juridische_hoedanigheid:juridischeHoedanigheidSchema.nullable().optional()}).strict();
export type ObjectPreviewRow=z.infer<typeof objectPreviewRow>;
export type PartyPreviewRow=z.infer<typeof partyPreviewRow>;
export const partyDisplayName=(p:PartyPreviewRow)=>p.bedrijfsnaam.trim()||p.contactpersoon?.trim()||'Relatie zonder naam – '+p.id.slice(0,8);
// A single primary contact is a proposed name only, not verified legal authority.
export function primaryContactName(raw:unknown,relationId:string){const rows=z.array(z.object({relatie_id:id,naam:z.string(),is_primair:z.literal(true)}).strict()).max(2).parse(raw);if(rows.some(r=>r.relatie_id!==relationId))throw Error('party_contact_scope_mismatch');return rows.length===1?rows[0].naam.trim()||null:null;}
export type ObjectPreviewPorts={
 object:(objectId:string,signal:AbortSignal)=>Promise<unknown>;
 party:(relationId:string,signal:AbortSignal)=>Promise<unknown>;
 brokerage:BrokerageClient;operator:OperatorPort;templates:TemplateClient;
};
const identitySupplement=z.object({kvk_nummer:z.string().regex(/^[0-9]{8}$/).optional(),vestigingsadres:line.optional(),vestigingsplaats:line.optional()}).strict();
export type PartyIdentitySupplement=z.infer<typeof identitySupplement>;
export const supplementalIdentityFields=['kvk_nummer','vestigingsadres','vestigingsplaats'] as const;
export type SupplementalIdentityField=typeof supplementalIdentityFields[number];
export const partyCapacitySchema=juridischeHoedanigheidSchema;
export type PartyCapacity=z.infer<typeof partyCapacitySchema>;
export const partyCapacityLabels=juridischeHoedanigheidLabels;
export const proposedPartyCapacity=voorstelJuridischeHoedanigheid;
export function missingPartyIdentityFields(p:PartyPreviewRow,capacity:PartyCapacity='onderneming'):SupplementalIdentityField[]{
 return supplementalIdentityFields.filter(k=>(capacity==='onderneming'||k!=='kvk_nummer')&&(p[k]===null||p[k]!.trim()===''));
}
// Existing relation edit route only. Explicit save, no approval or silent overwrite.
export type PartyIdentitySave=(p:PartyPreviewRow,capacity:PartyCapacity,supplement:PartyIdentitySupplement)=>Promise<void>;
export function relationIdentityPatch(p:PartyPreviewRow,raw:unknown,rawSupplement:unknown):Partial<Relatie>{
 const capacity=partyCapacitySchema.parse(raw);
 const supplement=identitySupplement.parse(rawSupplement);
 const missing=missingPartyIdentityFields(p,capacity);
 if(Object.keys(supplement).some(k=>!missing.includes(k as SupplementalIdentityField)))throw Error('relation_identity_overwrite');
 const patch:Partial<Relatie>={juridischeHoedanigheid:capacity};
 if(supplement.kvk_nummer!==undefined)patch.kvkNummer=supplement.kvk_nummer;
 if(supplement.vestigingsadres!==undefined)patch.vestigingsadres=supplement.vestigingsadres;
 if(supplement.vestigingsplaats!==undefined)patch.vestigingsplaats=supplement.vestigingsplaats;
 return patch;
}
const feeSelection=z.object({streamId:id,payerId:id,revision:z.number().int().positive(),work:term,basis:term,payment:term,splitPayment:splitPaymentSchema.optional(),fullSigningPayment:fullSigningPaymentSchema.optional(),reviewedExactTerms:z.string().min(1).max(12000).optional()}).strict().refine(f=>!(f.splitPayment&&f.fullSigningPayment)&&(!f.splitPayment||f.payment===splitPaymentText(f.splitPayment))&&(!f.fullSigningPayment||f.payment===FULL_SIGNING_PAYMENT),{path:['payment'],message:'Betalingsregeling wijkt af van de gekozen variant.'});
const sellerEngagement=z.object({work:term,exclusivity:term,duration:term,reference:term,tailMonths:z.number().int().min(1).max(120),existingRelations:term}).strict();
const mandate=z.object({channels:term,days:z.number().int().min(1).max(3650),start:z.enum(['publicatie','akkoord']),exceptions:term,deadline:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;}),audience:term,locationVisibility:term,mediaScope:term}).strict();
const clause=z.object({key:z.enum(['c01','c02','c03','c04','c05','c06','c07','c08']),value:z.string().optional()}).strict();
export const objectPreviewInput=z.object({
 objectId:id,sellerId:id,side:z.enum(['koper','verkoper']),expectedObjectUpdatedAt:z.string().min(1),expectedSellerUpdatedAt:z.string().min(1),transactionScope:term,
 sellerCapacity:partyCapacitySchema,buyerCapacity:partyCapacitySchema.optional(),sellerRepresentative:line,buyerRepresentative:line.optional(),sellerSupplement:identitySupplement.optional(),buyerSupplement:identitySupplement.optional(),expectedBuyerUpdatedAt:z.string().min(1).optional(),fee:feeSelection.optional(),
 sellerEngagement:sellerEngagement.optional(),mandate,clauses:z.array(clause).max(8),
 // Explicit acknowledgement of proposed terms and unverified legal authority.
 conceptConfirmed:z.literal(true)
}).strict().superRefine((x,ctx)=>{
 const fail=(message:string)=>ctx.addIssue({code:'custom',message});
 if(x.side==='verkoper'&&(!x.sellerEngagement||!x.fee||x.fee.payerId!==x.sellerId||(x.buyerCapacity!==undefined||x.buyerRepresentative!==undefined||x.buyerSupplement!==undefined||x.expectedBuyerUpdatedAt!==undefined)))fail('Verkopersopdracht en verkopersfee vereist');
 if(x.side==='koper'&&(x.sellerEngagement!==undefined||x.fee?.payerId===x.sellerId||!!x.fee!==!!x.buyerCapacity||!!x.fee!==!!x.buyerRepresentative||!!x.fee!==!!x.expectedBuyerUpdatedAt||(!x.fee&&x.buyerSupplement!==undefined)))fail('Alleen koperszijde toegestaan');
 // First increment is limited to a direct property purchase and percentage fee.
 // Scope is explicitly proposed; never infer agreed price or ownership.
 if(x.clauses.some(c=>c.key==='c08'))fail('Maatwerk vereist afzonderlijke juridische beoordeling');
});
export type ObjectPreviewInput=z.infer<typeof objectPreviewInput>;
const check=(signal:AbortSignal)=>{if(signal.aborted)throw Error('preview_cancelled');};
function same(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b);}
function partyIdentity(p:PartyPreviewRow,representative:string,supplement:PartyIdentitySupplement|undefined,capacity:PartyCapacity){
 const missing=missingPartyIdentityFields(p,capacity);
 const provided=Object.keys(supplement??{});
 if(provided.length!==missing.length||provided.some(k=>!missing.includes(k as SupplementalIdentityField)))throw Error('missing_or_unexpected_identity_supplement');
 const value=(k:SupplementalIdentityField)=>missing.includes(k)?supplement?.[k]:p[k];
 const address=line.parse(value('vestigingsadres')),place=line.parse(value('vestigingsplaats'));
 const postcode=p.vestigingspostcode?line.parse(p.vestigingspostcode):'';
 const location=address+', '+[postcode,place].filter(Boolean).join(' ')+(p.vestigingsland?', '+line.parse(p.vestigingsland):'');
 if(capacity!=='onderneming')return line.parse(representative)+', natuurlijke persoon, '+(capacity==='consument'?'handelend in privé':'handelend in eigen naam voor zakelijke doeleinden')+', adres '+location;
 const name=line.parse(p.bedrijfsnaam),kvk=z.string().regex(/^[0-9]{8}$/).parse(value('kvk_nummer'));
 return name+', KvK '+kvk+', '+location+', vertegenwoordigd door '+representative;
}
async function inventory(ports:ObjectPreviewPorts,x:ObjectPreviewInput,signal:AbortSignal){
 const cmd=brokerageCommand.parse({actie:'lezen',objectId:x.objectId,after:null});
 const r=validateBrokerageResult(cmd,await ports.brokerage(cmd,signal));check(signal);
 if(r.actie!=='lezen'||r.items.length===50)throw Error('incomplete_commercial_inventory');
 const active=r.items.filter(i=>i.status!=='ingetrokken');
 if(active.some(i=>i.payer_side!==x.side||(x.side==='koper'?i.payer_id===x.sellerId:i.payer_id!==x.sellerId)))throw Error('conflicting_commercial_side');
 let selected:BrokerageSummary|undefined;
 if(x.fee){
  const found=active.filter(i=>i.id===x.fee!.streamId&&i.payer_id===x.fee!.payerId&&i.revision===x.fee!.revision);
  if(found.length!==1||active.filter(i=>i.payer_id===x.fee!.payerId).length!==1)throw Error('commercial_source_mismatch');
  selected=found[0];
 }
 return {items:r.items,selected};
}
async function readSources(ports:ObjectPreviewPorts,x:ObjectPreviewInput,signal:AbortSignal){
 check(signal);
 const object=objectPreviewRow.parse(await ports.object(x.objectId,signal));check(signal);
 if(object.id!==x.objectId||object.updated_at!==x.expectedObjectUpdatedAt||object.is_archived||![object.verkoper_relatie_id,object.eigenaar_relatie_id].includes(x.sellerId))throw Error('seller_object_scope_mismatch');
 const seller=partyPreviewRow.parse(await ports.party(x.sellerId,signal));check(signal);
 if(seller.id!==x.sellerId||seller.updated_at!==x.expectedSellerUpdatedAt)throw Error('seller_identity_mismatch');
 const buyer=x.side==='koper'&&x.fee?partyPreviewRow.parse(await ports.party(x.fee.payerId,signal)):null;check(signal);
 if(buyer&&(buyer.id!==x.fee?.payerId||buyer.updated_at!==x.expectedBuyerUpdatedAt))throw Error('buyer_identity_mismatch');
 const profile=validateOperatorResult({actie:'lezen'},await ports.operator({actie:'lezen'},signal)).profile;check(signal);
 if(!profile)throw Error('operator_profile_required');
 const commercial=await inventory(ports,x,signal);
 let fee=null;
 if(commercial.selected){
  const cmd=brokerageCommand.parse({actie:'historie',objectId:x.objectId,streamId:commercial.selected.id,before:null});
  const h=validateBrokerageResult(cmd,await ports.brokerage(cmd,signal));check(signal);
  if(h.actie!=='historie'||!h.items.length)throw Error('commercial_history_required');
  const row=h.items[0],s=commercial.selected;
  if(row.revision!==s.revision||row.status!==s.status||row.gross_cents!==s.gross_cents||row.bito_share_bp!==s.bito_share_bp||row.rate_bp===null||row.basis_cents===null||row.fixed_cents!==null||row.basis_kind==='maatwerk'||row.basis_kind==='vast_bedrag'||brokerageRoundedShare(row.basis_cents,row.rate_bp)!==row.gross_cents)throw Error('unsupported_or_changed_fee');
  if((row.exact_terms??undefined)!==x.fee?.reviewedExactTerms)throw Error('commercial_terms_not_confirmed');
  fee=row;
 }
 return {object,seller,buyer,profile:operatorProfileSchema.parse(profile),commercial,fee};
}
function abortableDelay(ms:number,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  if(signal.aborted){reject(Error('preview_cancelled'));return;}
  const cancel=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);reject(Error('preview_cancelled'));};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
  signal.addEventListener('abort',cancel,{once:true});
 });
}
async function readDraft(ports:ObjectPreviewPorts,key:LegalPreviewKey,signal:AbortSignal){
 // Bounded retry only of a read and only for an explicitly temporary HTTP
 // failure. Do not retry malformed sources, auth failures or any writes.
 for(let attempt=0;;attempt++){
  check(signal);
  let raw:unknown;
  try{raw=await ports.templates.request({actie:'lezen',key},signal);}
  catch(e){
   check(signal);
   if(!(e instanceof Error)||e.message!=='template_read_temporary')throw e;
   if(attempt>=2)throw Error('template_read_temporary');
   await abortableDelay(attempt===0?500:1500,signal);continue;
  }
  const w=templateWorkspaceSchema.parse(raw);check(signal);
  if(w.key!==key||!w.concept||w.beoordeeld||w.laatsteVersie)throw Error('unapproved_concept_required');
  return w.concept;
 }
}
export async function makeObjectDocumentBundle(ports:ObjectPreviewPorts,raw:unknown,signal:AbortSignal){
 const x=objectPreviewInput.parse(raw);validateClauseSelection(x.clauses as ClauseSelection[]);
 const s=await readSources(ports,x,signal);
 const objectLabel=[line.parse(s.object.objectnaam),line.parse(s.object.adres),s.object.postcode?line.parse(s.object.postcode):'',line.parse(s.object.plaats)].filter(Boolean).join(', ');
 let sellerIdentity:string,buyerIdentity:string|null=null;
 try{sellerIdentity=partyIdentity(s.seller,x.sellerRepresentative,x.sellerSupplement,x.sellerCapacity);}catch(e){if(e instanceof Error&&e.message==='missing_or_unexpected_identity_supplement')throw e;throw Error('seller_identity_invalid');}
 if(s.buyer){try{buyerIdentity=partyIdentity(s.buyer,x.buyerRepresentative!,x.buyerSupplement,x.buyerCapacity!);}catch(e){if(e instanceof Error&&e.message==='missing_or_unexpected_identity_supplement')throw e;throw Error('buyer_identity_invalid');}}
 const scope=objectLabel+'; directe vastgoedkoop; '+x.transactionScope;
 const role=x.side==='koper'?'kopersbemiddeling':'verkopersbemiddeling';
 if(x.side==='verkoper'&&x.fee!.work!==x.sellerEngagement!.work)throw Error('conflicting_work_scope');
 const plans:{key:LegalPreviewKey;values:Record<string,unknown>}[]=[
 {key:'seller_mandate_nl',values:{seller_identity:sellerIdentity,mandate_scope:scope+'; eigendom en bevoegdheid nog te verifiëren',brokerage_role:role,channels:x.mandate.channels,publication_days:x.mandate.days,start_mode:x.mandate.start,exceptions:x.mandate.exceptions,publication_deadline:x.mandate.deadline,audience:x.mandate.audience,location_visibility:x.mandate.locationVisibility,media_nda_scope:x.mandate.mediaScope}}
 ];
 if(x.side==='koper'&&x.fee&&s.fee)plans.push({key:'buyer_fee_nl',values:{transaction_scope:scope+'; publicatie nog niet vrijgegeven',buyer_work:x.fee.work,fee_bp:s.fee.rate_bp,fee_basis:x.fee.basis,payment:x.fee.payment}});
 if(x.side==='verkoper'&&x.sellerEngagement&&x.fee&&s.fee){
  const e=x.sellerEngagement;
  plans.push({key:'seller_engagement_nl',values:{seller_identity:sellerIdentity,sale_scope:scope,seller_work:e.work,sales_exclusivity:e.exclusivity,engagement_duration:e.duration}},{key:'seller_fee_nl',values:{seller_identity:sellerIdentity,fee_scope:scope+'; referentie conceptopdracht '+e.reference+'; publicatie nog niet vrijgegeven',fee_bp:s.fee.rate_bp,fee_basis:x.fee.basis,payment:x.fee.payment,other_transaction_terms:'Niet van toepassing op dit concept voor rechtstreekse vastgoedkoop.',tail_months:e.tailMonths,existing_relations:e.existingRelations}});
 }
 for(const c of additionalClauseCatalog){
  const selected=x.clauses.find(v=>v.key===c.key);if(!selected)continue;
  const values:Record<string,unknown>=c.key==='c03'?{document_scope:selected.value}:c.key==='c05'?{recipient_scope:selected.value}:c.key==='c06'?{confidentiality_years:Number(selected.value)}:{};
  plans.push({key:('object_nda_'+c.key+'_nl') as LegalPreviewKey,values});
 }
 // Each template route also performs an account-session query. Never fan out
 // concurrent reads against the production roles' small connection budget.
 const drafts:Awaited<ReturnType<typeof readDraft>>[]=[];
 for(const p of plans)drafts.push(await readDraft(ports,p.key,signal));
 const needsConsumerReview=x.sellerCapacity==='consument'||x.buyerCapacity==='consument';
 const docs=plans.map((p,i)=>{
  const d=makeLegalDraftPreview(drafts[i],s.profile,p.values);
  let text=d.text;
  if(p.key==='buyer_fee_nl')text=text.replace('Betaling vindt plaats op basis van de factuur op ','Betaling: ');
  if(x.fee?.splitPayment&&(p.key==='buyer_fee_nl'||p.key==='seller_fee_nl'))text=applySplitPaymentVariant(text,x.fee.splitPayment);
  if(x.fee?.fullSigningPayment&&(p.key==='buyer_fee_nl'||p.key==='seller_fee_nl'))text=applyFullSigningPaymentVariant(text,x.fee.fullSigningPayment);
  if(p.key!=='buyer_fee_nl')return text===d.text?d:Object.freeze({...d,text,variant:'dossier_payment_proposal' as const});
  // The actual source names only a business buyer in an acceptance screen.
  // A dossier preview has no such screen. Bind the real proposed identity,
  // keep the exact original sourceText, and fail closed on changed wording.
  const anchor='de in het akkoordscherm geïdentificeerde zakelijke koper, vertegenwoordigd door de daar genoemde bevoegde persoon';
  if(!buyerIdentity||text.split(anchor).length!==2)throw Error('buyer_identity_anchor_changed');
  return Object.freeze({...d,text:text.replace(anchor,()=>buyerIdentity),variant:'dossier_party_proposal' as const});
 });
 // Read every source again. This detects drift but is not an atomic transaction.
 const fresh=await readSources(ports,x,signal);
 if(!same(s,fresh))throw Error('dossier_sources_changed');
 const latest:Awaited<ReturnType<typeof readDraft>>[]=[];
 for(const p of plans)latest.push(await readDraft(ports,p.key,signal));
 if(!same(drafts,latest))throw Error('document_sources_changed');
 check(signal);
 return Object.freeze({status:'preview_only' as const,objectId:x.objectId,objectLabel,sellerId:x.sellerId,sellerIdentity,buyerIdentity,sellerCapacity:x.sellerCapacity,buyerCapacity:x.buyerCapacity??null,needsConsumerReview,paymentVariantReview:!!(x.fee?.splitPayment||x.fee?.fullSigningPayment),paymentVariant:x.fee?.fullSigningPayment?'full_signing' as const:x.fee?.splitPayment?'split' as const:'standard_or_custom' as const,role,roleStatus:'uitsluitend_conceptkeuze' as const,operatorRevision:s.profile.revision,objectUpdatedAt:s.object.updated_at,sellerUpdatedAt:s.seller.updated_at,buyerUpdatedAt:s.buyer?.updated_at??null,identitySupplementFields:Object.freeze({seller:Object.freeze(missingPartyIdentityFields(s.seller,x.sellerCapacity)),buyer:Object.freeze(s.buyer?missingPartyIdentityFields(s.buyer,x.buyerCapacity!):[])}),commercialRevision:s.fee?.revision??null,commercialStreamId:s.fee?.stream_id??null,forecast:s.fee?Object.freeze({basis:s.fee.basis_kind,basisCents:s.fee.basis_cents,grossCents:s.fee.gross_cents}):null,documents:Object.freeze(docs),notice:'Intern conceptpakket; vertegenwoordiging, eigendom, rol, publicatie en juridische inhoud niet geverifieerd. Geen akkoord, factuur of vrijgave.',consumerNotice:needsConsumerReview?'Consumentenvariant: aanvullende juridische beoordeling vereist, waaronder prijs inclusief btw, precontractuele informatie, eventuele herroeping en beëindiging. Niet gebruiken voor ondertekening of verzending.':null});
}
