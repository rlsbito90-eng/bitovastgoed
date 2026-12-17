import {z} from 'zod';
const id=z.string().uuid(),revision=z.number().int().positive().max(2147483647),hash=z.string().regex(/^[0-9a-f]{64}$/);
const confirmation={versie:id,hash,bevoegd:z.literal(true),akkoord:z.literal(true)};
const objectTarget={id,revision,soort:z.enum(['object_nda','buyer_fee'])};
export const platformTermsCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('bevestigen'),...confirmation}).strict()
]);
export const objectTermsCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),...objectTarget}).strict(),
 z.object({actie:z.literal('bevestigen'),...objectTarget,...confirmation}).strict()
]);
const date=z.string().datetime({offset:true});
const text=z.string().min(1).max(12000);
const required={versie:id,hash,tekst:text};
const pending={status:z.literal('akkoord_verplicht'),...required,bewijs:z.null(),datum:z.null()};
const accepted={status:z.literal('geaccepteerd'),...required,bewijs:id,datum:date};
export const platformTermsResponse=z.discriminatedUnion('status',[
 z.object({...pending,nummer:revision.optional(),geldigTot:date.nullable()}).strict(),
 z.object({...accepted,nummer:revision.optional(),geldigTot:date.nullable()}).strict()
]);
export const objectTermsResponse=z.discriminatedUnion('status',[
 z.object({...objectTarget,...pending,nummer:revision.optional(),percentageBp:z.number().int().min(1).max(10000).optional()}).strict(),
 z.object({...objectTarget,...accepted,nummer:revision.optional(),percentageBp:z.number().int().min(1).max(10000).optional()}).strict(),
 z.object({...objectTarget,status:z.literal('niet_verplicht'),versie:z.null(),hash:z.null(),tekst:z.null(),bewijs:z.null(),datum:z.null()}).strict()
]);
export const platformPdfCommand=z.object({versie:id,hash}).strict();
export type PlatformTermsCommand=z.infer<typeof platformTermsCommand>;
export type ObjectTermsCommand=z.infer<typeof objectTermsCommand>;
export type PlatformTermsResponse=z.infer<typeof platformTermsResponse>;
export type ObjectTermsResponse=z.infer<typeof objectTermsResponse>;
export function matchesPlatformTerms(cmd:PlatformTermsCommand,result:PlatformTermsResponse){
 return cmd.actie==='lezen'||(result.status==='geaccepteerd'&&result.versie===cmd.versie&&result.hash===cmd.hash);
}
export function matchesObjectTerms(cmd:ObjectTermsCommand,result:ObjectTermsResponse){
 return result.id===cmd.id&&result.revision===cmd.revision&&result.soort===cmd.soort&&
  (cmd.actie==='lezen'||(result.status==='geaccepteerd'&&result.versie===cmd.versie&&result.hash===cmd.hash));
}
export function maakVersionedTermsClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function post(scope:'platform'|'object',cmd:PlatformTermsCommand|ObjectTermsCommand){
  const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/portal/akkoorden/'+scope,{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Akkoord niet beschikbaar');
  return r.json();
 }
 return {
  async platform(cmd:PlatformTermsCommand){const c=platformTermsCommand.parse(cmd);const result=platformTermsResponse.parse(await post('platform',c));if(!matchesPlatformTerms(c,result))throw Error('Onjuiste akkoordbevestiging');return result;},
  async object(cmd:ObjectTermsCommand){const c=objectTermsCommand.parse(cmd);const result=objectTermsResponse.parse(await post('object',c));if(!matchesObjectTerms(c,result))throw Error('Onjuiste akkoordbevestiging');return result;}
 };
}
