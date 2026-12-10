import type {ObjectTermsSelection} from './objectTermsConfigClient';
// Suggestions only. A publication mode never changes a saved fee automatically.
// 1% public is a commercial proposal, not authority to disclose an object.
export const commercialFeePresets=[
 {bp:100,label:'Openbare propositie',note:'Voorgestelde standaard bij openbare bemiddeling'},
 {bp:150,label:'Afwijkende afspraak',note:'Veelgebruikte afwijkende courtage'},
 {bp:200,label:'Off-market propositie',note:'Gebruikelijke standaard voor off-market bemiddeling'},
] as const;
export type CommercialReviewItem={key:string;label:string};
export function commercialReviewItems(selection:ObjectTermsSelection):CommercialReviewItem[]{
 const items:CommercialReviewItem[]=[];
 if(selection.fee.vereist){
  items.push(
   {key:'liable',label:'De betalingsplichtige partij en de betrokken transactie zijn ondubbelzinnig benoemd.'},
   {key:'basis',label:'Percentage, berekeningsgrondslag en btw-behandeling zijn gecontroleerd.'},
   {key:'entitlement',label:'Het moment waarop aanspraak op courtage ontstaat is expliciet vastgelegd.'},
   {key:'due',label:'Opeisbaarheid, facturering en betaling zijn afzonderlijk gecontroleerd.'},
   {key:'failure',label:'Voorbehouden, niet-doorgaan van de transactie en voorrang boven algemene voorwaarden zijn beoordeeld.'},
   {key:'acceptance',label:'Het akkoordmoment vóór bod (en eventueel eerdere handelingen) klopt; het akkoord zelf is geen koopovereenkomst of automatische courtageschuld.'}
  );
 }else items.push({key:'no_buyer_fee',label:'Bewust geen koperfee; eventuele verkopers- of afzonderlijke bemiddelingsafspraken zijn gecontroleerd.'});
 if(selection.clauses.length)items.push({key:'nda',label:'De aanvullende NDA-clausules en parameters zijn noodzakelijk en passen bij deze propositie.'});
 items.push({key:'mandate',label:'De voorwaarden zijn verenigbaar met het geregistreerde verkopersmandaat; ze verlenen op zichzelf geen publicatiebevoegdheid.'});
 return items;
}
export function commercialReviewComplete(selection:ObjectTermsSelection,checked:readonly string[]){
 const required=commercialReviewItems(selection).map(i=>i.key);
 return new Set(checked).size===checked.length&&checked.length===required.length&&required.every(k=>checked.includes(k));
}
