import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {build} from 'vite';
import {makeFullCrmConfig} from './full-crm-config.mjs';
import {makeFullCrmFetch,isolatedAuthOrigin} from './full-crm-transport.mjs';
import {closedCrmFixture} from '../portal-server/closed-crm-read-acceptance.mjs';
import {fixtureChain} from '../portal-server/synthetic-chain-acceptance.mjs';

const origin='https://bito-connect-crm-preview-fixture-bitovastgoed.vercel.app';
const config={origin,url:isolatedAuthOrigin,subject:closedCrmFixture.subject,publishableKey:'sb_publishable_synthetic_browser_fixture_only'};
const calls=[];
const send=makeFullCrmFetch(origin,async r=>{calls.push(r);return new Response('{}');});
const read={method:'POST',headers:{Authorization:'Bearer a.b.c','Content-Type':'application/json'},body:JSON.stringify({actie:'lezen',cursor:null}),credentials:'omit'};
await send('/api/internal/connect/accounts',read);
assert.equal(calls[0].credentials,'same-origin');assert.equal(calls[0].mode,'same-origin');assert.equal(calls[0].referrerPolicy,'strict-origin');assert.equal(calls[0].cache,'no-store');
await send(isolatedAuthOrigin+'/auth/v1/token?grant_type=password',{method:'POST',body:'{}'});
assert.equal(calls[1].credentials,'omit');assert.equal(calls[1].referrerPolicy,'no-referrer');
await send(isolatedAuthOrigin+'/auth/v1/user',{method:'GET'});
await send(isolatedAuthOrigin+'/auth/v1/logout?scope=local',{method:'POST'});
for(const [path,init] of [
 ['/api/internal/connect/accounts',{...read,body:JSON.stringify({actie:'status'})}],
 ['/api/internal/connect/publicatie',{...read,body:JSON.stringify({actie:'publiceren'})}],
 ['/api/internal/connect/mandaatlink',{...read,body:JSON.stringify({actie:'uitnodigen'})}],
 ['/api/internal/connect/accounts',{...read,headers:{'Content-Type':'application/json'}}],
 ['/api/internal/connect/accounts?other=true',read],
 ['/api/internal/connect/onboarding-review',read],
 ['/api/internal/connect/contacttoegang',read],
 ['/api/portal/aanbod',read],
 ['/rest/v1/objecten',{method:'GET'}],
 [isolatedAuthOrigin+'/rest/v1/objecten',{method:'GET'}],
 [isolatedAuthOrigin+'/auth/v1/signup',{method:'POST'}],
 [isolatedAuthOrigin+'/auth/v1/token?grant_type=refresh_token',{method:'POST'}],
 [isolatedAuthOrigin+'/auth/v1/logout?scope=global',{method:'POST'}],
 ['https://bitovastgoed.vercel.app/api/internal/connect/accounts',read],
 ['https://example.invalid/',read]
])await assert.rejects(send(path,init));
assert.equal(calls.length,4,'Disallowed request reached network');
assert.throws(()=>makeFullCrmFetch('https://bitovastgoed.vercel.app',fetch));
for(const patch of [{origin:'https://bitovastgoed.vercel.app'},{url:'https://example.invalid'},{subject:'other'},{publishableKey:'sb_secret_not_allowed'}])assert.throws(()=>makeFullCrmConfig({...config,...patch}));
console.log('PASS: full CRM browser transport permits only read commands, isolated auth and same-origin hosting cookie');

 // Exercise overlapping component requests and aborted queued requests.
 // A response stream must finish before the next request can use the slot.
 const stages=[];
 let firstStarted,finishFirst;
 const started=new Promise(resolve=>{firstStarted=resolve;});
 const queueFetch=makeFullCrmFetch(origin,async r=>{
  const name=new URL(r.url).pathname.split('/').at(-1);
  stages.push(name);
  if(name==='accounts')return new Response(new ReadableStream({start(controller){
   firstStarted();
   finishFirst=()=>{controller.enqueue(new TextEncoder().encode('{}'));controller.close();};
  }}),{headers:{'Content-Type':'application/json'}});
  if(name==='publicatie')return new Response('%PDF-test',{headers:{'Content-Type':'application/pdf'}});
  throw Error('Cancelled or unexpected request reached network');
 });
 const first=queueFetch('/api/internal/connect/accounts',read);
 await started;
 const cancelled=new AbortController();
 const second=queueFetch('/api/internal/connect/accounts',{...read,signal:cancelled.signal});
 const rejected=assert.rejects(second,e=>e?.name==='AbortError');
 cancelled.abort();
 const third=queueFetch('/api/internal/connect/publicatie',read);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(stages,['accounts'],'Second request started before first response finished');
 finishFirst();
 assert.deepEqual(await (await first).json(),{});
 await rejected;
 const binary=await third;
 assert.equal(binary.headers.get('Content-Type'),'application/pdf');
 assert.equal(await binary.text(),'%PDF-test');
 assert.deepEqual(stages,['accounts','publicatie'],'Aborted request must never reach network');
 // A failure cannot permanently poison the queue, and is never replayed.
 let attempts=0;
 const failing=makeFullCrmFetch(origin,async()=>{if(++attempts===1)throw Error('offline');return new Response('{}');});
 await assert.rejects(failing('/api/internal/connect/accounts',read),/offline/);
 await failing('/api/internal/connect/accounts',read);
 assert.equal(attempts,2);
 console.log('PASS: bounded serial CRM reads, response completion, binary body, aborted queue entry and no replay');

 let releaseOld,oldStarted;
 const entered=new Promise(resolve=>{oldStarted=resolve;});
 const callsAfterLogout=[];
 const generationFetch=makeFullCrmFetch(origin,async r=>{
  const u=new URL(r.url);callsAfterLogout.push(u.pathname);
  if(u.origin===isolatedAuthOrigin)return new Response(null,{status:204});
  // No prefetch: resolve entered only when the transport is actually
  // consuming the old response, not while send() is still settling.
  return new Response(new ReadableStream({pull(controller){
   releaseOld=()=>{controller.enqueue(new TextEncoder().encode('{}'));controller.close();};
   oldStarted();
  }},{highWaterMark:0}));
 });
 const oldRead=generationFetch('/api/internal/connect/accounts',read);
 const oldRejected=assert.rejects(oldRead,e=>e?.name==='AbortError');
 await entered;
 const queuedRead=generationFetch('/api/internal/connect/accounts',read);
 const queuedRejected=assert.rejects(queuedRead,e=>e?.name==='AbortError');
 await new Promise(resolve=>setImmediate(resolve));
 await generationFetch(isolatedAuthOrigin+'/auth/v1/logout?scope=local',{method:'POST'});
 releaseOld();
 await Promise.all([oldRejected,queuedRejected]);
 assert.deepEqual(callsAfterLogout,['/api/internal/connect/accounts','/auth/v1/logout']);
 console.log('PASS: logout invalidates unfinished and queued prior-generation reads');


// Use the checked-in hosted rewrite rules, not a separate list that could
// pass local browser tests while the actual preview returns 404 on reload.
const hosting=JSON.parse(await readFile(new URL('./vercel.json',import.meta.url),'utf8'));
const exactPageRewrites=new Set(hosting.rewrites.filter(r=>r.destination==='/index.html'&&/^\/[a-z0-9/-]+$/.test(r.source)).map(r=>r.source));
for(const path of ['/auth','/admin','/admin/gebruikersbeheer','/objecten','/relaties','/taken'])assert.ok(exactPageRewrites.has(path),'Missing hosted page rewrite: '+path);
console.log('PASS: dedicated user-management path included in exact hosted rewrites');
const outDir=await mkdtemp(join(tmpdir(),'bito-full-crm-build-'));
try{
 await build({configFile:false,...makeFullCrmConfig(config,{outDir}),logLevel:'error'});
 const html=await readFile(join(outDir,'index.html'),'utf8');
 assert.match(html,/Content-Security-Policy/);
 assert.match(html,/uitsluitend raadplegen/);
 assert.match(html,/CRM-basisgegevens en biedingen: lokale fictieve momentopname/);
 assert.match(html,/Connect-reacties en akkoordbewijzen: testdatabase/);
 assert.ok(html.includes(isolatedAuthOrigin));
 assert.ok(!html.includes('main.js'),'Old test console used');
 const assets=await readdir(join(outDir,'assets'));
 assert.ok(assets.some(x=>x.endsWith('.js')));
 assert.ok(!assets.some(x=>x.endsWith('.map')));
 for(const asset of ['logo-bito-vastgoed.png','apple-touch-icon-v3.png'])assert.ok((await readdir(outDir)).includes(asset),'Missing CRM brand asset '+asset);
 const js=(await Promise.all(assets.filter(x=>x.endsWith('.js')).map(x=>readFile(join(outDir,'assets',x),'utf8')))).join('\n');
 assert.ok(js.includes(config.publishableKey)&&js.includes(closedCrmFixture.subject));
 assert.ok(!js.includes('BITO_CONNECT_PORT_PASSWORDS')&&!js.includes('BITO_CONNECT_EXTERNAL_SECRET'));
 console.log('PASS: isolated full CRM production-mode browser build, synthetic provider and no server module/credential bundle');
 // Exercise the compiled application, not the Vite development route
 // harness. The real locked Supabase JS client creates the requests.
 // Every network request is intercepted; no hosted identity is contacted.
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.ok(process.env.GITHUB_HEAD_REF==='feat/investeerdersportal-fundering'||(process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF_NAME==='feat/investeerdersportal-fundering'),'Isolated CI branch only');
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[],authRequests=[],crmRequests=[];
  const email='connect-crm-test@example.invalid',password='synthetic-ci-not-a-hosted-password';
  const user={id:closedCrmFixture.subject,aud:'authenticated',role:'authenticated',email,email_confirmed_at:'2026-01-01T00:00:00Z',confirmed_at:'2026-01-01T00:00:00Z',created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:'Fictieve CRM-gebruiker'},is_anonymous:false,identities:[]};
  const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const expires=Math.floor(Date.now()/1000)+3600;
  const token=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,iss:isolatedAuthOrigin+'/auth/v1',aud:'authenticated',role:'authenticated',exp:expires,session_id:'00000000-0000-4000-8000-000000000001'})+'.'+Buffer.from('synthetic-not-a-valid-signature').toString('base64url');
  page.on('pageerror',e=>errors.push(String(e.message).slice(0,200)));
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml'};
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===isolatedAuthOrigin){
    const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
    if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    authRequests.push(req.method()+' '+u.pathname+u.search);
    if(u.pathname==='/auth/v1/token'&&u.search==='?grant_type=password'&&req.method()==='POST'){
     const b=req.postDataJSON();
     assert.equal(b.email,email);
     if(b.password!==password){await route.fulfill({status:400,headers,body:JSON.stringify({code:'invalid_credentials',msg:'Invalid login credentials'})});return;}
     await route.fulfill({status:200,headers,body:JSON.stringify({access_token:token,token_type:'bearer',expires_in:3600,expires_at:expires,refresh_token:'synthetic-refresh-only',user})});return;
    }
    if(u.pathname==='/auth/v1/user'&&req.method()==='GET'){await route.fulfill({status:200,headers,body:JSON.stringify(user)});return;}
    if(u.pathname==='/auth/v1/logout'&&u.search==='?scope=local'&&req.method()==='POST'){await route.fulfill({status:204,headers});return;}
    errors.push('Unexpected provider request '+req.method()+' '+u.pathname+u.search);await route.abort();return;
   }
   if(u.origin!==origin){await route.abort();return;}
   if(u.pathname.startsWith('/api/')){
    const body=req.postDataJSON();
    crmRequests.push({path:u.pathname,method:req.method(),body});
    const scope={objectId:closedCrmFixture.objectId,relatieId:null};
    const base={eventId:'b1700000-0000-4000-8000-000000000091',relatieId:fixtureChain.investorId,candidateId:'b1700000-0000-4000-8000-000000000092',relatie:'SYNTHETISCH - testinvesteerder',contact:'Fictieve contactpersoon',revision:3,datum:'2026-12-03T22:57:40Z',uitkomst:'bestaand',type:'bod',voorkeur:null,momenten:[],taakId:'b1700000-0000-4000-8000-000000000093',taakStatus:'open'};
    let response=null;
    if(u.pathname==='/api/internal/connect/interesse'&&body?.actie==='interesse_historie'&&body.objectId===scope.objectId&&body.relatieId===null){
     response={ok:true,...scope,items:[base,{...base,eventId:'b1700000-0000-4000-8000-000000000094',type:'interesse'},{...base,eventId:'b1700000-0000-4000-8000-000000000095',type:'bezichtiging'}],nextCursor:null};
    }
    if(u.pathname==='/api/internal/connect/publicatie'&&body?.actie==='lezen'&&body.objectId===scope.objectId){
     response={ok:true,objectId:scope.objectId,concept:{id:fixtureChain.publicationId,objectId:scope.objectId,revision:4,status:'gepauzeerd',niveau:'geselecteerd',inhoud:fixtureChain.content,teaser:null,relatieMachtigingen:[fixtureChain.investorId],accountMachtigingen:[],verkoperToestemmingVersie:null},relatieOpties:[{id:fixtureChain.investorId,label:'Fictieve investeerder'}],accountOpties:[],mandaat:{status:'ontbreekt'}};
    }
    if(u.pathname==='/api/internal/connect/voorwaardenhistorie'&&body?.actie==='historie'&&body.objectId===scope.objectId&&body.relatieId===null)response={ok:true,...scope,items:[],nextCursor:null};
    await route.fulfill({status:response?200:503,contentType:'application/json',headers:{'Cache-Control':'private, no-store'},body:JSON.stringify(response??{ok:false})});return;
   }
   const name=u.pathname==='/'||exactPageRewrites.has(u.pathname)?'index.html':u.pathname.slice(1);
   const full=resolve(outDir,name);
   if(!full.startsWith(resolve(outDir)+sep)){await route.abort();return;}
   try{await route.fulfill({status:200,contentType:mime[extname(full)]??'application/octet-stream',body:await readFile(full),headers:{'Referrer-Policy':'no-referrer','Cache-Control':'private, no-store'}});}
   catch{await route.fulfill({status:404,body:''});}
  });
  await page.goto(origin+'/admin');
  await page.getByLabel('E-mailadres',{exact:true}).fill(email);
  await page.getByLabel('Wachtwoord',{exact:true}).fill('deliberately-wrong-fixture');
  await page.getByRole('button',{name:'Inloggen',exact:true}).click();
  await page.getByText('Ongeldige inloggegevens',{exact:true}).waitFor();
  await page.getByLabel('Wachtwoord',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Inloggen',exact:true}).click();
  await page.getByTestId('admin-section-connect-accounts').waitFor();
  assert.equal(new URL(page.url()).pathname,'/admin');
  assert.equal(authRequests.filter(x=>x==='POST /auth/v1/token?grant_type=password').length,2);
  // Exercise an unavailable real endpoint in the compiled application.
  // Never confuse a closed or failed backend with an empty account inbox.
  const accountCard=page.getByTestId('admin-section-connect-accounts');
  const accountHeader=accountCard.getByRole('button',{name:/Bito Connect – investeerdersaccounts/});
  if(await accountHeader.getAttribute('aria-expanded')==='false')await accountHeader.click();
  const accounts=accountCard.getByRole('region',{name:'Bito Connect accountbeheer',exact:true});
  await accounts.getByRole('button',{name:'Portalaccounts laden',exact:true}).click();
  const alert=accounts.getByRole('alert');
  await alert.waitFor();
  assert.equal(await alert.textContent(),'Accountbeheer is niet beschikbaar. Er zijn geen gegevens geladen.');
  assert.equal(crmRequests.filter(x=>x.path==='/api/internal/connect/accounts').length,1);
  assert.deepEqual(crmRequests.find(x=>x.path==='/api/internal/connect/accounts'),{path:'/api/internal/connect/accounts',method:'POST',body:{actie:'lezen',cursor:null}});
  // Navigate without reloading the isolated in-memory provider session.
  // Native CRM data here is a labelled synthetic snapshot, not an API read.
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(id=>{window.history.pushState(null,'','/objecten/'+id+'?tab=dealflow#biedingen');window.dispatchEvent(new PopStateEvent('popstate'));},closedCrmFixture.objectId);
  await page.getByText(/€\s*475\.000/).filter({visible:true}).first().waitFor();
  assert.ok(await page.getByText(/CRM-basisgegevens en biedingen: lokale fictieve momentopname/).isVisible());
  console.log('PASS: compiled CRM displays labelled synthetic EUR 475000 native bid snapshot');
  // Move between Connect reactions and native bids without leaving Dealflow.
  // The actual hosted routes are intercepted with synthetic, read-only DTOs.
  const reactionSection=page.locator('#connect-reacties');
  const filterBids=reactionSection.getByRole('button',{name:'Biedingen (1)',exact:true});
  await filterBids.waitFor();
  await filterBids.click();
  const reactionReads=()=>crmRequests.filter(x=>x.path==='/api/internal/connect/interesse').length;
  const beforeBid=reactionReads();
  assert.equal(beforeBid,1);
  await reactionSection.getByRole('link',{name:'Open biedingen',exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get('tab')==='dealflow'&&u.hash==='#biedingen');
  await page.getByText(/€\s*475\.000/).filter({visible:true}).first().waitFor();
  await page.getByRole('button',{name:'Terug naar commerciële reacties',exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get('tab')==='dealflow'&&u.hash==='#connect-reacties');
  assert.equal(await filterBids.getAttribute('aria-pressed'),'true');
  assert.equal(reactionReads(),beforeBid,'Bid roundtrip remounted or reloaded commercial reactions');
  console.log('PASS: Dealflow reaction-to-bid roundtrip preserves selected filter with zero repeat Connect reads');

  const nav=page.locator('[data-object-section-nav="true"]');
  const newPaths=from=>crmRequests.slice(from).map(x=>x.path.split('/').at(-1)).sort();
  let before=crmRequests.length;
  const publicationStarted=performance.now();
  await nav.getByRole('button',{name:'Publicatie',exact:true}).click();
  const publication=page.getByRole('region',{name:'Publicatiebeheer',exact:true});
  await publication.waitFor();
  console.log('METRIC: synthetic publication editor visible after '+Math.round(performance.now()-publicationStarted)+' ms');
  assert.deepEqual(newPaths(before),['publicatie'],'Opening publication should load only the publication workspace');
  const contentPanel=publication.getByRole('button',{name:/^Objectpresentatie/});
  const termsPanel=publication.getByRole('button',{name:/^Commerciële voorwaarden/});
  const audiencePanel=publication.getByRole('button',{name:/^Zichtbaarheid en doelgroep/});
  assert.equal(await contentPanel.getAttribute('aria-expanded'),'false');
  assert.equal(await termsPanel.getAttribute('aria-expanded'),'false');
  const termsStarted=performance.now();
  await termsPanel.click();
  await page.getByText('Objectvoorwaarden niet beschikbaar.',{exact:true}).waitFor();
  console.log('METRIC: synthetic terms request settled after '+Math.round(performance.now()-termsStarted)+' ms (fixture deliberately unavailable)');
  assert.deepEqual(newPaths(before),['objectvoorwaarden','publicatie']);
  const beforePanels=crmRequests.length;
  await contentPanel.click();
  assert.equal(await termsPanel.getAttribute('aria-expanded'),'false');
  assert.equal(await contentPanel.getAttribute('aria-expanded'),'true');
  await audiencePanel.click();
  assert.equal(await contentPanel.getAttribute('aria-expanded'),'false');
  await termsPanel.click();
  await page.getByText('Objectvoorwaarden niet beschikbaar.',{exact:true}).waitFor();
  assert.deepEqual(newPaths(beforePanels),[],'Switching publication panels issued unnecessary server reads');
  console.log('PASS: collapsed publication panels reopen without repeat Connect reads');
  assert.equal(await reactionSection.count(),0);
  assert.equal(await page.getByRole('region',{name:'Digitale bevestigingen',exact:true}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'Digitaal verkopersakkoord',exact:true}).count(),0);
  console.log('PASS: publication view does not load reactions, mandate links or agreement history');
  // Return from publication using its direct link, preserving the object-specific filter.
  before=crmRequests.length;
  await page.getByRole('link',{name:'Commerciële reacties',exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get('tab')==='dealflow'&&u.hash==='#connect-reacties'&&u.searchParams.get('connectReactie')==='bod');
  await filterBids.waitFor();
  assert.equal(await filterBids.getAttribute('aria-pressed'),'true');
  assert.deepEqual(newPaths(before),['interesse']);
  console.log('PASS: publication-to-reactions link restores selected filter with one fresh authorized read');
  before=crmRequests.length;
  await nav.getByRole('button',{name:'Publicatie',exact:true}).click();
  await publication.waitFor();
  assert.deepEqual(newPaths(before),['publicatie']);
  console.log('PASS: reopening publication uses one fresh authorized read and defers terms');

  before=crmRequests.length;
  await nav.getByRole('button',{name:'Dossier',exact:true}).click();
  const legalSection=page.locator('#connect-juridisch');
  await legalSection.waitFor();
  assert.deepEqual(newPaths(before),[]);
  await legalSection.getByRole('button',{name:'Akkoordhistorie',exact:true}).click();
  await legalSection.getByText('Geen digitale bevestigingen geregistreerd.',{exact:true}).waitFor();
  assert.deepEqual(newPaths(before),['voorwaardenhistorie']);
  before=crmRequests.length;
  await legalSection.getByRole('button',{name:'Verkopersmandaat',exact:true}).click();
  await legalSection.getByRole('heading',{name:'Digitaal verkopersakkoord',exact:true}).waitFor();
  await legalSection.getByText('Mandaatlink niet beschikbaar of opdracht niet bevestigd.',{exact:true}).waitFor();
  assert.deepEqual(newPaths(before),['mandaatlink','publicatie']);
  assert.equal(await legalSection.getByRole('region',{name:'Digitale bevestigingen',exact:true}).count(),0);
  console.log('PASS: Dossier loads no Connect read until selected agreement panel, only requested legal section');

  await page.evaluate(()=>{window.history.pushState(null,'','/admin');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByTestId('admin-section-connect-accounts').waitFor();
  // User management is its own workspace at the top, rather than a scroll
  // to the last card of the overview. Keep the existing hash deep link.
  const adminNav=page.getByTestId('admin-section-nav');
  await adminNav.getByRole('button',{name:'Gebruikersbeheer',exact:true}).click();
  const usersWorkspace=page.getByTestId('admin-gebruikersbeheer-workspace');
  await usersWorkspace.getByRole('heading',{name:'Gebruikersbeheer',exact:true}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/admin/gebruikersbeheer');
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.getByTestId('admin-section-agenda-feed').count(),0);
  assert.equal(await page.getByTestId('admin-section-connect-accounts').count(),0);
  assert.equal(await usersWorkspace.getByRole('button',{name:/Gebruikers en rollen/}).getAttribute('aria-expanded'),'true');
  try{await page.waitForFunction(()=>window.scrollY<=2&&(document.querySelector('main')?.scrollTop??0)<=2);}catch(e){
   const scroll=await page.evaluate(()=>({windowY:window.scrollY,mainY:document.querySelector('main')?.scrollTop,headingTop:document.querySelector('[data-testid="admin-gebruikersbeheer-workspace"] h1')?.getBoundingClientRect().top,mainTop:document.querySelector('main')?.getBoundingClientRect().top,active:document.activeElement?.tagName}));
   throw Error('User management scroll position: '+JSON.stringify(scroll),{cause:e});
  }
  await usersWorkspace.getByRole('button',{name:/Terug naar beheer/}).click();
  await page.getByTestId('admin-section-connect-accounts').waitFor();
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(await usersWorkspace.count(),0);
  // Exercise the real user menu from the ordinary CRM, not a simulated click.
  const userMenu=page.getByRole('button',{name:new RegExp(email.replaceAll('.','[.]'))}).filter({visible:true}).first();
  await userMenu.click();
  const managementLink=page.getByTestId('menu-gebruikersbeheer');
  assert.equal(await managementLink.getAttribute('href'),'/admin/gebruikersbeheer');
  await managementLink.click();
  await usersWorkspace.getByRole('heading',{name:'Gebruikersbeheer',exact:true}).waitFor();
  assert.equal(await usersWorkspace.getByRole('button',{name:/Gebruikers en rollen/}).getAttribute('aria-expanded'),'true');
  await usersWorkspace.getByRole('heading',{name:/Alle gebruikers/}).waitFor();
  try{await page.waitForFunction(()=>window.scrollY<=2&&(document.querySelector('main')?.scrollTop??0)<=2);}catch(e){
   const scroll=await page.evaluate(()=>({windowY:window.scrollY,mainY:document.querySelector('main')?.scrollTop,headingTop:document.querySelector('[data-testid="admin-gebruikersbeheer-workspace"] h1')?.getBoundingClientRect().top,mainTop:document.querySelector('main')?.getBoundingClientRect().top,active:document.activeElement?.tagName}));
   throw Error('User management scroll position: '+JSON.stringify(scroll),{cause:e});
  }
  await usersWorkspace.getByRole('button',{name:/Terug naar beheer/}).click();
  await page.getByTestId('admin-section-connect-accounts').waitFor();
  await page.evaluate(()=>{window.history.pushState(null,'','/admin#gebruikersbeheer');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.waitForURL(u=>u.pathname==='/admin/gebruikersbeheer'&&!u.hash);
  await usersWorkspace.getByRole('heading',{name:'Gebruikersbeheer',exact:true}).waitFor();
  await usersWorkspace.getByRole('heading',{name:/Alle gebruikers/}).waitFor();
  await usersWorkspace.getByRole('button',{name:/Terug naar beheer/}).click();
  await page.getByTestId('admin-section-connect-accounts').waitFor();
  console.log('PASS: focused user management workspace, profile menu, legacy redirect, scroll reset and return to admin overview');
  // Switch viewport to the ordinary desktop user menu without reloading.
  await page.setViewportSize({width:1280,height:900});
  const profile=page.getByRole('button',{name:new RegExp(email.replaceAll('.','[.]'))}).filter({visible:true}).first();
  await profile.click();
  await page.getByRole('menuitem',{name:'Uitloggen',exact:true}).click();
  await page.waitForURL(u=>u.pathname==='/auth');
  assert.equal(await page.getByTestId('admin-section-connect-accounts').count(),0);
  assert.equal(authRequests.filter(x=>x==='POST /auth/v1/logout?scope=local').length,1);
  const priorReads=crmRequests.length;
  await page.goto(origin+'/admin#connect-accounts');
  await page.waitForURL(u=>u.pathname==='/auth');
  assert.equal(await page.getByTestId('admin-section-connect-accounts').count(),0);
  assert.equal(crmRequests.length,priorReads,'Signed-out deep link issued an internal request');
  await page.goto(origin+'/admin/gebruikersbeheer');
  await page.waitForURL(u=>u.pathname==='/auth');
  assert.equal(await usersWorkspace.count(),0);
  assert.equal(crmRequests.length,priorReads,'Signed-out user management route issued an internal request');
  console.log('PASS: compiled CRM account backend failure, ordinary user-menu logout, no stale admin UI or protected request after logout');
  assert.deepEqual(errors,[]);
  console.log('PASS: built mobile CRM login form, real SDK password request, rejected bad password and exact test identity reaches normal admin route');
  await context.close();
 }finally{await browser.close();}

}finally{await rm(outDir,{recursive:true,force:true});}
