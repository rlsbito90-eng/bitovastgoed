import {createServer} from 'node:http';
const path='/api/portal/aanbod/brochure';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
function reject(res,status){res.writeHead(status,headers);res.end();}
export function createBrochureHttpServer({handler,origin}){
 if(typeof handler!=='function'||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw new Error('Invalid HTTP configuration');
 const server=createServer({maxHeaderSize:16384,requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
  try{
   if(!req.url||req.url.length>2048||req.url.split('?')[0]!==path){req.resume();return reject(res,404);}
   if(req.headers['transfer-encoding']||(req.headers['content-length']!==undefined&&req.headers['content-length']!=='0')){req.resume();return reject(res,400);}
   const h=new Headers();
   for(const key of ['origin','authorization']){
    const values=req.headersDistinct[key]??[];
    if(values.length>1){req.resume();return reject(res,400);}
    if(values[0])h.set(key,values[0]);
   }
   req.resume();
   const r=await handler(new Request(origin+req.url,{method:req.method,headers:h}));
   const body=Buffer.from(await r.arrayBuffer());
   const out={...headers};
   if(r.status===200){
    if(r.headers.get('content-type')!=='application/pdf'||body.length>20*1024*1024)return reject(res,503);
    out['Content-Type']='application/pdf';out['Content-Disposition']='attachment; filename="Bito-Connect-Brochure.pdf"';out['Content-Length']=String(body.length);
   }
   res.writeHead(r.status,out);res.end(r.status===200?body:undefined);
  }catch{if(!res.headersSent)reject(res,503);else res.destroy();}
 });
 server.keepAliveTimeout=5000;
 return server;
}
