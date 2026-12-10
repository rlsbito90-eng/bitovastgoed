import type {ObjectTermsSelection} from './objectTermsConfigClient';
// Commercial defaults are recommendations for solo purchase/sale brokerage,
// public or off-market. Never recalculate saved agreements or grant publicity.
export const commercialFeePresets=[
 {bp:50,label:'Maatwerk',note:'Afwijkende afspraak'},
 {bp:75,label:'Maatwerk',note:'Afwijkende afspraak'},
 {bp:100,label:'Vanaf € 5 mln',note:'Standaard bij zelfstandige bemiddeling vanaf € 5 miljoen'},
 {bp:150,label:'€ 1–5 mln',note:'Standaard vanaf € 1 miljoen tot € 5 miljoen; algemeen uitgangspunt openbaar'},
 {bp:200,label:'Onder € 1 mln',note:'Standaard bij zelfstandige bemiddeling onder € 1 miljoen'},
] as const;
export type CommercialFeeBasisPoint=typeof commercialFeePresets[number]['bp'];
export function suggestedCommercialFeeBp(value:number|null|undefined):CommercialFeeBasisPoint|null{
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return null;
 return value<1_000_000?200:value<5_000_000?150:100;
}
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
