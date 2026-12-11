import type {BrokerageChoice} from '@/components/pipeline/BrokerageRegister';
import type {Relatie,ObjectVastgoed,Deal} from '@/data/mock-data';
import {BIEDING_STATUS_LABELS,type BiedingStatus} from '@/lib/biedingen/types';
import {z} from 'zod';
const id=z.string().uuid();
const money=(n:number)=>n.toLocaleString('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0});
type Relation=Pick<Relatie,'id'|'bedrijfsnaam'|'contactpersoon'|'softDeletedAt'>;
type ObjectRow=Pick<ObjectVastgoed,'id'|'titel'|'adres'|'plaats'|'softDeletedAt'|'isArchived'>;
type DealRow=Pick<Deal,'id'|'objectId'|'relatieId'|'fase'|'softDeletedAt'|'isArchived'>;
function sorted(items:BrokerageChoice[]){return items.sort((a,b)=>a.label.localeCompare(b.label,'nl')||a.id.localeCompare(b.id));}
export function brokerageDossierChoices(relations:readonly Relation[],objects:readonly ObjectRow[],deals:readonly DealRow[]){
 const relationChoices=sorted(relations.filter(r=>!r.softDeletedAt&&id.safeParse(r.id).success).map(r=>({id:r.id,label:r.bedrijfsnaam.trim()||r.contactpersoon.trim()||r.id})));
 const names=new Map(relationChoices.map(r=>[r.id,r.label]));
 const objectChoices=sorted(objects.filter(o=>!o.softDeletedAt&&id.safeParse(o.id).success).map(o=>({id:o.id,label:[o.adres||o.titel,o.plaats].filter(Boolean).join(', ')||o.id})));
 const objectMap=new Map(objects.filter(o=>!o.softDeletedAt&&!o.isArchived).map(o=>[o.id,o]));
 return {relations:relationChoices,objects:objectChoices,choicesForObject:(objectId:string)=>({bids:[],deals:objectMap.has(objectId)?sorted(deals.filter(d=>d.objectId===objectId&&!d.softDeletedAt&&!d.isArchived&&names.has(d.relatieId)&&id.safeParse(d.id).success).map(d=>({id:d.id,label:names.get(d.relatieId)+' · '+d.fase.replaceAll('_',' '),relationId:d.relatieId}))):[]})};
}
export const brokerageBidRows=z.array(z.object({id,object_id:id,relatie_id:id,deal_id:id.nullable(),bedrag:z.number().int().safe().nullable(),currency:z.literal('EUR'),bieddatum:z.string(),status:z.string()}).strict()).max(500);
export function brokerageBidChoices(raw:unknown,objectId:string,relations:readonly BrokerageChoice[]):BrokerageChoice[]{
 const rows=brokerageBidRows.parse(raw);
 if(rows.some(r=>r.object_id!==objectId)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Onjuiste biedingenkoppeling');
 const names=new Map(relations.map(r=>[r.id,r.label]));
 return rows.filter(r=>names.has(r.relatie_id)).map(r=>({id:r.id,relationId:r.relatie_id,dealId:r.deal_id,basisCents:r.bedrag!==null&&r.bedrag>0&&r.bedrag<=1e12?r.bedrag*100:null,label:[names.get(r.relatie_id),r.bedrag===null?'Geen bedrag':money(r.bedrag),r.bieddatum,BIEDING_STATUS_LABELS[r.status as BiedingStatus]??r.status].join(' · ')}));
}
export function brokerageEligibleLinks(side:'koper'|'verkoper',payer:string,bids:readonly BrokerageChoice[],deals:readonly BrokerageChoice[],selectedBid:string|null,selectedDeal:string|null){
 const eligible=(c:BrokerageChoice)=>side==='verkoper'||(payer!==''&&(!c.relationId||c.relationId===payer));
 return {bids:bids.filter(b=>eligible(b)&&(!selectedDeal||b.dealId===undefined||b.dealId===selectedDeal)),deals:deals.filter(d=>eligible(d)&&(!selectedBid||!bids.some(b=>b.id===selectedBid&&b.dealId!==undefined&&b.dealId!==d.id)))};
}
