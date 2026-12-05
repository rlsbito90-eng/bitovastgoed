import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from '@playwright/test';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';

export async function verifyFreshSellerBrowser({admin,byRole,inventory}){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
 const [guard]=await admin`select current_database() as db,to_regnamespace('bito_portal_private') is not null as fixture`;
 assert.deepEqual({...guard},{db:'portal_ci',fixture:true});
 const actor='00000000-0000-4000-8000-000000000001',object='00000000-0000-4000-8000-000000000013',relation='00000000-0000-4000-8000-000000000010';
 const [source]=await admin`select contactpersoon_id as contact from bito_portal_private.accounts where identity_subject='fresh-guard-fixture'`;
 const one=async(kind,name,args)=>{
  const [sql]=inventory[kind].queries.find(([s])=>s.includes('.'+name+'('))??[];
  assert.ok(sql);assertFreshStagingQuery(kind,sql,args);
  const rows=await byRole.get(inventory[kind].role).unsafe(sql,args);assert.equal(rows.length,1);return rows[0].result;
 };
 const workspace=()=>one('publication','runtime_internal_publication',[actor,object,JSON.stringify({actie:'lezen',objectId:object})]);
 const mandate=(cmd,hash=null)=>one('mandate','runtime_mandate_invites',[actor,JSON.stringify({objectId:object,...cmd}),hash]);
 const previous=await workspace();
 assert.equal(previous.concept.status,'concept');assert.equal(previous.mandaat.status,'opgezegd');
 const secret=randomBytes(32).toString('hex'),digest=createHash('sha256').update(secret).digest('hex');
 const created=await mandate({actie:'uitnodigen',partijId:relation,contactId:source.contact,expectedMandate:previous.mandaat.id,gecontroleerd:true,voorwaarden:{object:'Synthetic browser seller',vorm:'publicatie',dagen:45,nawerkingMaanden:12,startwijze:'akkoord',startdatum:null,uiterlijkPubliceren:null,tekst:'Synthetic reviewed seller agreement',uitzonderingen:'Synthetic exception',niveau:'besloten',locatie:'regio',media:{fotos:false,documenten:false}}},digest);
 const invite=created.uitnodigingen.find(i=>i.status==='open');
 assert.ok(invite);
 assert.equal((await workspace()).mandaat.id,previous.mandaat.id);
 const root=fileURLToPath(new URL('../docs/portal/browser-fixture/',import.meta.url));
 const repository=fileURLToPath(new URL('../',import.meta.url));
 const server=await createServer({configFile:false,root,envPrefix:'BITO_CONNECT_BROWSER_TEST_NEVER_EXPOSE_',publicDir:false,plugins:[react()],server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,fs:{allow:[repository]}},logLevel:'error'});
 let browser;
 try{
  await server.listen();
  const address=server.httpServer?.address();assert.ok(address&&typeof address!=='string'&&address.address==='127.0.0.1');
  const origin='http://127.0.0.1:'+address.port,sellerOrigin='https://seller.example.invalid';
  const {maakMandateLinkHttp}=await server.ssrLoadModule('/@fs/'+join(repository,'src/lib/portal/server/mandateLinkHttp.ts'));
  const {maakConnectPublicatieClient}=await server.ssrLoadModule('/@fs/'+join(repository,'src/lib/portal/connectPublicatieClient.ts'));
  const {maakInternalPublicationHttp}=await server.ssrLoadModule('/@fs/'+join(repository,'src/lib/portal/server/internalPublicationHttp.ts'));
  const {maakFreshWorkspacePort}=await server.ssrLoadModule('/@fs/'+join(repository,'src/lib/portal/server/freshAdminPorts.ts'));
  const crmOrigin='https://crm-staging.example.invalid',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
  const workspaceDb={async query(sql,values){assertFreshStagingQuery('publication',sql,values);return {rows:await byRole.get(inventory.publication.role).unsafe(sql,values)};}};
  const internal=maakInternalPublicationHttp({origin:crmOrigin,internalIssuer,externalIssuer,verify:async token=>token==='synthetic-admin'?{issuer:internalIssuer,subject:actor,emailVerified:true}:null,allowRequest:async()=>true,execute:maakFreshWorkspacePort(workspaceDb)});
  const crmClient=maakConnectPublicatieClient(async()=> 'synthetic-admin',(path,init)=>{const headers=new Headers(init.headers);headers.set('Origin',crmOrigin);return internal(new Request(crmOrigin+path,{...init,headers}));});
  assert.equal((await crmClient.lees(object)).concept.id,previous.concept.id);
  const route=maakMandateLinkHttp({origin:sellerOrigin,allowRequest:async()=>true,execute:(hash,cmd)=>one('seller','runtime_seller_mandate_link',[hash,JSON.stringify(cmd)])});
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(10000);
  await page.route('**/*',async intercepted=>{
   const request=intercepted.request(),url=new URL(request.url());
   if(url.origin!==origin){await intercepted.abort();return;}
   if(!url.pathname.startsWith('/api/')){await intercepted.continue();return;}
   if(url.pathname!=='/api/verkoper/mandaat'){await intercepted.abort();return;}
   const headers=new Headers(request.headers());headers.set('Origin',sellerOrigin);
   const body=request.postDataBuffer();
   const response=await route(new Request(sellerOrigin+url.pathname+url.search,{method:request.method(),headers,...(body?{body}:{})}));
   assert.equal(response.headers.get('Cache-Control'),'private, no-store');
   await intercepted.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const dir=join(repository,'portal-ci-artifacts','v1-visual');await mkdir(dir,{recursive:true});
  const shot=async name=>{await page.evaluate(()=>document.fonts.ready);const size=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1,name+' horizontal overflow '+size.scroll+'/'+size.width);await page.screenshot({path:join(dir,name+'.png'),fullPage:true,animations:'disabled'});};
  await page.goto(origin+'/seller.html#'+secret);
  await page.getByRole('heading',{name:'Synthetic browser seller',exact:true}).waitFor();
  await page.getByText(/45 dagen vanaf digitaal akkoord · 12 maanden nawerking/).waitFor();
  const button=page.getByRole('button',{name:'Akkoord bevestigen',exact:true});
  assert.equal(await button.isDisabled(),true);
  await page.getByLabel('Volledige naam').fill('Synthetic seller');
  await page.getByRole('checkbox',{name:/Ik ben bevoegd/}).check();
  assert.equal(await button.isDisabled(),true);
  await page.getByRole('checkbox',{name:/Ik ga akkoord/}).check();
  await shot('11-verkopersakkoord-mobiel');
  await button.click();
  await page.getByRole('heading',{name:'Akkoord ontvangen',exact:true}).waitFor();
  await page.getByText(/Wij controleren de bevoegdheid/).waitFor();
  await shot('12-verkopersakkoord-ontvangen');
  const received=(await mandate({actie:'lezen'})).uitnodigingen.find(i=>i.id===invite.id);
  assert.equal(received.status,'ontvangen');assert.equal(received.mandaatId,null);
  assert.equal((await workspace()).mandaat.id,previous.mandaat.id);
  // Refresh must show the same receipt, not a second signature or a publication.
  await page.reload();await page.getByRole('heading',{name:'Akkoord ontvangen',exact:true}).waitFor();
  await assert.rejects(mandate({actie:'beoordelen',inviteId:invite.id,hash:invite.hash,bevoegdheidGecontroleerd:false}),/written_mandate_required/);
  const approved=(await mandate({actie:'beoordelen',inviteId:invite.id,hash:invite.hash,bevoegdheidGecontroleerd:true})).uitnodigingen.find(i=>i.id===invite.id);
  assert.equal(approved.status,'goedgekeurd');assert.ok(approved.mandaatId);
  const after=await crmClient.lees(object);assert.equal(after.mandaat.id,approved.mandaatId);assert.equal(after.mandaat.status,'actief');assert.equal(after.concept.status,'concept');
  const [audit]=await admin`select i.accepted_at=m.contract_start_at as exact,m.first_release_at is null as unpublished from bito_portal_private.mandate_invites i join bito_portal_private.exclusive_mandates m on m.id=i.mandate_id where i.id=${invite.id}`;
  assert.deepEqual({...audit},{exact:true,unpublished:true});
  console.log('PASS: fresh seller Chromium agreement, receipt reload, separate CRM authority review, no implicit publication');
 }finally{try{await browser?.close();}finally{await server.close();}}
}
