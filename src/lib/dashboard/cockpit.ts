import type { Bieding } from '@/lib/biedingen/types';
import { bidDeadlineInstant, isVerlopen } from '@/lib/biedingen/format';
import { OPEN_BIEDING_STATUSSEN } from '@/lib/biedingen/status';
import type { UnifiedFeeRecord } from '@/lib/lifecycle/feeReporting';
import type { LopendeTransactie } from './lopendeTransacties';
import { PIPELINE_FASES } from '@/data/mock-data';

type DeadlineBod = Pick<Bieding,'id'|'objectId'|'relatieId'|'status'|'richting'|'geldigTot'|'geldigTotTijd'|'bedrag'>;
type DeadlineObject = { id:string; titel:string; status:string; isArchived?:boolean; softDeletedAt?:string|null };
const amsterdamDay = (now:Date) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const dayPlus = (day:string, days:number) => {
 const date=new Date(day+'T12:00:00Z'); date.setUTCDate(date.getUTCDate()+days); return date.toISOString().slice(0,10);
};
const validDay = (date:string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date+'T12:00:00Z').toISOString().slice(0,10)===date;

/** Geldigheid van uitgebracht bod, geen uiterste inschrijving of interne taakdeadline.
 * Zeven Amsterdamse kalenderdagen inclusief vandaag; datum zonder tijd blijft tijd onbekend. */
export function komendeBodGeldigheid(biedingen:DeadlineBod[], objecten:DeadlineObject[], now:Date){
 const today=amsterdamDay(now), end=dayPlus(today,6);
 const objectById=new Map(objecten.filter(o=>!o.isArchived&&!o.softDeletedAt&&!['verkocht','ingetrokken','afgevallen'].includes(o.status)).map(o=>[o.id,o]));
 const seen=new Set<string>(); let ongeldigeRegistraties=0;
 const items=biedingen.flatMap(b=>{
  const object=objectById.get(b.objectId);
  if(!object||seen.has(b.id)||!OPEN_BIEDING_STATUSSEN.includes(b.status)||b.richting==='intern'||!b.geldigTot)return [];
  seen.add(b.id);
  if(!validDay(b.geldigTot)){ongeldigeRegistraties++;return [];}
  if(b.geldigTot<today||b.geldigTot>end)return [];
  const tijd=b.geldigTotTijd?.slice(0,8)??null;
  if(tijd&&bidDeadlineInstant(b.geldigTot,tijd)===null){ongeldigeRegistraties++;return [];}
  if(isVerlopen(b,now))return [];
  return [{...b,objectTitel:object.titel,datum:b.geldigTot,tijd}];
 }).sort((a,b)=>a.datum.localeCompare(b.datum)||(a.tijd??'99:99').localeCompare(b.tijd??'99:99')||a.id.localeCompare(b.id));
 return {items,ongeldigeRegistraties};
}

/** Zelfde jaar- en datumselectie als summarizeUnifiedFees; geen forecast of referentiebedragen. */
export function gerealiseerdeCourtagePerMaand(rows:UnifiedFeeRecord[], jaar:number):number[]{
 const maanden=Array<number>(12).fill(0);
 for(const row of rows){
  if(!(row.realizedFee>0)||!row.realizedAt)continue;
  const datum=new Date(row.realizedAt);
  if(datum.getFullYear()===jaar)maanden[datum.getMonth()]+=row.realizedFee;
 }
 return maanden;
}

/** Input: volledige canonieke selectie, één meest gevorderd lopend traject per object. */
export function lopendeFaseVerdeling(items:LopendeTransactie[]){
 const counts=new Map<string,number>(),seen=new Set<string>();
 for(const item of items){if(seen.has(item.objectId))continue;seen.add(item.objectId);counts.set(item.fase,(counts.get(item.fase)??0)+1);}
 return PIPELINE_FASES.filter(f=>counts.has(f.key)).map(f=>({fase:f.key,label:f.label,aantal:counts.get(f.key)!}));
}
