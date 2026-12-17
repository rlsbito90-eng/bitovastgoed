import {z} from 'zod';
import {activityRequest,activityPage,type ActivityKind,type ActivityPage} from './activityContract';
import {bidStatusRequest,bidSubmitRequest,bidResponse,type BidDraft,type BidResponse} from './bidContract';
import {viewingMomentsSchema,viewingWindowSchema,momentSchema,type ViewingMoment} from './viewingMoments';
const id=z.string().uuid(),revision=z.number().int().positive().max(2147483647),kind=z.enum(['nda','fee']),hash=z.string().regex(/^[0-9a-f]{64}$/);
const target={id,revision,kind};
export const agreementRequest=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('afgeschermd'),cursor:id.nullable()}).strict(),
 bidStatusRequest,bidSubmitRequest,activityRequest,
 z.object({actie:z.literal('interesse_status'),id,revision}).strict(),
 z.object({actie:z.literal('interesse'),id,revision}).strict(),
 z.object({actie:z.literal('bezichtiging_status'),id,revision}).strict(),
 z.object({actie:z.literal('bezichtiging'),id,revision,voorkeur:z.string().trim().max(300),momenten:viewingMomentsSchema}).strict(),
 z.object({actie:z.literal('voorwaarden'),...target}).strict(),
 z.object({actie:z.literal('bevestigen'),...target,hash,bevoegd:z.literal(true),akkoord:z.literal(true)}).strict()
]);
export type AgreementRequest=z.infer<typeof agreementRequest>;
export const lockedPage=z.object({ok:z.literal(true),items:z.array(z.object({id,revision}).strict()).max(24),nextCursor:id.nullable()}).strict();
export const termsResponse=z.object({ok:z.literal(true),id,revision,kind,voorwaarden:z.object({tekst:z.string().min(1).max(12000),hash,partij:z.string().min(1).max(250),contact:z.string().min(1).max(250)}).strict().nullable()}).strict();
export const acceptanceResponse=z.object({ok:z.literal(true),id,revision,kind,hash,bewijs:id}).strict();
export const interestResponse=z.object({ok:z.literal(true),id,revision,bewijs:id.nullable()}).strict();
export const viewingResponse=z.object({ok:z.literal(true),id,revision,status:z.enum(['toegestaan','fee_verplicht']),bewijs:id.nullable(),venster:viewingWindowSchema,momenten:z.array(momentSchema).max(5),voorkeur:z.string().max(300).nullable()}).strict();
export type ViewingResponse=z.infer<typeof viewingResponse>;
export type InterestResponse=z.infer<typeof interestResponse>;
export type LockedPage=z.infer<typeof lockedPage>;
export type TermsResponse=z.infer<typeof termsResponse>;
export type AcceptanceResponse=z.infer<typeof acceptanceResponse>;
export interface AgreementClient{
 locked:(cursor:string|null)=>Promise<LockedPage>;
 activities?:(cursor:string|null,type:ActivityKind|null)=>Promise<ActivityPage>;
 bidStatus?:(id:string,revision:number)=>Promise<BidResponse>;
 bid?:(id:string,revision:number,requestId:string,bod:BidDraft)=>Promise<BidResponse>;
 interestStatus?:(id:string,revision:number)=>Promise<InterestResponse>;
 interest?:(id:string,revision:number)=>Promise<InterestResponse>;
 viewingStatus?:(id:string,revision:number)=>Promise<ViewingResponse>;
 viewing?:(id:string,revision:number,momenten:ViewingMoment[],voorkeur:string)=>Promise<ViewingResponse>;
 terms:(id:string,revision:number,kind:'nda'|'fee')=>Promise<TermsResponse>;
 accept:(terms:TermsResponse)=>Promise<AcceptanceResponse>;
}
export function maakAgreementClient(token:()=>Promise<string|null>,send:typeof fetch=fetch):AgreementClient{
 async function post(cmd:AgreementRequest){
  const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/portal/voorwaarden',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(agreementRequest.parse(cmd)),credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Voorwaarden niet beschikbaar');
  return r.json();
 }
 return {
  async interestStatus(id,revision){const r=interestResponse.parse(await post({actie:'interesse_status',id,revision}));if(r.id!==id||r.revision!==revision)throw Error('Onjuiste propositie');return r;},
  async interest(id,revision){const r=interestResponse.parse(await post({actie:'interesse',id,revision}));if(r.id!==id||r.revision!==revision||!r.bewijs)throw Error('Interesse niet bevestigd');return r;},
  async viewingStatus(id,revision){const r=viewingResponse.parse(await post({actie:'bezichtiging_status',id,revision}));if(r.id!==id||r.revision!==revision||(r.status==='fee_verplicht'&&r.bewijs))throw Error('Onjuiste aanvraagstatus');return r;},
  async viewing(id,revision,momenten,voorkeur){const r=viewingResponse.parse(await post({actie:'bezichtiging',id,revision,momenten,voorkeur}));if(r.id!==id||r.revision!==revision||(r.status==='toegestaan'?!r.bewijs:Boolean(r.bewijs)))throw Error('Aanvraag niet bevestigd');return r;},
  async bidStatus(id,revision){const r=bidResponse.parse(await post({actie:'bod_status',id,revision}));if(r.id!==id||r.revision!==revision||r.bewijs)throw Error('Onjuiste biedstatus');return r;},
  async bid(id,revision,requestId,bod){const r=bidResponse.parse(await post({actie:'bod',id,revision,requestId,bod,bevestigd:true}));if(r.id!==id||r.revision!==revision||(r.status==='toegestaan'&&(!r.bewijs||JSON.stringify(r.bod)!==JSON.stringify(bidSubmitRequest.parse({actie:'bod',id,revision,requestId,bod,bevestigd:true}).bod))))throw Error('Bod niet bevestigd');return r;},
  async activities(cursor,type){const p=activityPage.parse(await post({actie:'activiteiten',cursor,type}));if(type&&p.items.some(i=>i.type!==type))throw Error('Onjuiste activiteiten');return p;},
  async locked(cursor){return lockedPage.parse(await post({actie:'afgeschermd',cursor}));},
  async terms(id,revision,kind){const v=termsResponse.parse(await post({actie:'voorwaarden',id,revision,kind}));if(v.id!==id||v.revision!==revision||v.kind!==kind)throw Error('Onjuiste versie');return v;},
  async accept(t){if(!t.voorwaarden)throw Error('Geen voorwaarden');const v=acceptanceResponse.parse(await post({actie:'bevestigen',id:t.id,revision:t.revision,kind:t.kind,hash:t.voorwaarden.hash,bevoegd:true,akkoord:true}));if(v.id!==t.id||v.revision!==t.revision||v.kind!==t.kind||v.hash!==t.voorwaarden.hash)throw Error('Onjuiste bevestiging');return v;}
 };
}
