import {z} from 'zod';
import {mandateTerms,mandateHash} from '../../../portal/mandateLinkContract';
const id=z.string().uuid();
const draft=mandateTerms.omit({partij:true,contact:true});
export const inviteRequest=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),objectId:id}).strict(),
 z.object({actie:z.literal('uitnodigen'),objectId:id,expectedMandate:id.nullable(),partijId:id,contactId:id,voorwaarden:draft,gecontroleerd:z.literal(true)}).strict(),
 z.object({actie:z.literal('intrekken'),objectId:id,inviteId:id}).strict(),
 z.object({actie:z.literal('beoordelen'),objectId:id,inviteId:id,hash:mandateHash,bevoegdheidGecontroleerd:z.literal(true)}).strict()
]);
export type InviteRequest=z.infer<typeof inviteRequest>;
export const inviteWorkspace=z.object({ok:z.literal(true),objectId:id,contacten:z.array(z.object({id,partijId:id,label:z.string(),email:z.string().email()}).strict()).max(100),uitnodigingen:z.array(z.object({id,status:z.enum(['open','verlopen','ingetrokken','ontvangen','goedgekeurd']),voorwaarden:mandateTerms,hash:mandateHash,geldigTot:z.string(),naam:z.string().nullable(),ontvangenOp:z.string().nullable(),mandaatId:id.nullable()}).strict()).max(20),link:z.string().url().nullable().optional()}).strict();
export type InviteWorkspace=z.infer<typeof inviteWorkspace>;
export function maakInviteClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:InviteRequest,signal?:AbortSignal)=>{
  const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/internal/connect/mandaatlink',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(inviteRequest.parse(cmd)),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Uitnodiging niet beschikbaar');
  const w=inviteWorkspace.parse(await r.json());if(w.objectId!==cmd.objectId)throw Error('Objectscope ongeldig');
  if(cmd.actie==='uitnodigen'&&!w.link)throw Error('Link niet bevestigd');return w;
 };
}
