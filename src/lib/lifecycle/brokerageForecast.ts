import {calculateBrokerageSplit} from '../portal/sellerFeePlanning';
export type ForecastPayer='koper'|'verkoper';
export type BrokerageForecastDraft={percentage?:number;bedrag:number;structuur:string};
const fmt=(n:number)=>n.toLocaleString('nl-NL',{maximumFractionDigits:4});
const eur=(n:number)=>n.toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
/** Adapt exactly one fee stream into the legacy aggregate object forecast.
 * The forecast is the Bito share, not the gross fee. Do not invent a rounded
 * rate: old bid previews extrapolate percentage directly to a bid price.
 * A nonrepresentable rate is stored as amount only, with an explicit note. */
export function buildBrokerageForecast(input:{value:number;totalBp:number;bitoShareBp:number;payer:ForecastPayer}):BrokerageForecastDraft|null{
 if(input.payer!=='koper'&&input.payer!=='verkoper')return null;
 const split=calculateBrokerageSplit(input.value,input.totalBp,input.bitoShareBp);
 if(!split||input.totalBp<=0)return null;
 const product=input.totalBp*input.bitoShareBp;
 const effectiveBp=product/10000;
 const percentage=Number.isInteger(effectiveBp)?effectiveBp/100:undefined;
 const structure=[
  'Indicatieve '+input.payer+'fee (excl. btw); basis vraagprijs '+eur(input.value),
  'totale courtage '+fmt(input.totalBp/100)+'% ('+eur(split.total)+')',
  'Bito '+fmt(input.bitoShareBp/100)+'% van courtage ('+eur(split.bito)+')',
  'partner(s) '+eur(split.partner),
  'effectief '+fmt(effectiveBp/100)+'% van vraagprijs',
  ...(percentage===undefined?['bedragprognose; effectief percentage niet exact op twee decimalen, geen automatische extrapolatie']:[]),
  'geen contractueel akkoord'
 ].join(' · ');
 return {percentage,bedrag:split.bito,structuur:structure};
}
