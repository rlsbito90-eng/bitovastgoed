import type {maakAanbodWorkflow} from './aanbodWorkflow';

type Workflow=ReturnType<typeof maakAanbodWorkflow>;
interface Deps{
 workflow:Workflow;
 portalOrigin:string;
 allowRequest:(request:Request,operation:'aanbod_lijst'|'aanbod_detail')=>Promise<boolean>;
}
const json=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const failure=(status:number,reden:string)=>json(status,{ok:false,reden});
/** HTTP handlers for a dedicated portal deployment only. The adapter must
 * enforce authorization before pagination and bind opaque cursors to account
 * and query. No route is exposed until deployment is explicitly configured. */
export function maakAanbodHttpHandlers(deps:Deps){
 async function preflight(request:Request,operation:'aanbod_lijst'|'aanbod_detail'){
  if(request.method!=='POST')return {failure:failure(405,'methode_niet_toegestaan')} as const;
  let origin:URL;try{origin=new URL(deps.portalOrigin);}catch{return {failure:failure(503,'niet_beschikbaar')} as const;}
  if(origin.protocol!=='https:'||origin.origin!==deps.portalOrigin||request.headers.get('Origin')!==deps.portalOrigin)return {failure:failure(403,'geen_toegang')} as const;
  const token=(request.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
  if(!token)return {failure:failure(401,'geen_toegang')} as const;
  if(!await deps.allowRequest(request,operation))return {failure:failure(429,'te_veel_verzoeken')} as const;
  return {token} as const;
 }
 return {
  async lijst(request:Request){
   try{
    const check=await preflight(request,'aanbod_lijst');if('failure'in check)return check.failure;
    const params=new URL(request.url).searchParams;
    if([...params.keys()].some(k=>k!=='cursor')||params.getAll('cursor').length>1)return failure(400,'ongeldige_aanvraag');
    const cursor=params.get('cursor');
    const result=await deps.workflow.lijst(check.token,{cursor,limit:24});
    if(result.ok===false)return failure(result.reden==='geen_toegang'?403:400,result.reden);
    return json(200,{ok:true,items:result.items,nextCursor:result.nextCursor});
   }catch{return failure(503,'niet_beschikbaar');}
  },
  async detail(request:Request){
   try{
    const check=await preflight(request,'aanbod_detail');if('failure'in check)return check.failure;
    const params=new URL(request.url).searchParams;
    const id=params.get('id');
    if(!id||params.getAll('id').length!==1||[...params.keys()].some(k=>k!=='id'))return failure(404,'niet_gevonden');
    const result=await deps.workflow.detail(check.token,id);
    if(result.ok===false)return failure(result.reden==='geen_toegang'?403:404,result.reden);
    return json(200,{ok:true,item:result.item});
   }catch{return failure(503,'niet_beschikbaar');}
  },
 };
}
