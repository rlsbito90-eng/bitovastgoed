import {createServer} from 'node:http';

const path='/api/portal/account/status';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
function reject(res,code,reden){res.writeHead(code,headers);res.end(JSON.stringify({ok:false,reden}));}
/** Loopback test/runtime adapter; no public listener created here. The caller
 * supplies the production status service, or a CI fixture exclusively in tests. */
export function createStatusHttpServer({handler,origin}){
 if(typeof handler!=='function'||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw new Error('Invalid HTTP configuration');
 const server=createServer({maxHeaderSize:16384,requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  try{
   if(req.url!==path){req.resume();return reject(res,404,'niet_gevonden');}
   if(req.headers['transfer-encoding']||(req.headers['content-length']!==undefined&&req.headers['content-length']!=='0')){
    req.resume();return reject(res,400,'ongeldige_aanvraag');
   }
   const h=new Headers();
   for(const key of ['origin','authorization']){
    const values=req.headersDistinct[key]??[];
    if(values.length>1)return reject(res,400,'ongeldige_aanvraag');
    if(values[0])h.set(key,values[0]);
   }
   req.resume();
   const r=await handler(new Request(origin+path,{method:req.method,headers:h}));
   res.writeHead(r.status,headers);res.end(await r.text());
  }catch{if(!res.headersSent)reject(res,503,'niet_beschikbaar');else res.destroy();}
 });
 server.keepAliveTimeout=5000;
 return server;
}
