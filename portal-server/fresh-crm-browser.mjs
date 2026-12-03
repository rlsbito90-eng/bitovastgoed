import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from '@playwright/test';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
import {verifyFreshCrmRoutes} from './fresh-crm-routes.mjs';

// Render the actual CRM Connect components against the actual restricted
// internal HTTP adapters and physical CI roles. The CRM shell, Auth and
// dossier store are deliberately synthetic; no production provider is used.
export async function verifyFreshCrmBrowser({admin,byRole,inventory,actor,object,relation,accountId,publication}){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
 const [guard]=await admin`select current_database() as db,exists(select 1 from bito_portal_private.accounts where id=${accountId} and identity_subject='fresh-security-regression-fixture' and status='goedgekeurd') as fixture`;
 assert.deepEqual({...guard},{db:'portal_ci',fixture:true});
 const repository=fileURLToPath(new URL('../',import.meta.url));
 const artifacts=join(repository,'portal-ci-artifacts','v1-visual');
 await mkdir(artifacts,{recursive:true});
 const root=await mkdtemp(join(repository,'portal-ci-artifacts','crm-browser-'));
 let browser,server;
 const crmOrigin='https://crm-staging.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
 const token='synthetic-admin';
 const snapshot=async()=>{const [r]=await admin`select
  (select count(*)::int from bito_portal_private.access_events) as access,
  (select count(*)::int from bito_portal_private.publication_events) as publications,
  (select count(*)::int from bito_portal_private.terms_evidence) as proofs,
  (select count(*)::int from bito_portal_private.interest_events) as activities,
  (select count(*)::int from public.biedingen) as bids,
  (select count(*)::int from public.taken) as tasks,
  (select count(*)::int from bito_portal_private.mandate_invites) as invites`;return {...r};};
 const before=await snapshot();
 try{
  await writeFile(join(root,'index.html'),'<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CRM Connect component acceptance</title><div id="root"></div><script type="module" src="/entry.tsx"></script></html>');
  await writeFile(join(root,'auth.ts'),`import {useSyncExternalStore} from 'react';
const listeners=new Set<()=>void>();const actor=${JSON.stringify(actor)};
let current={user:{id:actor} as {id:string}|null,loading:false,isAdmin:true,heeftToegang:true};
export function useAuth(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn)}},()=>current);}
export function signOutFixture(){current={user:null,loading:false,isAdmin:false,heeftToegang:false};listeners.forEach(fn=>fn());}
export const supabase={auth:{async getSession(){return {data:{session:current.user?{user:current.user,access_token:${JSON.stringify(token)}}:null},error:null};}}};
`);
  await writeFile(join(root,'store.ts'),`// Workspace source reads are server-backed; this shell intentionally supplies no local dossier enrichment.
export function useDataStore(){return {getObjectById:()=>null,getFotosVoorObject:()=>[],getDocumentenVoorObject:()=>[]};}`);
  await writeFile(join(root,'entry.tsx'),`import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {useAuth,signOutFixture} from './auth';
import ConnectAccountAdmin from '@/components/portal/ConnectAccountAdmin';
import ConnectPublicatieTab from '@/components/portal/ConnectPublicatieTab';
import ConnectTemplateAdmin from '@/components/portal/ConnectTemplateAdmin';
import ConnectRelationAgreements from '@/components/portal/ConnectRelationAgreements';
import '@/index.css';
if(location.hostname!=='127.0.0.1')throw Error('Local CRM component acceptance only');
function Fixture(){const auth=useAuth();return <MemoryRouter><main className="mx-auto max-w-5xl min-w-0 p-4 space-y-6"><h1>CRM Connect component acceptance</h1><button onClick={signOutFixture}>Test afmelden</button>{auth.user&&<><ConnectAccountAdmin/><ConnectPublicatieTab objectId=${JSON.stringify(object)}/><ConnectTemplateAdmin/><ConnectRelationAgreements relationId=${JSON.stringify(relation)}/></>}</main></MemoryRouter>}
createRoot(document.getElementById('root')!).render(<Fixture/>);`);
  server=await createServer({configFile:false,root,envDir:root,envPrefix:'BITO_CONNECT_BROWSER_TEST_NEVER_EXPOSE_',publicDir:false,plugins:[react()],
   resolve:{alias:[{find:'@/hooks/useAuth',replacement:join(root,'auth.ts')},{find:'@/integrations/supabase/client',replacement:join(root,'auth.ts')},{find:'@/hooks/useDataStore',replacement:join(root,'store.ts')},{find:'@',replacement:join(repository,'src')}]},
   define:{'import.meta.env.VITE_CONNECT_ACCOUNT_ADMIN_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_CONNECT_VERSIONED_TERMS_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_CONNECT_TEMPLATES_ENABLED':JSON.stringify('true'),'import.meta.env.VITE_CONNECT_PUBLICATIE_ENABLED':JSON.stringify('true')},
   css:{postcss:repository},server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,fs:{allow:[repository]}},logLevel:'error'});
  await server.listen();
  const addr=server.httpServer?.address();assert.ok(addr&&typeof addr!=='string'&&addr.address==='127.0.0.1');
  const origin='http://127.0.0.1:'+addr.port;
  const load=path=>server.ssrLoadModule('/@fs/'+join(repository,path));
  const {maakInternalPublicationHttp}=await load('src/lib/portal/server/internalPublicationHttp.ts');
  const {maakFreshAdminPorts,maakFreshWorkspacePort,maakFreshFollowupPort}=await load('src/lib/portal/server/freshAdminPorts.ts');
  const {maakFreshHistoryPorts}=await load('src/lib/portal/server/freshHistoryPorts.ts');
  const {maakAccountInboxService}=await load('src/lib/portal/server/accountInboxService.ts');
  const db=kind=>({async query(sql,values){assertFreshStagingQuery(kind,sql,values);return {rows:await byRole.get(inventory[kind].role).unsafe(sql,values)};}});
  const lookup=async(issuer,subject)=>issuer===externalIssuer&&subject==='fresh-security-regression-fixture'?{issuer,subject,email:'fresh@example.invalid',emailVerified:true}:null;
  const ports=maakFreshAdminPorts({externalIssuer,accountDb:db('account'),legalDb:db('legal'),mandateDb:db('mandate'),sellerDb:db('seller'),lookup});
  const history=maakFreshHistoryPorts({externalIssuer,receiptDb:db('receipt'),historyDb:db('history'),lookup});
  const handler=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,sellerOrigin:'https://seller.example.invalid',
   verify:async t=>t===token?{issuer:internalIssuer,subject:actor,emailVerified:true}:null,allowRequest:async()=>true,
   execute:maakFreshWorkspacePort(db('publication')),followup:maakFreshFollowupPort(db('followup')),history:history.object,receipts:history.relation,
   accountInbox:maakAccountInboxService({...ports.inbox,externalIssuer,verifyApplicant:lookup}),onboardingReview:ports.review,invite:ports.invite,...ports.legal});
  // Real adapter negative checks, independent of the UI.
  const path='/api/internal/connect/publicatie',body=JSON.stringify({actie:'lezen',objectId:object});
  const req=(auth,source)=>new Request(crmOrigin+path,{method:'POST',headers:{Authorization:'Bearer '+auth,Origin:source,'Content-Type':'application/json'},body});
  assert.equal((await handler(req('wrong-token',crmOrigin))).status,401);
  assert.equal((await handler(req(token,'https://other.example.invalid'))).status,403);
  // Validate the actual SQL projection and HTTP contract separately. Report
  // schema paths only; never dump proof text, identifiers or party details.
  const {receiptRows,relationReceiptPage,receiptTitles}=await load('portal/receiptContract.ts');
  const rawHistory=await history.relation(actor,relation,null);
  const validation=receiptRows.safeParse(rawHistory);
  if(!validation.success)throw Error('CRM relation projection contract: '+JSON.stringify(validation.error.issues.map(i=>({path:i.path,code:i.code}))));
  assert.ok(validation.data.length>0,'Expected relation receipts');
  const historyRequest=()=>new Request(crmOrigin+'/api/internal/connect/relatieakkoorden',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:crmOrigin,'Content-Type':'application/json'},body:JSON.stringify({relatieId:relation,cursor:null})});
  const directHistory=await handler(historyRequest());
  assert.equal(directHistory.status,200,'CRM relation history HTTP');
  const historyPage=relationReceiptPage.parse(await directHistory.json());
  const receiptIndex=historyPage.items.findIndex(x=>x.partij&&x.contact);
  assert.ok(receiptIndex>=0,'Expected a downloadable proof on first relation page');
  const targetReceipt=historyPage.items[receiptIndex];
  console.log('PASS: restricted CRM relation history SQL and HTTP, '+historyPage.items.length+' receipt rows');
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true,serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(15000);
  const errors=[],seen=new Set();
  page.on('pageerror',e=>errors.push('browser: '+e.message));
  const allowed={accounts:['lezen'],publicatie:['lezen'],mandaatlink:['lezen'],objectvoorwaarden:['lezen'],interesse:['interesse_historie'],voorwaardenhistorie:['historie','bewijs'],templates:['lezen'],documenten:['historie'],'platform-activering':['lezen'],relatieakkoorden:[null],'relatieakkoord-pdf':[null]};
  await page.route('**/*',async intercepted=>{
   const request=intercepted.request(),url=new URL(request.url());
   if(url.origin!==origin){await intercepted.abort();return;}
   if(!url.pathname.startsWith('/api/')){await intercepted.continue();return;}
   try{
    const name=url.pathname.split('/').at(-1),cmd=JSON.parse(request.postData()??'null');
    assert.equal(url.pathname,'/api/internal/connect/'+name);assert.equal(request.method(),'POST');
    assert.ok(cmd&&Object.hasOwn(allowed,name)&&allowed[name].includes(cmd.actie??null),'Non-read request '+name);
    if('objectId' in cmd)assert.equal(cmd.objectId,object);
    if('relatieId' in cmd&&cmd.relatieId!==null)assert.equal(cmd.relatieId,relation);
    if('publicationId' in cmd)assert.equal(cmd.publicationId,publication.id);
    const headers=new Headers(request.headers());headers.set('Origin',crmOrigin);
    const response=await handler(new Request(crmOrigin+url.pathname,{method:'POST',headers,body:request.postDataBuffer()}));
    assert.equal(response.headers.get('Cache-Control'),'private, no-store');
    if(!response.ok){errors.push(name+': HTTP '+response.status);console.error('CRM browser route: '+name+' HTTP '+response.status);}
    seen.add(name);
    await intercepted.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
   }catch(e){errors.push(String(e.message??e));await intercepted.abort();}
  });
  await page.goto(origin+'/');
  await page.getByRole('button',{name:'Portalaccounts laden',exact:true}).click();
  const accounts=page.getByRole('region',{name:'Portalaccounts',exact:true});
  await accounts.getByRole('button',{name:/^Goedgekeurd \(/}).click();
  await accounts.getByRole('searchbox',{name:'Zoeken op deze pagina'}).fill('fresh@example.invalid');
  await accounts.getByRole('button',{name:/fresh@example.invalid/}).waitFor();
  const workspace=page.getByRole('region',{name:'Publicatiebeheer',exact:true});
  await workspace.getByText('Status: gepubliceerd · Versie '+publication.rev,{exact:true}).waitFor();
  await page.getByRole('navigation',{name:'Connect dossieronderdelen'}).getByRole('button',{name:'Verkopersmandaat'}).click();
  await page.getByText('Digitaal verkopersakkoord',{exact:true}).waitFor();
  const activities=page.getByRole('region',{name:'Bito Connect interesse'});
  await activities.getByRole('button',{name:/^Biedingen \([1-9]/}).click();
  await activities.getByText(/Bod ontvangen ·/).first().waitFor();
  await activities.getByRole('link',{name:/Opvolgtaak bekijken/}).first().waitFor();
  const proofs=page.getByRole('region',{name:'Digitale bevestigingen',exact:true});
  await proofs.getByRole('button',{name:'Bekijk bewijs'}).first().click();
  await proofs.getByText(/Bewijsreferentie:/).waitFor();
  const legal=page.getByRole('region',{name:'Overeenkomsten en voorwaarden',exact:true});
  await legal.getByRole('button',{name:'Activeringsstatus laden'}).click();
  await legal.getByText(/Actief: versie|Geen bruikbare actieve versie/).waitFor();
  const relationPanel=page.getByRole('region',{name:'Bito Connect overeenkomsten',exact:true});
  const [historyResponse]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/internal/connect/relatieakkoorden'),relationPanel.getByRole('button',{name:'Historie laden'}).click()]);
  assert.equal(historyResponse.status(),200,'Browser relation history HTTP');
  const receiptButtons=relationPanel.getByRole('button',{name:new RegExp('^'+receiptTitles[targetReceipt.soort])});
  const occurrence=historyPage.items.slice(0,receiptIndex).filter(x=>x.soort===targetReceipt.soort).length;
  await receiptButtons.nth(occurrence).click();
  await relationPanel.getByText('Bewijsnummer: '+targetReceipt.bewijs,{exact:true}).waitFor();
  const download=relationPanel.getByRole('button',{name:'Akkoordbewijs downloaden'});
  const [pdf]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.match(pdf.suggestedFilename(),/^akkoordbewijs-.*\.pdf$/);
  const pdfPath=await pdf.path();assert.ok(pdfPath);assert.equal((await readFile(pdfPath)).subarray(0,5).toString(),'%PDF-');
  for(const name of ['accounts','publicatie','mandaatlink','objectvoorwaarden','interesse','voorwaardenhistorie','templates','platform-activering','relatieakkoorden','relatieakkoord-pdf'])assert.ok(seen.has(name),'Missing CRM component route '+name);
  assert.deepEqual(errors,[]);
  assert.equal(await page.getByRole('alert').count(),0);
  await page.screenshot({path:join(artifacts,'13-crm-connect-components-desktop.png'),fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:join(artifacts,'14-crm-connect-components-mobile.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Test afmelden'}).click();
  assert.equal(await page.getByRole('region',{name:'Portalaccounts',exact:true}).count(),0);
  assert.equal(await page.getByRole('region',{name:'Publicatiebeheer',exact:true}).count(),0);
  assert.deepEqual(await snapshot(),before,'Read-only CRM component acceptance changed business records');
  await verifyFreshCrmRoutes({browser,handler,actor,object,relation,publication,crmOrigin,token,targetReceipt,receiptOccurrence:occurrence});
  assert.deepEqual(await snapshot(),before,'Read-only full CRM route acceptance changed business records');
  console.log('PASS: actual CRM Connect components, read-only restricted HTTP and physical roles, account/filter, publication, seller link, follow-up, proof history, legal status, PDF and local logout');
 }finally{
  try{await browser?.close();}finally{try{await server?.close();}finally{await rm(root,{recursive:true,force:true});}}
 }
}
