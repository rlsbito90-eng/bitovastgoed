// Review-only prebuilt hosting package. Never deploy or change project settings.
// Keep the Vite website and internal Node function in separate output trees.
import {mkdir,rm,cp,readFile,writeFile,symlink,readdir,lstat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createServer,request as httpRequest} from 'node:http';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
const source=resolve(here,'generated/production-review');
const output=resolve(here,'generated/combined-hosting-review/.vercel/output');
const manifest=JSON.parse(await readFile(join(source,'manifest.json'),'utf8'));
assert.equal(manifest.releaseApproved,false);assert.equal(manifest.closedStatus,503);
const paths=['accounts','bedrijfsconcept','bemiddelingsrol','commerciele-afspraken','contacttoegang','document-pdf','documenten','interesse','mandaatlink','objectvoorwaarden','onboarding-review','platform-activering','publicatie','relatieakkoord-pdf','relatieakkoorden','templates','voorwaardenhistorie','verkopers-review'].map(x=>'/api/internal/connect/'+x);
assert.deepEqual(manifest.routes,paths);
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
await cp(resolve(root,'dist'),join(output,'static'),{recursive:true});
assert.ok((await readFile(join(output,'static/index.html'),'utf8')).includes('id="root"'));
const fn=join(output,'functions/api/internal/connect/accounts.func');
await mkdir(fn,{recursive:true});
await cp(join(source,'server.mjs'),join(fn,'server.mjs'));
// Use a Node request/response handler for the Build Output API. The candidate
// remains closed; no production approval or trusted ingress is provided here.
const handler=`import {fetchCrmProduction} from './server.mjs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
const paths=new Set(${JSON.stringify(paths)});
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Type':'application/json; charset=utf-8'};
export default async function handle(req,res){
 try{
  if(req.headers?.host!=='bitovastgoed.vercel.app'){res.writeHead(404,headers);res.end('{"ok":false}');return;}
  const path=typeof req.url==='string'?req.url:'';
  const u=new URL(path,'https://bitovastgoed.vercel.app');
  if(!path.startsWith('/')||path.startsWith('//')||u.origin!=='https://bitovastgoed.vercel.app'||u.search||!paths.has(u.pathname)){res.writeHead(404,headers);res.end('{"ok":false}');return;}
  const incoming=new Headers();
  for(const [name,value] of Object.entries(req.headers??{})){
   if(typeof value==='string')incoming.set(name,value);
   else if(Array.isArray(value))for(const item of value)incoming.append(name,item);
  }
  const method=req.method??'GET';
  const request=new Request(u,{method,headers:incoming,...(!['GET','HEAD'].includes(method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
  const result=await fetchCrmProduction(request);
  res.writeHead(result.status,Object.fromEntries(result.headers));
  if(!result.body||method==='HEAD'){res.end();return;}
  await pipeline(Readable.fromWeb(result.body),res);
 }catch{if(!res.headersSent){res.writeHead(503,headers);res.end('{"ok":false}');}else res.destroy();}
}
`;
await writeFile(join(fn,'index.mjs'),handler);
await writeFile(join(fn,'.vc-config.json'),JSON.stringify({runtime:'nodejs24.x',handler:'index.mjs',launcherType:'Nodejs',shouldAddHelpers:false},null,2)+'\n');
for(const path of paths.slice(1))await symlink('accounts.func',join(output,'functions'+path+'.func'),'dir');
// Exact filesystem resources take priority. Unknown internal endpoints must
// never fall through to the SPA HTML response.
const routes=[{handle:'filesystem'},{src:'^/api/internal/connect(?:/.*)?$',status:404},{src:'^/(.*)$',dest:'/index.html'}];
await writeFile(join(output,'config.json'),JSON.stringify({version:3,routes},null,2)+'\n');
const sha=x=>createHash('sha256').update(x).digest('hex');
assert.equal(sha(await readFile(join(source,'server.mjs'))),sha(await readFile(join(fn,'server.mjs'))));
const serverHandler=(await import(pathToFileURL(join(fn,'index.mjs')).href)).default;
const server=createServer(serverHandler);
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const local='http://127.0.0.1:'+server.address().port;
 // Fetch normalizes Host to the socket address. Use the actual HTTP test
 // client so the intended Host header reaches the candidate unchanged.
 const probe=(url,options)=>new Promise((resolve,reject)=>{
  const req=httpRequest(url,{method:options.method,headers:options.headers},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,headers:new Headers(res.headers),json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });
  req.on('error',reject);req.setTimeout(5000,()=>req.destroy(Error('Local HTTP probe timed out')));req.end(options.body);
 });
 for(const path of paths){
  const res=await probe(local+path,{method:'POST',headers:{Host:'bitovastgoed.vercel.app',Origin:'https://bitovastgoed.vercel.app',Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:'{}'});
  assert.equal(res.status,503,path);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.deepEqual(await res.json(),{ok:false});
  assert.ok((await lstat(join(output,'functions'+path+'.func'))).isDirectory()||(await lstat(join(output,'functions'+path+'.func'))).isSymbolicLink());
 }
 for(const path of ['/api/internal/connect/unknown','/api/portal/aanbod','/api/internal/connect/accounts?x=1'])assert.equal((await probe(local+path,{method:'POST',headers:{Host:'bitovastgoed.vercel.app'}})).status,404);
 assert.equal((await probe(local+paths[0],{method:'POST',headers:{Host:'bitovastgoed.nl',Origin:'https://bitovastgoed.vercel.app'}})).status,404);
 assert.equal((await probe(local+paths[0],{method:'POST',headers:{Host:'bitovastgoed.vercel.app.evil.invalid','X-Forwarded-Host':'bitovastgoed.vercel.app'}})).status,404);
}finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
async function scan(dir){
 for(const e of await readdir(dir,{withFileTypes:true})){
  const file=join(dir,e.name);if(e.isDirectory())await scan(file);else if(e.isFile()){
   const bytes=await readFile(file);
   for(const canary of ['synthetic-internal-password-canary','synthetic-internal-directory-canary','synthetic-internal-ingress-canary'])assert.ok(!bytes.includes(canary),'Static secret embedded');
   if(e.name.endsWith('.js')||e.name.endsWith('.mjs'))assert.ok(!bytes.includes('bito_portal_private.consume_internal_request_budget'),'Server SQL in browser build');
  }
 }
}
await scan(join(output,'static'));
console.log('PASS: combined static CRM and 18 closed Node routes; unknown routes rejected locally; server bundle isolated from static output');
