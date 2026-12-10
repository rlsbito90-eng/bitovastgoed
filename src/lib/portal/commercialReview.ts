import type {ObjectTermsSelection} from './objectTermsConfigClient';
export {commercialFeePresets,suggestedCommercialFeeBp,type CommercialFeeBasisPoint} from '../courtageStaffel';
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
