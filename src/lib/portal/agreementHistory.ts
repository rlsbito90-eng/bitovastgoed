import {z} from 'zod';
const id=z.string().uuid(),kind=z.enum(['nda','fee']),revision=z.number().int().positive();
const scope={objectId:id,relatieId:id.nullable()};
export const historyRequest=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('historie'),...scope,cursor:id.nullable()}).strict(),
 z.object({actie:z.literal('bewijs'),...scope,bewijs:id}).strict()
]);
export type HistoryRequest=z.infer<typeof historyRequest>;
const row=z.object({bewijs:id,relatieId:id,contactId:id,partij:z.string().nullable(),contact:z.string().nullable(),kind,revision,datum:z.string().datetime({offset:true}),hash:z.string().regex(/^[0-9a-f]{64}$/),actueleVersie:z.boolean(),versieType:z.enum(['publicatie','voorwaarden']).optional(),ingetrokken:z.boolean().optional(),bevoegd:z.literal(true)}).strict();
export const historyPage=z.object({ok:z.literal(true),...scope,items:z.array(row).max(25),nextCursor:id.nullable()}).strict();
export const historyProof=z.object({ok:z.literal(true),...scope,item:row.extend({tekst:z.string().min(1).max(12000)}).strict()}).strict();
export type HistoryPage=z.infer<typeof historyPage>;
export type HistoryProof=z.infer<typeof historyProof>;
export function maakAgreementHistoryClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function request(cmd:HistoryRequest,signal?:AbortSignal){
  const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/internal/connect/voorwaardenhistorie',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(historyRequest.parse(cmd)),cache:'no-store',credentials:'omit',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Historie niet beschikbaar');return r.json();
 }
 return {async history(objectId:string,relatieId:string|null,cursor:string|null,signal?:AbortSignal){
  const p=historyPage.parse(await request({actie:'historie',objectId,relatieId,cursor},signal));
  if(p.objectId!==objectId||p.relatieId!==relatieId||(relatieId&&p.items.some(i=>i.relatieId!==relatieId)))throw Error('Onjuiste historie');return p;
 },async proof(objectId:string,relatieId:string|null,bewijs:string,signal?:AbortSignal){
  const p=historyProof.parse(await request({actie:'bewijs',objectId,relatieId,bewijs},signal));
  if(p.objectId!==objectId||p.relatieId!==relatieId||p.item.bewijs!==bewijs||(relatieId&&p.item.relatieId!==relatieId))throw Error('Onjuist bewijs');return p;
 }};
}
