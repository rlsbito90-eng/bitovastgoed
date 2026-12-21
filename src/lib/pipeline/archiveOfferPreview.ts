import type { Bieding, BiedingStatus } from '@/lib/biedingen/types';
import { ACTIEVE_BIEDING_STATUSSEN } from '@/lib/biedingen/status';

/** Read-only archive proposal. A later atomic server command must re-check the live object and offers. */
type HistoryRecord = Pick<Bieding,'id'|'objectId'|'relatieId'|'bedrag'|'status'|'richting'|'bodKarakter'|'offerType'|'bieddatum'|'createdAt'|'voorwaarden'|'archivePreviousStatus'>;
type Ordering = 'bid-date'|'registration'|'unknown'|'none';
type Last = { bid:HistoryRecord|null; order:Ordering };
const day=(value:string)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const parsed=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===value?value:null;
};
const registration=(value:string)=>{const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:null;};
function latest(records:readonly HistoryRecord[]):Last {
  if(!records.length)return {bid:null,order:'none'};
  // Missing or malformed real bid dates could change who was last: never guess.
  if(records.some(b=>!day(b.bieddatum)))return {bid:null,order:'unknown'};
  const dates=records.map(b=>b.bieddatum).sort();
  const date=dates[dates.length-1];
  const sameDay=records.filter(b=>b.bieddatum===date);
  if(sameDay.length===1)return {bid:sameDay[0],order:'bid-date'};
  if(sameDay.some(b=>registration(b.createdAt)===null))return {bid:null,order:'unknown'};
  const sorted=[...sameDay].sort((a,b)=>registration(b.createdAt)!-registration(a.createdAt)!||a.id.localeCompare(b.id));
  // Stable ids are useful for deterministic display, but do not prove which of two simultaneous registrations is later.
  if(registration(sorted[0].createdAt)===registration(sorted[1].createdAt))return {bid:null,order:'unknown'};
  return {bid:sorted[0],order:'registration'};
}
export function archiveOfferPreview(objectId:string,complete:boolean,offers:readonly HistoryRecord[]) {
  if(!complete)return {complete:false as const,close:[],lastBuyer:{bid:null,order:'unknown'} as Last,lastExternal:{bid:null,order:'unknown'} as Last};
  const rows=offers.filter(b=>b.objectId===objectId);
  const external=rows.filter(b=>b.richting!=='intern'&&b.status!=='concept'&&(b.status!=='afgesloten_archief'||(b.archivePreviousStatus!=null&&b.archivePreviousStatus!=='concept')));
  // Preview only. Persisted closure is performed by the separate reviewed server transaction.
  const close=rows.filter(b=>ACTIEVE_BIEDING_STATUSSEN.includes(b.status))
    .map(b=>({id:b.id,objectId:b.objectId,relatieId:b.relatieId,originalStatus:b.status as BiedingStatus,proposedStatus:'afgesloten_archief' as const}));
  return {complete:true as const,close,lastBuyer:latest(external.filter(b=>b.richting==='van_koper')),lastExternal:latest(external)};
}
