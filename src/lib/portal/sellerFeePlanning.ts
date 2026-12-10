import {suggestedCommercialFeeBp} from '../courtageStaffel';
/** Internal commercial planning only, not a debt, legal agreement or CRM revenue record. */
export function calculateBrokerageSplit(value:number,totalBp:number,bitoShareBp:number){
 if(!Number.isFinite(value)||value<=0||value>1e12||!Number.isInteger(totalBp)||totalBp<0||totalBp>10000||!Number.isInteger(bitoShareBp)||bitoShareBp<0||bitoShareBp>10000)return null;
 const grossCents=Math.round(value*totalBp/100);
 const bitoCents=Math.round(grossCents*bitoShareBp/10000);
 return {total:grossCents/100,bito:bitoCents/100,partner:(grossCents-bitoCents)/100};
}
export function brokerageSuggestion(value:number,cooperation:boolean){
 return cooperation?null:suggestedCommercialFeeBp(value);
}
const pct=(bp:number)=>(bp/100).toLocaleString('nl-NL',{maximumFractionDigits:2});
/** Draft seller fee only, never includes internal allocation. No default trigger.
 * Staff must specify and review the exact legal text before sending. */
export function sellerFeeDraft(input:{percentageBp:number;basis:string;entitlement:string;payment:string;noncompletion:string;precedence:string}):string|null{
 if(!Number.isInteger(input.percentageBp)||input.percentageBp<=0||input.percentageBp>10000)return null;
 const entries=[input.basis,input.entitlement,input.payment,input.noncompletion,input.precedence];
 if(entries.some(s=>typeof s!=='string'||!s.trim()||s.trim().length>1000))return null;
 return ['Concept afzonderlijke verkoperscourtage (te beoordelen):','Betalingsplichtige: de in deze overeenkomst benoemde verkoper, uitsluitend voor de daarin omschreven transactie.','Courtage: '+pct(input.percentageBp)+'% excl. btw.','Berekeningsgrondslag: '+input.basis.trim(),'Ontstaan aanspraak: '+input.entitlement.trim(),'Opeisbaarheid, facturering en betaling: '+input.payment.trim(),'Voorbehouden en niet-doorgaan transactie: '+input.noncompletion.trim(),'Verhouding tot overige voorwaarden: '+input.precedence.trim(),'Deze afspraak staat los van eventuele koperfee en publicatierechten.'].join('\n');
}
