import {z} from 'zod';
const revision=z.number().int().min(0).max(2147483647);
export const preferenceState=z.object({accountRevision:revision,version:revision,nieuwAanbod:z.boolean(),weekoverzicht:z.boolean()}).strict();
export const preferenceCommand=z.discriminatedUnion('actie',[z.object({actie:z.literal('lezen')}).strict(),preferenceState.extend({actie:z.literal('opslaan'),version:revision.max(2147483646)}).strict()]);
export type PreferenceState=z.infer<typeof preferenceState>;
export type PreferenceCommand=z.infer<typeof preferenceCommand>;
export const PREFERENCE_PATH='/api/portal/voorkeuren';
export function maakPreferenceClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:PreferenceCommand,signal?:AbortSignal)=>{
  const input=preferenceCommand.parse(cmd),t=await token();if(!t)throw Error('Geen sessie');
  const response=await send(PREFERENCE_PATH,{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(input),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Voorkeuren niet bevestigd');
  const state=preferenceState.parse(await response.json());
  if(input.actie==='opslaan'&&(state.accountRevision!==input.accountRevision||state.version!==input.version+1||state.nieuwAanbod!==input.nieuwAanbod||state.weekoverzicht!==input.weekoverzicht))throw Error('Voorkeuren niet bevestigd');
  return state;
 };
}
