import {z} from 'zod';
const id=z.string().uuid(),hash=z.string().regex(/^[a-f0-9]{64}$/),rev=z.number().int().nonnegative().max(2147483647),date=z.string().datetime({offset:true});
export const onboardingParty=z.object({naam:z.string().trim().min(1).max(200),adres:z.string().trim().min(1).max(300),land:z.string().trim().min(1).max(100),registratienummer:z.string().trim().min(1).max(100),vertegenwoordiger:z.string().trim().min(1).max(200)}).strict();
export const onboardingCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('bevestigen'),versie:id,hash,accountRevision:rev,partij:onboardingParty,bevoegd:z.literal(true),akkoord:z.literal(true)}).strict()
]);
const base={accountRevision:rev,versie:id,nummer:rev.min(1),hash,tekst:z.string().min(1).max(12000),geldigTot:date.nullable(),toegang:z.literal(false)};
export const onboardingResponse=z.discriminatedUnion('status',[
 z.object({...base,status:z.literal('akkoord_verplicht'),bewijs:z.null(),datum:z.null(),partij:z.null(),correctieReden:z.enum(['partijgegevens','vertegenwoordiger','bevoegdheid','overig']).optional()}).strict(),
 z.object({...base,status:z.literal('registratieakkoord'),bewijs:id,datum:date,partij:onboardingParty}).strict()
]);
export type OnboardingParty=z.infer<typeof onboardingParty>;
export type OnboardingCommand=z.infer<typeof onboardingCommand>;
export type OnboardingResponse=z.infer<typeof onboardingResponse>;
export function matchesOnboarding(cmd:OnboardingCommand,result:OnboardingResponse){
 return cmd.actie==='lezen'||(result.status==='registratieakkoord'&&result.versie===cmd.versie&&result.hash===cmd.hash&&result.accountRevision===cmd.accountRevision&&JSON.stringify(result.partij)===JSON.stringify(cmd.partij));
}
export function maakOnboardingClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cmd:OnboardingCommand)=>{
  const c=onboardingCommand.parse(cmd);const t=await token();if(!t)throw Error('Geen sessie');
  const response=await send('/api/portal/akkoorden/registratie',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(c),credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Registratieakkoord niet beschikbaar');
  const result=onboardingResponse.parse(await response.json());if(!matchesOnboarding(c,result))throw Error('Registratieakkoord niet bevestigd');return result;
 };
}
