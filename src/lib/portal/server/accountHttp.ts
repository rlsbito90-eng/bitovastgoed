import type { maakAccountWorkflow } from './accountWorkflow';
import type { BeoordelingsActie } from '../accountBeoordeling';

type Workflow = ReturnType<typeof maakAccountWorkflow>;
type RateLimit = (request: Request, operation: 'account_status'|'account_review') => Promise<boolean>;
interface Dependencies {
  workflow: Workflow;
  /** Distributed, trusted-proxy-aware limiter. No process-local production fallback. */
  allowRequest: RateLimit;
  portalOrigin: string;
  crmOrigin: string;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response=(status:number,body:object)=>new Response(JSON.stringify(body),{
  status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'},
});
const error=(status:number,reden:string)=>response(status,{ok:false,reden});
function tokenOf(request:Request):string|null{
  const value=request.headers.get('Authorization')??'';
  const match=value.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i);
  return match?.[1]??null;
}
function originAllowed(request:Request,expected:string):boolean{
  if(!expected)return false;
  try{const url=new URL(expected);if(url.protocol!=='https:'||url.origin!==expected)return false;}catch{return false;}
  // Same-origin browser calls send Origin on POST. No cross-origin browser access.
  return request.headers.get('Origin')===expected;
}
function object(v:unknown):v is Record<string,unknown>{return Boolean(v)&&typeof v==='object'&&!Array.isArray(v);}
function only(v:Record<string,unknown>,keys:readonly string[]){return Object.keys(v).every(k=>keys.includes(k))&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));}
function validId(v:unknown):v is string{return typeof v==='string'&&uuid.test(v);}
function reviewInput(v:unknown):{accountId:string;expectedRevision:number;actie:BeoordelingsActie}|null{
  if(!object(v)||!only(v,['accountId','expectedRevision','actie'])||!validId(v.accountId)||
    typeof v.expectedRevision!=='number'||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0||!object(v.actie))return null;
  const a=v.actie;
  if(a.type==='goedkeuren'&&only(a,['type','relatieId','contactpersoonId'])&&validId(a.relatieId)&&validId(a.contactpersoonId))
    return {accountId:v.accountId,expectedRevision:v.expectedRevision,actie:{type:'goedkeuren',relatieId:a.relatieId,contactpersoonId:a.contactpersoonId}};
  if(only(a,['type'])&&(a.type==='afwijzen'||a.type==='opschorten'||a.type==='intrekken'||a.type==='herbeoordelen'))
    return {accountId:v.accountId,expectedRevision:v.expectedRevision,actie:{type:a.type}};
  return null;
}
async function readSmallJson(request:Request):Promise<unknown>{
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw new Error('type');
  if(!request.body)throw new Error('body');
  const reader=request.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0;let text='';
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();throw new Error('size');}text+=decoder.decode(value,{stream:true});}
    text+=decoder.decode();return JSON.parse(text);
  }finally{reader.releaseLock();}
}
/** Fetch-compatible handlers; no production route registration or default credentials. */
export function maakAccountHttpHandlers(deps:Dependencies){
  async function preflight(request:Request,operation:'account_status'|'account_review'){
    if(request.method!=='POST')return {failure:error(405,'methode_niet_toegestaan')} as const;
    if(!originAllowed(request,operation==='account_status'?deps.portalOrigin:deps.crmOrigin))return {failure:error(403,'geen_toegang')} as const;
    const token=tokenOf(request);
    if(!token)return {failure:error(401,'geen_toegang')} as const;
    if(!await deps.allowRequest(request,operation))return {failure:error(429,'te_veel_verzoeken')} as const;
    return {token} as const;
  }
  return {
    async status(request:Request):Promise<Response>{
      try{
        const check=await preflight(request,'account_status');if('failure'in check)return check.failure;
        const result=await deps.workflow.registreerOfLeesStatus(check.token);
        if(result.ok===false)return error(result.reden==='niet_beschikbaar'?503:401,result.reden);
        // Explicit outward projection. Never return identity, CRM IDs or internal fields.
        return response(200,{ok:true,status:result.status,toegang:result.toegang});
      }catch{return error(503,'niet_beschikbaar');}
    },
    async review(request:Request):Promise<Response>{
      try{
        const check=await preflight(request,'account_review');if('failure'in check)return check.failure;
        let input:ReturnType<typeof reviewInput>;
        try{input=reviewInput(await readSmallJson(request));}catch{return error(400,'ongeldige_aanvraag');}
        if(!input)return error(400,'ongeldige_aanvraag');
        const result=await deps.workflow.beoordeel(check.token,input);
        if(result.ok===true)return response(200,{ok:true,account:result.account});
        const code=result.reden==='geen_bevoegdheid'?403:result.reden==='niet_gevonden'?404:result.reden==='versieconflict'?409:422;
        return error(code,result.reden);
      }catch{return error(503,'niet_beschikbaar');}
    },
  };
}
