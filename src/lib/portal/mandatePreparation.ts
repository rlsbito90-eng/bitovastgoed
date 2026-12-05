// Calendar dates, not elapsed milliseconds in the Amsterdam timezone.
export const DEFAULT_PREPARATION_DAYS=7;
const format=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'});
export function amsterdamCalendarDate(now:Date):string {
 if(!Number.isFinite(now.getTime()))return '';
 const parts=format.formatToParts(now);
 const p=(key:string)=>parts.find(x=>x.type===key)?.value??'';
 return p('year')+'-'+p('month')+'-'+p('day');
}
export function addPreparationDays(date:string,days=DEFAULT_PREPARATION_DAYS):string {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isInteger(days)||days<1||days>89)return '';
 const d=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return '';
 d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10);
}
/** Draft only, expressly added by staff before the seller sees the terms.
 * The optional hard deadline is an explicit field; internal targets are not contractual.
 * No automatic contractual obligations are inferred from this helper.
 */
export const PREPARATION_CLAUSE_DRAFT='Tijdens de voorbereiding informeert de verkoper ons over andere verkoopinitiatieven en relevante wijzigingen, zodat wij de gelegenheid hebben de publicatie voor te bereiden. Bestaande onderhandelingen en uitzonderingen kunnen afzonderlijk worden vastgelegd. De voorbereiding telt niet mee voor de publicatie-exclusiviteitsperiode, die aanvangt bij eerste publicatie. Bij langdurige vertraging stemmen partijen af of de opdracht en toestemming nog actueel zijn. De verkoper kan de voorbereidingsafspraak beëindigen; een uitdrukkelijk overeengekomen uiterste publicatiedatum blijft van toepassing.';
