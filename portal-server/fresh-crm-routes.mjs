import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

// Actual App, routes, AuthProvider, DataStore and page components, with only
// the provider client replaced by the existing local demo implementation.
// The Connect HTTP adapter and restricted SQL ports are those already
// proven by the component rehearsal. No live CRM/provider is contacted.
export async function verifyFreshCrmRoutes({browser,handler,actor,object,relation,publication,crmOrigin,token,targetReceipt,receiptOccurrence}){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
 assert.equal(actor,'00000000-0000-4000-8000-000000000001');
 const repository=fileURLToPath(new URL('../',import.meta.url));
 const artifacts=join(repository,'portal-ci-artifacts','v1-visual');
 await mkdir(artifacts,{recursive:true});
 const root=await mkdtemp(join(repository,'portal-ci-artifacts','crm-routes-'));
 let server;
 const contexts=[];
 const seen=new Set(),errors=[];
 const allowed={accounts:['lezen'],publicatie:['lezen'],mandaatlink:['lezen'],objectvoorwaarden:['lezen'],interesse:['interesse_historie'],voorwaardenhistorie:['historie','bewijs'],templates:['lezen'],documenten:['historie'],'platform-activering':['lezen'],relatieakkoorden:[null],'relatieakkoord-pdf':[null]};
 try{
  await writeFile(join(root,'index.html'),'<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Isolated CRM route rehearsal</title><div id="root"></div><script type="module" src="/entry.tsx"></script></html>');
  await writeFile(join(root,'client.ts'),`import {offlineDemoClient} from '@/lib/demo/offlineSupabase';
const mode=sessionStorage.getItem('connect-route-fixture-role');
if(location.hostname!=='127.0.0.1'||!['admin','medewerker','none','anonymous'].includes(mode??''))throw Error('Local route fixture only');
const actor=${JSON.stringify(actor)},user={id:actor,email:'crm-test@example.invalid',user_metadata:{full_name:'Fictieve CRM-gebruiker'},app_metadata:{},aud:'authenticated',role:'authenticated'};
let session:any=mode==='anonymous'?null:{user,access_token:mode==='admin'?${JSON.stringify(token)}:'local-denied-fixture',refresh_token:'local-fixture',expires_at:9999999999};
const listeners=new Set<(event:string,s:any)=>void>();
export const supabase={...offlineDemoClient,auth:{...offlineDemoClient.auth,
 onAuthStateChange(cb:(event:string,s:any)=>void){listeners.add(cb);queueMicrotask(()=>cb('INITIAL_SESSION',session));return {data:{subscription:{unsubscribe:()=>listeners.delete(cb)}}};},
 async getSession(){return {data:{session},error:null};},
 async getUser(){return {data:{user:session?.user??null},error:null};},
 async signOut(){session=null;listeners.forEach(fn=>fn('SIGNED_OUT',null));return {error:null};}
}};
`);
  await writeFile(join(root,'entry.tsx'),`import {createRoot} from 'react-dom/client';
import {Buffer} from 'buffer';
import App from '@/App';
import '@/index.css';
import '@/mobile-foundation.css';
import '@/mobile-polish.css';
if(location.hostname!=='127.0.0.1')throw Error('Local route rehearsal only');
globalThis.Buffer=globalThis.Buffer??Buffer;
createRoot(document.getElementById('root')!).render(<App/>);
`);
  server=await createServer({configFile:false,root,cacheDir:join(root,'.vite-cache'),envDir:root,envPrefix:'BITO_CONNECT_BROWSER_TEST_NEVER_EXPOSE_',publicDir:false,plugins:[react()],
   resolve:{alias:[{find:'@/integrations/supabase/client',replacement:join(root,'client.ts')},{find:'@',replacement:join(repository,'src')}]},
   define:Object.fromEntries(['ACCOUNT_ADMIN','VERSIONED_TERMS','TEMPLATES','PUBLICATIE'].map(k=>['import.meta.env.VITE_CONNECT_'+k+'_ENABLED',JSON.stringify('true')])),
   css:{postcss:repository},server:{host:'127.0.0.1',port:5181,strictPort:true,hmr:false,fs:{allow:[repository]}},logLevel:'error'});
  await server.listen();
  const addr=server.httpServer?.address();assert.ok(addr&&typeof addr!=='string'&&addr.address==='127.0.0.1');
  const origin='http://127.0.0.1:'+addr.port;
  async function open(role){
   const context=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true,serviceWorkers:'block'});contexts.push(context);
   await context.addInitScript(({role,actor,object,relation})=>{
    if(location.hostname!=='127.0.0.1')return;
    sessionStorage.setItem('connect-route-fixture-role',role);
    const created_at='2026-01-01T10:00:00Z';
    localStorage.setItem('bito.crm.offline-preview.v1',JSON.stringify({
     user_roles:['admin','medewerker'].includes(role)?[{user_id:actor,role}]:[],
     relaties:[{id:relation,bedrijfsnaam:'Synthetic BV',contactpersoon:'Synthetic contact',email:'fresh@example.invalid',type_partij:'belegger',lead_status:'warm',created_at}],
     objecten:[{id:object,objectnaam:'Fictief CRM routeobject',adres:'Teststraat 1',plaats:'Testplaats',provincie:'Noord-Brabant',type_vastgoed:'wonen',status:'beschikbaar',vraagprijs:500000,huurinkomsten:40000,oppervlakte:250,anoniem:true,is_archived:false,created_at}],
     relatie_contactpersonen:[],taken:[],deals:[],zoekprofielen:[],object_huurders:[],object_documenten:[],object_fotos:[],object_huur_metrics:[],deal_objecten:[],deal_kandidaten:[],jaar_doelen:[],referentie_objecten:[],deal_referenties:[],object_referenties:[],object_pipeline:[],pipelines:[],pipeline_stages:[],contact_moments:[]
    }));
   },{role,actor,object,relation});
   await context.route('**/*',async intercepted=>{
    const request=intercepted.request(),url=new URL(request.url());
    if(url.origin!==origin){await intercepted.abort();return;}
    if(!url.pathname.startsWith('/api/')){await intercepted.continue();return;}
    if(!url.pathname.startsWith('/api/internal/connect/')){await intercepted.fulfill({status:404,body:'Not part of isolated Connect route rehearsal'});return;}
    try{
     const name=url.pathname.split('/').at(-1),cmd=JSON.parse(request.postData()??'null');
     assert.equal(role,'admin','Connect API requested outside admin read route fixture');
     assert.equal(url.pathname,'/api/internal/connect/'+name);assert.equal(request.method(),'POST');
     assert.ok(cmd&&Object.hasOwn(allowed,name)&&allowed[name].includes(cmd.actie??null),'Unexpected non-read command '+name);
     if('objectId' in cmd)assert.equal(cmd.objectId,object);
     if('relatieId' in cmd&&cmd.relatieId!==null)assert.equal(cmd.relatieId,relation);
     if('publicationId' in cmd)assert.equal(cmd.publicationId,publication.id);
     const headers=new Headers(request.headers());assert.equal(headers.get('Authorization'),'Bearer '+token);headers.set('Origin',crmOrigin);
     const response=await handler(new Request(crmOrigin+url.pathname,{method:'POST',headers,body:request.postDataBuffer()}));
     assert.equal(response.headers.get('Cache-Control'),'private, no-store');
     if(!response.ok)errors.push(name+': HTTP '+response.status);
     seen.add(name);
     await intercepted.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    }catch(e){errors.push(String(e.message??e));await intercepted.abort();}
   });
   const page=await context.newPage();page.setDefaultTimeout(45000);
   page.on('pageerror',e=>errors.push('route '+role+': '+e.message));
   return page;
  }
  const page=await open('admin');
  await page.goto(origin+'/admin#connect-accounts');
  await page.getByTestId('admin-section-connect-accounts').getByRole('button',{name:'Portalaccounts laden',exact:true}).click();
  await page.getByRole('region',{name:'Portalaccounts',exact:true}).getByRole('button',{name:/^Goedgekeurd \(/}).click();
  await page.getByRole('region',{name:'Portalaccounts',exact:true}).getByRole('button',{name:/fresh@example.invalid/}).waitFor();
  console.log('PASS: actual /admin account deep link and provider role');
  await page.goto(origin+'/admin#connect-templates');
  await page.getByRole('region',{name:'Overeenkomsten en voorwaarden',exact:true}).getByRole('button',{name:'Activeringsstatus laden'}).click();
  await page.getByRole('region',{name:'Overeenkomsten en voorwaarden',exact:true}).getByText(/Actief: versie|Geen bruikbare actieve versie/).waitFor();
  await page.goto(origin+'/objecten/'+object+'?tab=publicatie');
  await page.getByRole('region',{name:'Publicatiebeheer',exact:true}).getByText('Status: gepubliceerd · Versie '+publication.rev,{exact:true}).waitFor();
  await page.getByRole('navigation',{name:'Connect dossieronderdelen'}).getByRole('button',{name:'Commerciële reacties'}).click();
  await page.getByRole('region',{name:'Bito Connect interesse'}).getByRole('button',{name:/^Biedingen \([1-9]/}).click();
  await page.getByRole('region',{name:'Bito Connect interesse'}).getByRole('link',{name:/Opvolgtaak bekijken/}).first().waitFor();
  await page.screenshot({path:join(artifacts,'15-crm-object-route-desktop.png'),fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:join(artifacts,'16-crm-object-route-mobile.png'),fullPage:true,animations:'disabled'});
  console.log('PASS: actual /objecten/:id publication deep link and CRM follow-up');
  await page.goto(origin+'/relaties/'+relation);
  const receipts=page.getByRole('region',{name:'Bito Connect overeenkomsten',exact:true});
  await receipts.getByRole('button',{name:'Historie laden'}).click();
  const titles={platform_nda:'Algemene geheimhoudingsovereenkomst',object_nda:'Aanvullende geheimhoudingsovereenkomst',buyer_fee:'Koperfee-overeenkomst'};
  assert.ok(targetReceipt?.bewijs&&Object.hasOwn(titles,targetReceipt.soort));
  await receipts.getByRole('button',{name:new RegExp('^'+titles[targetReceipt.soort])}).nth(receiptOccurrence).click();
  await receipts.getByText('Bewijsnummer: '+targetReceipt.bewijs,{exact:true}).waitFor();
  const [pdf]=await Promise.all([page.waitForEvent('download'),receipts.getByRole('button',{name:'Akkoordbewijs downloaden'}).click()]);
  assert.equal((await readFile(await pdf.path())).subarray(0,5).toString(),'%PDF-');
  console.log('PASS: actual /relaties/:id agreement history and PDF');
  for(const name of ['accounts','templates','platform-activering','publicatie','interesse','relatieakkoorden','relatieakkoord-pdf'])assert.ok(seen.has(name),'Missing actual page route '+name);
  const employee=await open('medewerker');
  await employee.goto(origin+'/admin#connect-accounts');
  await employee.getByRole('heading',{name:'Geen beheerrechten'}).waitFor();
  assert.equal(await employee.getByTestId('admin-section-connect-accounts').count(),0);
  await employee.goto(origin+'/relaties/'+relation);
  await employee.getByText('Synthetic BV',{exact:true}).first().waitFor();
  assert.equal(await employee.getByRole('region',{name:'Bito Connect overeenkomsten',exact:true}).count(),0);
  const pending=await open('none');
  await pending.goto(origin+'/objecten/'+object+'?tab=publicatie');
  await pending.getByRole('heading',{name:'Toegang in afwachting'}).waitFor();
  assert.equal(await pending.getByRole('region',{name:'Publicatiebeheer',exact:true}).count(),0);
  const anonymous=await open('anonymous');
  await anonymous.goto(origin+'/admin#connect-templates');
  await anonymous.waitForURL(u=>u.pathname==='/auth');
  assert.equal(await anonymous.getByTestId('admin-section-connect-templates').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: actual CRM role guards, employee admin denial, employee relation-history denial, no-role and unauthenticated deep links');
 }finally{
  await Promise.allSettled(contexts.map(c=>c.close()));
  try{await server?.close();}finally{await rm(root,{recursive:true,force:true});}
 }
}
