// Internal preview review only. No database/API/approval capability.
// Registry records generic placeholder labels, not actual contract bodies.
// This v1 map is intentionally tied to the observed ordered field structure.
// Any changed structure requires explicit new mapping; preview is not legal review.
import {z} from 'zod';
import {templateDraftSchema} from './agreementTemplates';
export const legalFieldRegistry={
 "buyer_fee_nl": {
  "kind": "buyer_fee",
  "fields": [
   {
    "label": "Volledige juridische naam achter Bito Vastgoed",
    "id": "operator_name",
    "type": "operator"
   },
   {
    "label": "adres en KvK",
    "id": "operator_address_kvk",
    "type": "operator"
   },
   {
    "label": "object/project, transactieomvang en publicatierevisie",
    "id": "transaction_scope",
    "type": "text"
   },
   {
    "label": "afgesproken werkzaamheden, waaronder introductie, onderzoek, onderhandeling en begeleiding",
    "id": "buyer_work",
    "type": "text"
   },
   {
    "label": "exact percentage",
    "id": "fee_bp",
    "type": "bps"
   },
   {
    "label": "exact omschreven overeengekomen koopsom / grondslag",
    "id": "fee_basis",
    "type": "text"
   },
   {
    "label": "overeengekomen betalingsmoment en termijn",
    "id": "payment",
    "type": "text"
   }
  ]
 },
 "intermediary_agreement_nl": {
  "kind": "intermediary_agreement",
  "fields": [
   {
    "label": "Juridische namen, adressen, KvK-nummers en vertegenwoordigers",
    "id": "parties",
    "type": "text"
   },
   {
    "label": "gekozen bemiddelingsrol Bito Vastgoed",
    "id": "brokerage_role",
    "type": "role"
   },
   {
    "label": "opdrachtgever, betaler, vergoeding, grondslag, btw, verschuldigdheid, opeisbaarheid, factuurwijze en verdeling",
    "id": "commercial_split",
    "type": "text"
   },
   {
    "label": "concrete propositie en periode",
    "id": "scope_period",
    "type": "text"
   }
  ]
 },
 "object_nda_c01_nl": {
  "kind": "object_nda_clause",
  "fields": []
 },
 "object_nda_c02_nl": {
  "kind": "object_nda_clause",
  "fields": []
 },
 "object_nda_c03_nl": {
  "kind": "object_nda_clause",
  "fields": [
   {
    "label": "documenten",
    "id": "document_scope",
    "type": "text"
   }
  ]
 },
 "object_nda_c04_nl": {
  "kind": "object_nda_clause",
  "fields": []
 },
 "object_nda_c05_nl": {
  "kind": "object_nda_clause",
  "fields": [
   {
    "label": "ontvangers/rollen",
    "id": "recipient_scope",
    "type": "text"
   }
  ]
 },
 "object_nda_c06_nl": {
  "kind": "object_nda_clause",
  "fields": [
   {
    "label": "aantal",
    "id": "confidentiality_years",
    "type": "years"
   }
  ]
 },
 "object_nda_c07_nl": {
  "kind": "object_nda_clause",
  "fields": []
 },
 "object_nda_c08_nl": {
  "kind": "object_nda_clause",
  "fields": [
   {
    "label": "Volledige concrete clausule, reikwijdte, duur en eventuele uitzonderingen.",
    "id": "bespoke_clause",
    "type": "text"
   }
  ]
 },
 "platform_nda_nl": {
  "kind": "platform_nda",
  "fields": [
   {
    "label": "Volledige juridische naam",
    "id": "operator_name",
    "type": "operator"
   },
   {
    "label": "plaats",
    "id": "operator_place",
    "type": "operator"
   },
   {
    "label": "adres",
    "id": "operator_address",
    "type": "operator"
   },
   {
    "label": "nummer",
    "id": "operator_kvk",
    "type": "operator"
   }
  ]
 },
 "privacy_notice_nl": {
  "kind": "privacy_notice",
  "fields": [
   {
    "label": "Volledige juridische naam achter Bito Vastgoed",
    "id": "operator_name",
    "type": "operator"
   },
   {
    "label": "adres, KvK, privacycontact",
    "id": "operator_privacy_identity",
    "type": "operator"
   },
   {
    "label": "feitelijk invullen",
    "id": "third_party_data",
    "type": "text"
   },
   {
    "label": "invullen",
    "id": "transfer_safeguards",
    "type": "text"
   },
   {
    "label": "Concrete termijnen of objectieve criteria per categorie invullen: afgewezen aanvraag, actieve/inactieve accounts, logs, biedingen/mandaten, akkoordbewijs, Wwft en fiscale administratie.",
    "id": "retention_schedule",
    "type": "text"
   },
   {
    "label": "contact",
    "id": "operator_privacy_contact",
    "type": "operator"
   },
   {
    "label": "verplichte gegevens",
    "id": "mandatory_data",
    "type": "text"
   },
   {
    "label": "doel",
    "id": "mandatory_purpose",
    "type": "text"
   },
   {
    "label": "invullen",
    "id": "missing_data_consequence",
    "type": "text"
   },
   {
    "label": "niet",
    "id": "automated_decision_choice",
    "type": "rewrite"
   },
   {
    "label": "indien wel: invullen",
    "id": "automated_decision_details",
    "type": "rewrite"
   }
  ]
 },
 "seller_engagement_nl": {
  "kind": "seller_engagement",
  "fields": [
   {
    "label": "Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger",
    "id": "seller_identity",
    "type": "text"
   },
   {
    "label": "juridische naam achter Bito Vastgoed, KvK, adres",
    "id": "operator_identity",
    "type": "operator"
   },
   {
    "label": "object, transactieomvang en verkoopdoel",
    "id": "sale_scope",
    "type": "text"
   },
   {
    "label": "overeengekomen werkzaamheden, waaronder positionering, selectie van kopers, introductie, onderhandelingen en begeleiding",
    "id": "seller_work",
    "type": "text"
   },
   {
    "label": "geen / exact omschreven exclusiviteit, uitzonderingen en duur",
    "id": "sales_exclusivity",
    "type": "text"
   },
   {
    "label": "ingangsdatum, duur, beëindigingsvoorwaarden",
    "id": "engagement_duration",
    "type": "text"
   }
  ]
 },
 "seller_fee_nl": {
  "kind": "seller_fee",
  "fields": [
   {
    "label": "Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger",
    "id": "seller_identity",
    "type": "text"
   },
   {
    "label": "juridische naam achter Bito Vastgoed, KvK, adres",
    "id": "operator_identity",
    "type": "operator"
   },
   {
    "label": "object, transactieomvang, referentie verkoopbemiddelingsopdracht en publicatierevisie",
    "id": "fee_scope",
    "type": "text"
   },
   {
    "label": "exact percentage",
    "id": "fee_bp",
    "type": "bps"
   },
   {
    "label": "exact omschreven overeengekomen koopsom / grondslag",
    "id": "fee_basis",
    "type": "text"
   },
   {
    "label": "overeengekomen betalingsmoment en termijn",
    "id": "payment",
    "type": "text"
   },
   {
    "label": "trigger, opeisbaarheid en betalingswijze indien toepasselijk",
    "id": "other_transaction_terms",
    "type": "text"
   },
   {
    "label": "exacte periode; uitgangspunt 12 maanden",
    "id": "tail_months",
    "type": "months"
   },
   {
    "label": "specificatie",
    "id": "existing_relations",
    "type": "text"
   }
  ]
 },
 "seller_mandate_nl": {
  "kind": "seller_mandate",
  "fields": [
   {
    "label": "Juridische naam verkoper, KvK, adres en bevoegde vertegenwoordiger",
    "id": "seller_identity",
    "type": "text"
   },
   {
    "label": "juridische naam achter Bito Vastgoed, KvK, adres",
    "id": "operator_identity",
    "type": "operator"
   },
   {
    "label": "object, eigendom, adres en verkoopomvang",
    "id": "mandate_scope",
    "type": "text"
   },
   {
    "label": "kopersbemiddeling / verkopersbemiddeling; één keuze",
    "id": "brokerage_role",
    "type": "role"
   },
   {
    "label": "afgesproken distributiekanalen",
    "id": "channels",
    "type": "text"
   },
   {
    "label": "overeengekomen duur; uitgangspunt 45 dagen",
    "id": "publication_days",
    "type": "days"
   },
   {
    "label": "overeengekomen startwijze; uitgangspunt eerste vrijgegeven publicatie",
    "id": "start_mode",
    "type": "start"
   },
   {
    "label": "exacte uitzonderingen",
    "id": "exceptions",
    "type": "text"
   },
   {
    "label": "datum of expliciet geen",
    "id": "publication_deadline",
    "type": "date"
   },
   {
    "label": "besloten / geselecteerde relaties of accounts",
    "id": "audience",
    "type": "text"
   },
   {
    "label": "overeengekomen niveau",
    "id": "location_visibility",
    "type": "text"
   },
   {
    "label": "specificatie",
    "id": "media_nda_scope",
    "type": "text"
   }
  ]
 },
 "terms_of_use_nl": {
  "kind": "terms_of_use",
  "fields": [
   {
    "label": "juridische exploitant, adres, KvK en contactgegevens",
    "id": "operator_contact_identity",
    "type": "operator"
   },
   {
    "label": "contact",
    "id": "operator_contact",
    "type": "operator"
   }
  ]
 }
} as const;
export type LegalPreviewKey=keyof typeof legalFieldRegistry;
const plain=(max:number)=>z.string().trim().min(1).max(max).refine(v=>!/[\[\]{}\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(v),'Ongeldige of geneste parameter');
const operatorLine=(max:number)=>plain(max).refine(v=>!/[\x00-\x1f\x7f]/u.test(v),'Gebruik één regel');
export const operatorProfileSchema=z.object({
 revision:z.number().int().min(1).max(2147483646),
 legalName:operatorLine(200),place:operatorLine(120),address:operatorLine(300),
 kvk:z.string().regex(/^[0-9]{8}$/),
 contact:operatorLine(300),privacyContact:operatorLine(300)
}).strict();
type OperatorProfile=z.infer<typeof operatorProfileSchema>;
const placeholder=/\[([^\[\]\r\n]+)\]/g;
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
});
function operatorValue(id:string,o:OperatorProfile):string{
 const identity=o.legalName+', '+o.address+', '+o.place+', KvK '+o.kvk;
 switch(id){
 case 'operator_name':return o.legalName;
 case 'operator_place':return o.place;
 case 'operator_address':return o.address;
 case 'operator_kvk':return o.kvk;
 case 'operator_address_kvk':return o.address+', '+o.place+', KvK '+o.kvk;
 case 'operator_identity':return identity;
 case 'operator_privacy_identity':return o.address+', '+o.place+', KvK '+o.kvk+', '+o.privacyContact;
 case 'operator_contact_identity':return identity+', '+o.contact;
 case 'operator_contact':return o.contact;
 case 'operator_privacy_contact':return o.privacyContact;
 default:throw Error('unknown_operator_field');
 }
}
function formatValue(type:string,raw:unknown):string{
 switch(type){
 case 'text':return plain(4000).parse(raw);
 case 'bps':{const n=z.number().int().min(1).max(10000).parse(raw);return (n/100).toFixed(2).replace('.',',');}
 case 'years':return String(z.number().int().min(1).max(30).parse(raw));
 case 'days':return z.number().int().min(1).max(3650).parse(raw)+' dagen';
 case 'months':return z.number().int().min(1).max(120).parse(raw)+' maanden';
 case 'role':return z.enum(['kopersbemiddeling','verkopersbemiddeling']).parse(raw);
 case 'start':return ({publicatie:'eerste vrijgegeven publicatie',akkoord:'datum van akkoord',handmatig:'afzonderlijk overeengekomen ingangsdatum'})[z.enum(['publicatie','akkoord','handmatig']).parse(raw)];
 case 'date':return date.parse(raw).split('-').reverse().join('-');
 default:throw Error('unsupported_field_type');
 }
}
export function inspectLegalPreviewFields(raw:unknown){
 const draft=templateDraftSchema.parse(raw);
 if(!Object.prototype.hasOwnProperty.call(legalFieldRegistry,draft.key))throw Error('unknown_template');
 const key=draft.key as LegalPreviewKey;
 const entry=legalFieldRegistry[key];
 if(draft.kind!==entry.kind||draft.language!=='nl'||!draft.text.trim())throw Error('template_identity_mismatch');
 const matches=[...draft.text.matchAll(placeholder)];
 // No silent acceptance of missing/reordered/new labels or malformed delimiters.
 if(matches.length!==entry.fields.length||matches.some((m,i)=>m[1]!==entry.fields[i].label)||/[\[\]{}]/u.test(draft.text.replace(placeholder,'')))throw Error('template_mapping_changed');
 return {draft,fields:entry.fields};
}
export function makeLegalDraftPreview(raw:unknown,profile:unknown,values:unknown){
 const {draft,fields}=inspectLegalPreviewFields(raw);
 const operator=operatorProfileSchema.parse(profile);
 if(fields.some(f=>f.type==='rewrite'))throw Error('template_requires_manual_rewrite');
 const required=fields.filter(f=>f.type!=='operator').map(f=>f.id);
 if(!values||typeof values!=='object'||Array.isArray(values)||Object.getPrototypeOf(values)!==Object.prototype)throw Error('invalid_preview_values');
 const v=values as Record<string,unknown>;
 const keys=Object.keys(v);
 if(keys.length!==required.length||keys.some(k=>!required.includes(k as typeof required[number]))||required.some(k=>!Object.prototype.hasOwnProperty.call(v,k)))throw Error('parameter_set_mismatch');
 let i=0;
 const text=draft.text.replace(placeholder,()=>{
  const f=fields[i++];
  return f.type==='operator'?operatorValue(f.id,operator):formatValue(f.type,v[f.id]);
 });
 if(!text.trim()||text.length>12000||/[\[\]{}]/u.test(text))throw Error('unresolved_or_oversize_preview');
 // Preserve exact source revision and text in the in-memory result. This is
 // not a verified server source, approved snapshot, receipt or permission.
 return Object.freeze({status:'preview_only' as const,key:draft.key,kind:draft.kind,language:draft.language,title:draft.title,sourceRevision:draft.revision,operatorRevision:operator.revision,sourceText:draft.text,text});
}
