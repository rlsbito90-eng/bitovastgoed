import {z} from 'zod';
import {activityProgress} from '../../../portal/activityContract';
import {momentSchema} from '../../../portal/viewingMoments';
const id=z.string().uuid(),scope={objectId:id,relatieId:id.nullable()};
export const followupRequest=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('interesse_historie'),...scope,cursor:id.nullable()}).strict(),
 z.object({actie:z.literal('interesse_toewijzen'),...scope,eventId:id}).strict(),
 z.object({actie:z.literal('voortgang_delen'),...scope,eventId:id,verwachteVersie:z.number().int().nonnegative(),status:activityProgress}).strict()
]);
export type FollowupRequest=z.infer<typeof followupRequest>;
export const followupPage=z.object({ok:z.literal(true),...scope,items:z.array(z.object({eventId:id,relatieId:id,candidateId:id,relatie:z.string(),contact:z.string(),revision:z.number().int().positive(),datum:z.string().datetime({offset:true}),uitkomst:z.enum(['toegevoegd','fase_bijgewerkt','bestaand','herbeoordelen']),type:z.enum(['interesse','bezichtiging','bod']),voorkeur:z.string().max(300).nullable(),momenten:z.array(momentSchema).max(5),taakId:id.nullable(),taakStatus:z.string().nullable(),gedeeldeStatus:activityProgress.optional(),voortgangVersie:z.number().int().nonnegative().optional()}).strict()).max(25),nextCursor:id.nullable()}).strict();
export type FollowupPage=z.infer<typeof followupPage>;
export function maakInterestFollowupClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:FollowupRequest,signal?:AbortSignal)=>{
  const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/internal/connect/interesse',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(followupRequest.parse(cmd)),cache:'no-store',credentials:'omit',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Opvolging niet beschikbaar');
  const p=followupPage.parse(await r.json());if(p.objectId!==cmd.objectId||p.relatieId!==cmd.relatieId||(cmd.relatieId&&p.items.some(i=>i.relatieId!==cmd.relatieId)))throw Error('Onjuiste opvolging');return p;
 };
}
