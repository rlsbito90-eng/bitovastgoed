import {z} from 'zod';
const id=z.string().uuid(),revision=z.number().int().nonnegative().max(2147483647);
const scope={relatieId:id,contactpersoonId:id};
export const contactControlCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen'),...scope}).strict(),
 z.object({actie:z.literal('wijzigen'),...scope,expectedRevision:revision.max(2147483646),geblokkeerd:z.boolean(),reden:z.string().trim().min(1).max(500)}).strict()
]);
export const contactControlState=z.object({...scope,revision,geblokkeerd:z.boolean(),goedgekeurd:z.number().int().nonnegative()}).strict();
export const contactControlResult=z.object({...scope,revision,geblokkeerd:z.boolean(),opgeschort:z.number().int().nonnegative()}).strict();
export type ContactControlCommand=z.infer<typeof contactControlCommand>;
export type ContactControlState=z.infer<typeof contactControlState>;
export type ContactControlResult=z.infer<typeof contactControlResult>;
export function maakContactControlClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 async function post(command:ContactControlCommand,signal?:AbortSignal){
  const cmd=contactControlCommand.parse(command),t=await token();if(!t)throw Error('Geen interne sessie');
  const r=await send('/api/internal/connect/contacttoegang',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Contacttoegang niet beschikbaar of gewijzigd');
  return r.json();
 }
 return {
  async read(relatieId:string,contactpersoonId:string,signal?:AbortSignal){const r=contactControlState.parse(await post({actie:'lezen',relatieId,contactpersoonId},signal));if(r.relatieId!==relatieId||r.contactpersoonId!==contactpersoonId)throw Error('Onjuiste contactkoppeling');return r;},
  async change(state:ContactControlState,geblokkeerd:boolean,reden:string){const r=contactControlResult.parse(await post({actie:'wijzigen',relatieId:state.relatieId,contactpersoonId:state.contactpersoonId,expectedRevision:state.revision,geblokkeerd,reden}));if(r.relatieId!==state.relatieId||r.contactpersoonId!==state.contactpersoonId||r.revision!==state.revision+1||r.geblokkeerd!==geblokkeerd||(!geblokkeerd&&r.opgeschort!==0))throw Error('Wijziging niet bevestigd');return r;}
 };
}
