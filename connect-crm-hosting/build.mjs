import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {assertHostedCrmPreviewIdentity,readHostedCrmEnv,readCrmAcceptanceScope} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshStagingDb,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {syntheticDocuments,syntheticLegalHash} from '../portal-server/synthetic-legal-acceptance.mjs';
import {fixtureChain} from '../portal-server/synthetic-chain-acceptance.mjs';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
assertHostedCrmPreviewIdentity(process.env);
// No credentials or role logins are required for ordinary closed CI builds.
if(process.env.BITO_CONNECT_CRM_BROWSER_ENABLED==='true'){
 const scope=readCrmAcceptanceScope(process.env);
 if(!scope)throw Error('Missing bounded owner acceptance scope');
 const {configs}=readHostedCrmEnv(process.env,freshStagingPortInventory());
 if(scope.readonly===true){
  // The accepted write-enabled deployments may still have an unexpired
  // immutable acceptance scope. Compile the isolated full CRM without
  // opening any database role. Actual hosted reads remain a separate gate.
  if(process.env.BITO_CONNECT_CRM_FULL_APP_ENABLED!=='true'||process.env.BITO_CONNECT_RESUME_PREFLIGHT_ENABLED!=='false'||configs.budget.transport!=='transaction-pooler')throw Error('Closed CRM build requires explicit full-app read-only scope');
  console.log('PASS: closed CRM build policy; transport probes intentionally deferred until old acceptance scopes expire');
 }else{
 // Multiple independently initialized clients simulate sequential requests
 // arriving at different Vercel functions. No business mutations or retries.
 // The rehearsal retains the original two-connection role caps.
 if(configs.budget.transport==='transaction-pooler'){
  for(const kind of ['budget','account']){
   const clients=Array.from({length:8},()=>createFreshStagingDb(kind,configs[kind]));
   try{
    for(const db of clients)await db.probeConnection();
    for(const db of [...clients].reverse())await db.probeConnection();
    console.log('PASS: transaction pooler repeated independent client identity '+kind+' 16/16');
   }catch{throw Error('Owner acceptance multi-client transaction proof failed: '+kind);}
   finally{await Promise.allSettled(clients.map(db=>db.close()));}
  }
 }
 // Explicit one-time gate for resuming the pending fictional registration.
 // This is a build-only check: no login creation, legal consent, approval,
 // mandate, publication, action, or notification is dispatched.
 if(process.env.BITO_CONNECT_RESUME_PREFLIGHT_ENABLED==='true'){
  if(process.env.VERCEL_PROJECT_ID!=='prj_yqF0AaRVQoEIFSI5ggpds58pEkyM'||!scope.chain||!scope.legal||scope.subject!=='c59ae12b-6864-480d-8933-08d4a7ee9c7d'||scope.externalSubject!=='a0a67662-aee6-4ad8-a94a-a94762a09ad4'||scope.objectId!==fixtureChain.objectId||scope.review?.hash!==syntheticLegalHash||configs.budget.transport!=='transaction-pooler')throw Error('Invalid bounded resume proof configuration');
  const required=['status','live','session','budget','offer','action','terms','onboarding','receipt','account','legal','mandate','seller','publication','followup'];
  for(const kind of required){
   const db=createFreshStagingDb(kind,configs[kind]);
   try{await db.probeConnection();console.log('PASS: resume transport '+kind);}
   catch{throw Error('Resume transport proof failed: '+kind);}
   finally{await db.close();}
  }
  const {dbs,close}=createFreshHttpDbs(configs);
  const one=async(kind,statement,values)=>{
   const q=await dbs[kind].query(statement,values);
   if(q.rows?.length!==1||q.rows[0]?.result==null)throw Error('Missing fixture readback');
   return q.rows[0].result;
  };
  const requireState=(ok,stage)=>{if(!ok)throw Error('Resume fixture proof failed: '+stage);};
  const actor=scope.subject,f=fixtureChain,issuer='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1';
  try{
   const accounts=await one('account','select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result',[actor,null]);
   const a=accounts?.[0];
   requireState(Array.isArray(accounts)&&accounts.length===1&&a.issuer===issuer&&a.subject===scope.externalSubject&&a.status==='in_beoordeling'&&a.revision===0&&a.relatieId===null&&a.contactpersoonId===null,'pending account');
   const proof=await one('account','select bito_portal_private.runtime_onboarding_review_read($1::uuid,$2::uuid) as result',[actor,a.id]);
   const party=proof.bewijs?.partij;
   requireState(proof.accountId===a.id&&proof.revision===0&&proof.bewijs?.id==='c3e83833-b5fa-47af-bb08-bdb13e348a60'&&proof.bewijs.actueel===true&&proof.bewijs.hash===syntheticLegalHash&&party?.naam==='SYNTHETISCH - Connect testinvesteerder'&&party.registratienummer==='TEST-INV-001'&&party.vertegenwoordiger==='Fictieve Investeerder'&&party.adres==='Teststraat 1 0000 XX Testplaats'&&party.land==='NL','current registration proof');
   const contacts=await one('account','select bito_portal_private.runtime_inbox_contacts($1::uuid,$2::uuid,$3::integer,$4::text) as result',[actor,a.id,0,'connect-investor-test@example.invalid']);
   requireState(Array.isArray(contacts)&&contacts.length===1&&contacts[0].relatieId===f.investorId&&contacts[0].contactpersoonId===f.investorContact,'unique contact');
   const activation=await one('legal','select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',[actor]);
   requireState(activation.latest?.hash===syntheticLegalHash&&activation.latest.versie===1&&activation.current?.voorwaardenId===proof.bewijs.versie&&activation.current.versie===1&&activation.current.releaseId===activation.latest.releaseId&&activation.current.usable===true,'active synthetic NDA');
   for(const doc of syntheticDocuments){
    const h=await one('legal','select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',[actor,doc.key]);
    const v=h.items?.[0];
    requireState(h.key===doc.key&&h.items?.length===1&&v.versie===1&&v.conceptRevisie===1&&v.hash===doc.hash&&v.tekst===doc.text&&v.titel===doc.title&&v.reviewer===doc.reviewer&&v.reviewReference===doc.reviewReference&&typeof v.releaseId==='string','synthetic document history');
   }
   const w=await one('publication','select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result',[actor,f.objectId,JSON.stringify({actie:'lezen',objectId:f.objectId})]);
   requireState(w.objectId===f.objectId&&w.concept?.id===f.publicationId&&w.concept.status==='concept'&&w.concept.revision===1&&w.concept.niveau==='besloten'&&Object.entries(f.content).every(([k,v])=>w.concept.inhoud?.[k]===v)&&w.concept.relatieMachtigingen?.length===0&&w.concept.accountMachtigingen?.length===0&&w.mandaat?.status==='ontbreekt','unreleased concept');
   const inv=await one('mandate','select bito_portal_private.runtime_mandate_invites($1::uuid,$2::text::jsonb,$3::text) as result',[actor,JSON.stringify({actie:'lezen',objectId:f.objectId}),null]);
   requireState(inv.objectId===f.objectId&&inv.contacten?.length===1&&inv.contacten[0].id===f.sellerContact&&inv.contacten[0].partijId===f.sellerId&&inv.contacten[0].email==='connect-seller-test@example.invalid'&&inv.uitnodigingen?.length===0,'seller contact and no invitations');
   console.log('PASS: resume fixture readback (account, proof, contact, active NDA, 3 releases, concept, seller)');
  }catch{throw Error('Hosted synthetic resume readback failed');}
  finally{await close();}
 }
 for(const kind of ['account','budget','publication']){
  const db=createFreshStagingDb(kind,configs[kind]);
  try{await db.probeConnection();console.log('PASS: owner acceptance connection '+kind);}
  catch{throw Error('Owner acceptance database connection failed: '+kind);}
  finally{await db.close();}
 }
 }
}
for(const [command,args] of [[process.execPath,[resolve(here,'bundle-server.mjs')]],['npm',['exec','--','vite','build','--config',resolve(here,'vite.config.mjs')]]]){
 const result=spawnSync(command,args,{cwd:root,env:process.env,stdio:'inherit'});
 if(result.status!==0)process.exit(result.status??1);
}
