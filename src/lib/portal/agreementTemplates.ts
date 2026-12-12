import {z} from 'zod';
export const templateKinds=['platform_nda','object_nda_clause','buyer_fee','seller_mandate','terms_of_use','privacy_notice','intermediary_agreement','seller_engagement','seller_fee'] as const;
export type TemplateKind=typeof templateKinds[number];
export const templateLabels:Record<TemplateKind,string>={
 platform_nda:'Algemene geheimhoudingsovereenkomst',
 object_nda_clause:'Aanvullende NDA-clausule',
 buyer_fee:'Koperfee-overeenkomst',
 seller_mandate:'Verkopersmandaat / publicatietoestemming',
 seller_engagement:'Verkoopbemiddelingsovereenkomst',
 seller_fee:'Verkoperscourtageovereenkomst',
 terms_of_use:'Gebruiksvoorwaarden',
 privacy_notice:'Privacyverklaring',
 intermediary_agreement:'Samenwerkingsovereenkomst tussenpersonen'
};
const templateKey=z.string().regex(/^[a-z][a-z0-9_]{0,79}$/);
export const templateDraftSchema=z.object({
 key:templateKey,kind:z.enum(templateKinds),language:z.enum(['nl','en']),
 title:z.string().trim().min(1).max(200),
 text:z.string().max(12000),
 revision:z.number().int().positive(),
}).strict();
export type TemplateDraft=z.infer<typeof templateDraftSchema>;
export type TemplateReview={key:string;revision:number;reviewedBy:string;reviewReference:string;reviewedAt:string;title:string;text:string;language:'nl'|'en';kind:TemplateKind};
export type ApprovedTemplate=Readonly<TemplateDraft & {version:number;approvedBy:string;approvedAt:string;reviewReference:string;reviewedBy:string;reviewedAt:string}>;
/** Pure reference contract. Actor/role, reviewer identity, approval time and
 * actual evidence must be established by a trusted internal server. A template
 * approval is never itself a release of investor-facing terms. */
export function approveTemplate(input:{
 draft:TemplateDraft;expectedRevision:number;review:TemplateReview|null;
 previousVersion:number;actor:string;authorized:boolean;now:string;
}):ApprovedTemplate{
 const d=templateDraftSchema.parse(input.draft);
 if(!input.authorized||!input.actor.trim())throw Error('internal_actor_required');
 if(d.revision!==input.expectedRevision)throw Error('template_revision_conflict');
 if(!d.text.trim())throw Error('template_text_required');
 const r=input.review;
 if(!r||r.key!==d.key||r.revision!==d.revision||r.title!==d.title||r.text!==d.text||r.language!==d.language||r.kind!==d.kind||
 !r.reviewedBy.trim()||!r.reviewReference.trim()||!Number.isFinite(Date.parse(r.reviewedAt))||
 !Number.isFinite(Date.parse(input.now))||Date.parse(r.reviewedAt)>Date.parse(input.now))throw Error('template_review_required');
 if(!Number.isSafeInteger(input.previousVersion)||input.previousVersion<0||input.previousVersion>=2147483647)throw Error('invalid_template_version');
 return Object.freeze({...d,version:input.previousVersion+1,approvedBy:input.actor,approvedAt:input.now,reviewReference:r.reviewReference,reviewedBy:r.reviewedBy,reviewedAt:r.reviewedAt});
}
export const additionalClauseCatalog=[
 {key:'c01',title:'Rechtstreeks contact beperken',parameter:null},
 {key:'c02',title:'Bezichtigingen uitsluitend op afspraak',parameter:null},
 {key:'c03',title:'Beperkte verspreiding van documenten',parameter:'documenten'},
 {key:'c04',title:'Voorafgaande toestemming voor investeringspartners',parameter:null},
 {key:'c05',title:'Beperkte kring van toegestane ontvangers',parameter:'ontvangers'},
 {key:'c06',title:'Afwijkende geheimhoudingstermijn',parameter:'jaren'},
 {key:'c07',title:'Extra bescherming van bron en identiteit',parameter:null},
 {key:'c08',title:'Aanvullende maatwerkclausule',parameter:'maatwerk'},
] as const;
export type ClauseKey=typeof additionalClauseCatalog[number]['key'];
export type ClauseSelection={key:ClauseKey;value?:string};
export function validateClauseSelection(selections:readonly ClauseSelection[]){
 const seen=new Set<string>();
 for(const s of selections){
  const clause=additionalClauseCatalog.find(c=>c.key===s.key);
  if(!clause||seen.has(s.key))throw Error('invalid_clause_selection');
  seen.add(s.key);
  if(clause.parameter===null&&s.value!==undefined)throw Error('unexpected_clause_parameter');
  if(clause.parameter!==null&&(!s.value?.trim()||s.value.length>4000))throw Error('clause_parameter_required');
  if(clause.parameter==='jaren'&&(!/^[1-9][0-9]?$/.test(s.value!)||Number(s.value)>30))throw Error('invalid_confidentiality_duration');
 }
 return selections.map(s=>({...s}));
}
