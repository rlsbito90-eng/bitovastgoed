import {z} from 'zod';
const id=z.string().uuid(),hash=z.string().regex(/^[0-9a-f]{64}$/),date=z.string().datetime({offset:true});
export const receiptRow=z.object({
 bewijs:id,soort:z.enum(['platform_nda','object_nda','buyer_fee']),objectId:id.nullable(),voorwaardenId:id,versie:z.number().int().positive(),hash,tekst:z.string().min(1).max(12000),partij:z.string().min(1).max(250).nullable(),contact:z.string().min(1).max(250).nullable(),datum:date,bevoegd:z.literal(true),ingetrokken:z.boolean()
}).strict().refine(x=>(x.soort==='platform_nda')===(x.objectId===null));
export const receiptRows=z.array(receiptRow).max(26);
export const receiptPage=z.object({items:z.array(receiptRow).max(25),nextCursor:id.nullable()}).strict();
export const ownReceiptCommand=z.object({cursor:id.nullable()}).strict();
export const relationReceiptCommand=ownReceiptCommand.extend({relatieId:id}).strict();
export const relationReceiptPage=receiptPage.extend({relatieId:id}).strict();
export type ReceiptRow=z.infer<typeof receiptRow>;
export type ReceiptPage=z.infer<typeof receiptPage>;
export function paginateReceipts(raw:unknown){const rows=receiptRows.parse(raw);return {items:rows.slice(0,25),nextCursor:rows.length===26?rows[24].bewijs:null};}
export const receiptTitles={platform_nda:'Algemene geheimhoudingsovereenkomst',object_nda:'Aanvullende geheimhoudingsovereenkomst',buyer_fee:'Koperfee-overeenkomst'} as const;
export function maakOwnReceiptClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cursor:string|null)=>{
  const cmd=ownReceiptCommand.parse({cursor});const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/portal/akkoorden/historie',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'omit',cache:'no-store',redirect:'error'});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Overeenkomsten niet beschikbaar');
  return receiptPage.parse(await r.json());
 };
}
