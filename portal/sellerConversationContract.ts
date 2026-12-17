import {z} from 'zod';
const id=z.string().uuid();
export const messageText=z.string().trim().min(1).max(2000);
export const conversationCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),releaseId:id}).strict(),
 z.object({actie:z.literal('versturen'),releaseId:id,requestId:id,tekst:messageText}).strict()
]);
export const conversationMessage=z.object({id,richting:z.enum(['verkoper','bito']),tekst:messageText,datum:z.string().datetime()}).strict();
export const conversationPage=z.object({items:z.array(conversationMessage).max(100)}).strict().refine(v=>new Set(v.items.map(m=>m.id)).size===v.items.length);
export const conversationReceipt=z.object({ok:z.literal(true),id}).strict();
export type ConversationCommand=z.infer<typeof conversationCommand>;
export type ConversationPage=z.infer<typeof conversationPage>;
export type ConversationClient=(cmd:ConversationCommand,signal?:AbortSignal)=>Promise<unknown>;
export function maakSellerConversationClient(token:()=>Promise<string|null>,send:typeof fetch=fetch):ConversationClient{
 return async(cmd,signal)=>{
  const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');
  const r=await send('/api/verkoper/berichten',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(conversationCommand.parse(cmd)),cache:'no-store',credentials:'same-origin',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Dossiergesprek niet beschikbaar');
  const v=await r.json();return cmd.actie==='lezen'?conversationPage.parse(v):conversationReceipt.parse(v);
 };
}
