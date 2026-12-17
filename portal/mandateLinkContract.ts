import {z} from 'zod';
export const secretPattern=/^[0-9a-f]{64}$/;
export const mandateHash=z.string().regex(secretPattern);
export const mandateTerms=z.object({
 object:z.string().trim().min(1).max(250),partij:z.string().min(1).max(250),contact:z.string().min(1).max(250),
 vorm:z.enum(['publicatie','volledig']),dagen:z.union([z.literal(14),z.literal(30),z.literal(45),z.literal(60),z.literal(90)]),nawerkingMaanden:z.number().int().min(0).max(12),
 startwijze:z.enum(['publicatie','akkoord','handmatig']).optional(),startdatum:z.iso.date().nullable().optional(),uiterlijkPubliceren:z.iso.date().nullable(),tekst:z.string().trim().min(1).max(12000),uitzonderingen:z.string().max(3000),niveau:z.enum(['besloten','geselecteerd','vertrouwelijk']),locatie:z.enum(['verborgen','regio','plaats','adres']),media:z.object({fotos:z.boolean(),documenten:z.boolean()}).strict()
}).strict();
export const sellerCommand=z.discriminatedUnion('actie',[z.object({actie:z.literal('lezen')}).strict(),z.object({actie:z.literal('bevestigen'),hash:mandateHash,naam:z.string().trim().min(2).max(160),bevoegd:z.literal(true),akkoord:z.literal(true)}).strict()]);
export type SellerCommand=z.infer<typeof sellerCommand>;
export const sellerResponse=z.discriminatedUnion('status',[
 z.object({ok:z.literal(true),status:z.literal('open'),voorwaarden:mandateTerms,hash:mandateHash,geldigTot:z.string()}).strict(),
 z.object({ok:z.literal(true),status:z.literal('ontvangen'),bewijs:z.string().uuid(),datum:z.string()}).strict()
]);
export type SellerResponse=z.infer<typeof sellerResponse>;
export function maakMandaatLinkClient(token:string,send:typeof fetch=fetch){
 return async(cmd:SellerCommand,signal?:AbortSignal)=>{
  if(!secretPattern.test(token))throw Error('Link ongeldig');
  const r=await send('/api/verkoper/mandaat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(sellerCommand.parse(cmd)),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Link niet beschikbaar');
  return sellerResponse.parse(await r.json());
 };
}
