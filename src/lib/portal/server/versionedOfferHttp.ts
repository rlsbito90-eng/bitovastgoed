import type {VerifiedPortalIdentity} from '../accountToegang';
import {projectAanbodItem} from '../../../../portal/aanbodClient';
import {MAX_MEDIA_BYTES} from '../../../../portal/presentatie';
import {normalizedEmail} from './crmPartyMatch';
import type {InboxIdentity} from './accountInboxService';

export interface VersionedOfferDb {
 query(sql:string,values:readonly (string|number|null)[]):Promise<{rows:readonly unknown[]}>;
}
export const V1_PAGE_SQL='select item from bito_portal_private.runtime_v1_offer_page($1::text,$2::text,$3::text,$4::uuid,$5::integer)';
export const V1_DETAIL_SQL='select bito_portal_private.runtime_v1_offer_detail($1::text,$2::text,$3::text,$4::uuid) as item';
export const V1_MEDIA_SQL='select mime,data from bito_portal_private.runtime_v1_media($1::text,$2::text,$3::text,$4::uuid,$5::integer,$6::uuid)';
export const V1_BROCHURE_SQL='select data from bito_portal_private.runtime_v1_brochure($1::text,$2::text,$3::text,$4::uuid,$5::integer)';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
const deny=(status:number)=>json(status,{ok:false});
const allowedMime=(mime:unknown):mime is string=>typeof mime==='string'&&['image/jpeg','image/png','image/webp','application/pdf'].includes(mime);
type Deps={origin:string;externalIssuer:string;verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>;allowRequest:(r:Request)=>Promise<boolean>;db:VersionedOfferDb};
function project(row:unknown,detail=false){
 if(!record(row)||!record(row.item)||typeof row.item.id!=='string'||!uuid.test(row.item.id)||typeof row.item.revision!=='number'||!Number.isInteger(row.item.revision)||row.item.revision<1||row.item.revision>2147483647)throw Error('Invalid V1 offer row');
 return projectAanbodItem(row.item,detail);
}
/** Fixed SQL, independent current authorization inside the query, no legacy
 * fallback. Keyset cursor is a pagination marker, never an authorization grant. */
export function maakVersionedOfferHttp(deps:Deps){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://')||typeof deps.db?.query!=='function')throw Error('Invalid V1 offer configuration');
 async function execute(r:Request,kind:'page'|'detail'|'media'|'brochure'){
  try{
   const url=new URL(r.url),path=kind==='page'?'/api/portal/aanbod':kind==='detail'?'/api/portal/aanbod/detail':kind==='brochure'?'/api/portal/aanbod/brochure':'/api/portal/aanbod/media';
   if(url.origin!==deps.origin||url.pathname!==path)return deny(404);
   if(r.method!=='POST')return deny(405);
   if(r.headers.get('Origin')!==deps.origin)return deny(403);
   if(r.body!==null)return deny(400);
   const p=url.searchParams;
   const keys=kind==='page'?['cursor']:kind==='detail'?['id']:kind==='brochure'?['id','revision']:['id','revision','mediaId'];
   if([...p.keys()].some(k=>!keys.includes(k)||p.getAll(k).length!==1))return deny(400);
   const cursor=p.get('cursor'),id=p.get('id'),rev=p.get('revision'),mediaId=p.get('mediaId');
   if(kind==='page'&&cursor!==null&&!uuid.test(cursor))return deny(400);
   if(kind!=='page'&&(!id||!uuid.test(id)))return deny(404);
   if((kind==='media'||kind==='brochure')&&(!rev||!/^\d{1,10}$/.test(rev)||Number(rev)<1||Number(rev)>2147483647))return deny(404);
   if(kind==='media'&&(!mediaId||!uuid.test(mediaId)))return deny(404);
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return deny(401);
   if(await deps.allowRequest(r)!==true)return deny(429);
   const identity=await deps.verify(token);
   if(!identity||identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject||identity.subject.length>255)return deny(401);
   const current=await deps.lookup(identity.issuer,identity.subject);
   const email=current?.issuer===identity.issuer&&current.subject===identity.subject&&current.emailVerified===true?normalizedEmail(current.email):null;
   if(!email)return deny(403);
   const scope=[identity.issuer,identity.subject,email];
   if(kind==='page'){
    const {rows}=await deps.db.query(V1_PAGE_SQL,[...scope,cursor,25]);
    if(rows.length>25)throw Error('Invalid page size');
    const items=rows.map(row=>project(row));
    if(items.some((item,i)=>(i>0&&items[i-1].id>=item.id)||(cursor!==null&&item.id<=cursor)))throw Error('Invalid page ordering');
    return json(200,{ok:true,items:items.slice(0,24),nextCursor:items.length===25?items[23].id:null});
   }
   if(kind==='detail'){
    const {rows}=await deps.db.query(V1_DETAIL_SQL,[...scope,id]);
    if(rows.length===0||(rows.length===1&&record(rows[0])&&rows[0].item===null))return deny(404);
    if(rows.length!==1)throw Error('Invalid detail result');
    const item=project(rows[0],true);
    if(item.id!==id)throw Error('Mismatching detail');
    return json(200,{ok:true,item});
   }
   if(kind==='brochure'){
    const {rows}=await deps.db.query(V1_BROCHURE_SQL,[...scope,id,Number(rev)]);
    if(!rows.length)return deny(404);
    if(rows.length!==1||!record(rows[0])||!(rows[0].data instanceof Uint8Array)||rows[0].data.byteLength>MAX_MEDIA_BYTES||new TextDecoder().decode(rows[0].data.subarray(0,5))!=='%PDF-')throw Error('Invalid brochure result');
    const data=rows[0].data;
    return new Response(Uint8Array.from(data),{status:200,headers:{...headers,'Content-Type':'application/pdf','Content-Length':String(data.byteLength),'Content-Disposition':'attachment; filename="Bito-Connect-Brochure.pdf"'}});
   }
   const {rows}=await deps.db.query(V1_MEDIA_SQL,[...scope,id,Number(rev),mediaId]);
   if(!rows.length)return deny(404);
   if(rows.length!==1||!record(rows[0])||!allowedMime(rows[0].mime)||!(rows[0].data instanceof Uint8Array)||rows[0].data.byteLength<1||rows[0].data.byteLength>MAX_MEDIA_BYTES)throw Error('Invalid media result');
   const {mime,data}=rows[0];
   return new Response(Uint8Array.from(data),{status:200,headers:{...headers,'Content-Type':mime,'Content-Length':String(data.byteLength),'Content-Disposition':mime==='application/pdf'?'attachment; filename="document.pdf"':'inline'}});
  }catch{return deny(503);}
 }
 return {offerList:(r:Request)=>execute(r,'page'),offerDetail:(r:Request)=>execute(r,'detail'),media:(r:Request)=>execute(r,'media'),brochure:(r:Request)=>execute(r,'brochure')};
}
