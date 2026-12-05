import {z} from 'zod';
const id=z.string().uuid(),revision=z.number().int().nonnegative().max(2147483647);
export const inboxStatus=z.enum(['in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken']);
export const inboxAction=z.enum(['afwijzen','opschorten','intrekken','herbeoordelen']);
export const inboxContact=z.object({relatieId:id,contactpersoonId:id,label:z.string().min(1).max(500)}).strict();
export const inboxItem=z.object({id,status:inboxStatus,revision,relatieId:id.nullable(),contactpersoonId:id.nullable(),naam:z.string().min(1).max(200),email:z.string().email().max(254).or(z.literal('')),emailGeverifieerd:z.boolean(),koppeling:z.enum(['uniek_contact','alleen_relatie','meerdere_matches','geen_match']),contactOpties:z.array(inboxContact).max(10)}).strict().refine(x=>x.emailGeverifieerd?!!x.email:(!x.email&&x.contactOpties.length===0));
export const inboxPage=z.object({items:z.array(inboxItem).max(20),nextCursor:id.nullable()}).strict().refine(x=>new Set(x.items.map(i=>i.id)).size===x.items.length&&(!x.nextCursor||x.items.at(-1)?.id===x.nextCursor));
export const inboxCommand=z.discriminatedUnion('actie',[z.object({actie:z.literal('lezen'),cursor:id.nullable()}).strict(),z.object({actie:z.literal('status'),accountId:id,expectedRevision:revision,statusActie:inboxAction}).strict()]);
export const inboxTransition=z.object({ok:z.literal(true),accountId:id,revision,status:inboxStatus}).strict();
export type InboxCommand=z.infer<typeof inboxCommand>;
export type InboxPage=z.infer<typeof inboxPage>;
export type InboxStatusAction=z.infer<typeof inboxAction>;
export const transitionStatus={afwijzen:'afgewezen',opschorten:'opgeschort',intrekken:'ingetrokken',herbeoordelen:'in_beoordeling'} as const;
export function maakAccountInboxClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function post(cmd:InboxCommand,signal?:AbortSignal){const input=inboxCommand.parse(cmd),t=await token();if(!t)throw Error('Geen interne sessie');const r=await send('/api/internal/connect/accounts',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(input),cache:'no-store',credentials:'omit',redirect:'error',signal});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Accountbeheer niet beschikbaar of dossier gewijzigd.');return r.json();}
 return {async read(cursor:string|null,signal?:AbortSignal){const p=inboxPage.parse(await post({actie:'lezen',cursor},signal));if(cursor&&p.items.some(x=>x.id<=cursor))throw Error('Ongeldige pagina');return p;},async transition(accountId:string,expectedRevision:number,statusActie:InboxStatusAction){const p=inboxTransition.parse(await post({actie:'status',accountId,expectedRevision,statusActie}));if(p.accountId!==accountId||p.revision!==expectedRevision+1||p.status!==transitionStatus[statusActie])throw Error('Statuswijziging niet bevestigd');return p;}};
}
