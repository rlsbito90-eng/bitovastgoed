// Browser-side extra guard for the isolated full CRM rehearsal.
// The server remains the authorization boundary for every Connect request.
const crmProject='omdxaxicsolspjzbsjfb';
export const isolatedAuthOrigin='https://'+crmProject+'.supabase.co';
const paths=new Set(['accounts','publicatie','mandaatlink','objectvoorwaarden','interesse','voorwaardenhistorie','templates','documenten','platform-activering','relatieakkoorden','relatieakkoord-pdf','document-pdf'].map(x=>'/api/internal/connect/'+x));
const readActions={accounts:['lezen'],publicatie:['lezen'],mandaatlink:['lezen'],objectvoorwaarden:['lezen'],interesse:['interesse_historie'],voorwaardenhistorie:['historie','bewijs'],templates:['lezen'],documenten:['historie'],'platform-activering':['lezen'],relatieakkoorden:[null],'relatieakkoord-pdf':[null],'document-pdf':[null]};
export function makeFullCrmFetch(origin,send){
 const base=new URL(origin);
 if(base.protocol!=='https:'||base.origin!==origin||!/^bito-connect-crm-preview-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(base.hostname)||typeof send!=='function')throw Error('Invalid full CRM rehearsal origin');
 // This scoped rehearsal runs several independent components on mount.
 // Serialize only its read-only Connect fetches, including body consumption.
 // Auth calls stay outside this queue. Never replay a command.
 let pending=Promise.resolve(),generation=0;
 return async(input,init)=>{
  const req=input instanceof Request?new Request(input,init):new Request(new URL(String(input),origin),init);
  const u=new URL(req.url);
  if(u.origin===isolatedAuthOrigin){
   const auth=(u.pathname==='/auth/v1/token'&&req.method==='POST'&&u.search==='?grant_type=password')||
    (u.pathname==='/auth/v1/user'&&req.method==='GET'&&!u.search)||
    (u.pathname==='/auth/v1/logout'&&req.method==='POST'&&u.search==='?scope=local');
   if(!auth)throw Error('Only isolated test authentication is available');
   // Invalidate queued reads from the preceding browser authentication.
   if(u.pathname==='/auth/v1/logout'||u.pathname==='/auth/v1/token')generation++;
   return send(new Request(req,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'}));
  }
  if(u.origin!==origin||u.search||u.hash||!paths.has(u.pathname)||req.method!=='POST'||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(req.headers.get('Authorization')??'')||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error('Only isolated Connect reads are available');
  const requestGeneration=generation;
  const body=await req.clone().text();
  if(new TextEncoder().encode(body).length>1024)throw Error('Oversized rehearsal request');
  const cmd=JSON.parse(body),name=u.pathname.split('/').at(-1);
  if(!cmd||typeof cmd!=='object'||Array.isArray(cmd)||!readActions[name].includes(cmd.actie??null))throw Error('Read-only CRM rehearsal');
  const next=pending.then(async()=>{
   if(req.signal.aborted||requestGeneration!==generation)throw new DOMException('Aborted','AbortError');
   const r=await send(new Request(req,{credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'}));
   if(req.signal.aborted||requestGeneration!==generation){await r.body?.cancel();throw new DOMException('Aborted','AbortError');}
   // Consume before releasing the slot: server receipt generation can still
   // be running after headers arrive. Bounded by the server's response cap.
   const bytes=await r.arrayBuffer();
   if(req.signal.aborted||requestGeneration!==generation)throw new DOMException('Aborted','AbortError');
   return new Response([204,205,304].includes(r.status)?null:bytes,{status:r.status,statusText:r.statusText,headers:r.headers});
  });
  pending=next.then(()=>undefined,()=>undefined);
  return next;
 };
}
