import {sellerCommand,sellerResponse,secretPattern,type SellerCommand} from '../../../../portal/mandateLinkContract';
export async function hashMandateToken(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');}
export function newMandateToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
export function maakMandateLinkHttp(deps:{origin:string;allowRequest:(request:Request)=>Promise<boolean>;execute:(hash:string,cmd:SellerCommand)=>Promise<unknown>}){
 if(new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://'))throw Error('Invalid seller origin');
 return async(req:Request)=>{
  try{
   const url=new URL(req.url);if(url.origin!==deps.origin||url.pathname!=='/api/verkoper/mandaat'||url.search)return json(404,{ok:false});
   if(req.method!=='POST')return json(405,{ok:false});if(req.headers.get('Origin')!==deps.origin)return json(403,{ok:false});
   const token=req.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];if(!token||!secretPattern.test(token))return json(401,{ok:false});
   if(!await deps.allowRequest(req))return json(429,{ok:false});
   if(req.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||!req.body)return json(400,{ok:false});
   const reader=req.body.getReader();let size=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return json(413,{ok:false});}text+=decoder.decode(value,{stream:true});}}finally{reader.releaseLock();}
   let cmd:SellerCommand;try{cmd=sellerCommand.parse(JSON.parse(text+decoder.decode()));}catch{return json(400,{ok:false});}
   const result=sellerResponse.parse(await deps.execute(await hashMandateToken(token),cmd));
   if(cmd.actie==='bevestigen'&&result.status!=='ontvangen')return json(503,{ok:false});return json(200,result);
  }catch(e){const code=(e as {code?:string}).code;return json(code==='P0001'||code==='42501'?404:503,{ok:false});}
 };
}
