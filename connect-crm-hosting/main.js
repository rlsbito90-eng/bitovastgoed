import {createClient} from '@supabase/supabase-js';
import {maakTemplateClient,maakDocumentAdminClient,maakPlatformActivationClient} from '../src/lib/portal/agreementTemplateClient';
import {maakInviteClient} from '../src/lib/portal/mandateInvite';
import {maakObjectConfigClient} from '../src/lib/portal/objectTermsConfigClient';
import {maakInterestFollowupClient} from '../src/lib/portal/interestFollowup';
import {maakAccountInboxClient} from '../src/lib/portal/accountInboxClient';
import {maakOnboardingReviewClient} from '../src/lib/portal/onboardingReviewClient';
import {maakConnectPublicatieClient} from '../src/lib/portal/connectPublicatieClient';
import {makeProtectedCrmFetch} from './protected-fetch.mjs';
const cfg=__BITO_CONNECT_CRM_TEST_CONFIG__;
const el=id=>document.getElementById(id);
if(cfg){
 const client=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const token=async()=>{const {data,error}=await client.auth.getSession();return error?null:data.session?.access_token??null;};
 const send=makeProtectedCrmFetch(window.location.origin,fetch);
 const accounts=maakAccountInboxClient(token,send),publication=maakConnectPublicatieClient(token,send),reviews=maakOnboardingReviewClient(token,send),templates=maakTemplateClient(token,send),documents=maakDocumentAdminClient(token,send),activation=maakPlatformActivationClient(token,send),invites=maakInviteClient(token,send),objectConfig=maakObjectConfigClient(token,send),followup=maakInterestFollowupClient(token,send);
 let busy=false,logged=false,canCreate=false,editable=null,reviewAccount=null,reviewProof=null;
 function resetReview(){reviewAccount=null;reviewProof=null;el('review').hidden=true;el('review-check').hidden=true;el('review-confirm').checked=false;}
 function reset(){el('chain').hidden=true;el('chain-confirm').checked=false;el('seller-link').hidden=true;el('seller-link').removeAttribute('href');resetReview();el('legal-setup').hidden=true;el('legal-confirm').checked=false;logged=false;canCreate=false;editable=null;el('edit-concept').hidden=true;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;el('concept').hidden=true;}
 function showWorkspace(w){editable=w.concept?.id===cfg.editConceptId&&w.concept?.status==='concept'&&w.concept?.revision===0?w.concept:null;el('edit-concept').hidden=!editable;canCreate=!w.concept;el('concept').hidden=!canCreate;el('result').textContent=JSON.stringify({objectId:w.objectId,concept:w.concept?{id:w.concept.id,status:w.concept.status,revision:w.concept.revision,inhoud:w.concept.inhoud}:null,mandaat:w.mandaat?.status??'onbekend'},null,2);}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=logged?'Interne testsessie':'Beheer gesloten voor niet-aangemelde gebruikers.';}
  catch(error){resetReview();el('result').textContent='';canCreate=false;editable=null;el('edit-concept').hidden=true;el('concept').hidden=true;const code=typeof error?.message==='string'?error.message.match(/^Acceptatie HTTP (400|401|403|404|405|429|500|502|503|504)$/)?.[1]:null;el('status').textContent='Opdracht niet bevestigd.'+(code?' (HTTP '+code+')':' Controleer de testsessie of probeer opnieuw.');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('email').value='connect-crm-test@example.invalid';el('email').readOnly=true;el('status').textContent='Meld aan met het fictieve interne testaccount.';
 el('login-form').addEventListener('submit',event=>{event.preventDefault();const password=el('password').value,email=el('email').value;el('password').value='';void run(async()=>{
  const {data,error}=await client.auth.signInWithPassword({email,password});if(error||!data.session)throw Error('login');
  logged=true;el('login').hidden=true;el('workspace').hidden=false;if(cfg.legal){el('legal-text').textContent=cfg.documents.map(d=>d.title+'\n'+d.text).join('\n\n');el('legal-setup').hidden=false;}el('chain').hidden=!cfg.chain;
 });});
 el('legal-run').onclick=()=>void run(async()=>{
  if(!logged||!cfg.legal||!el('legal-confirm').checked)return;
  const prepared=[];
  for(const f of cfg.documents){const key=f.key;let w=await templates.request({actie:'lezen',key});
  if(!w.concept)w=await templates.request({actie:'opslaan',key,expectedRevision:0,kind:f.kind,language:f.language,title:f.title,text:f.text});
  if(w.concept?.revision!==1||w.concept.text!==f.text||w.concept.title!==f.title)throw Error('fixture draft');
  if(!w.beoordeeld)w=await templates.request({actie:'beoordeling_registreren',key,expectedRevision:1,reviewer:f.reviewer,reviewReference:f.reviewReference});
  if(!w.laatsteVersie)w=await templates.request({actie:'goedkeuren',key,expectedRevision:1});
  if(w.laatsteVersie?.hash!==f.hash||w.laatsteVersie.versie!==1)throw Error('fixture snapshot');
  const h=await documents.history(key);if(h.items.length!==1||h.items[0].snapshotId!==w.laatsteVersie.id||h.items[0].hash!==f.hash||h.items[0].tekst!==f.text)throw Error('fixture history');
  const releaseId=h.items[0].releaseId??(await documents.release({actie:'vrijgeven',key,expectedRevision:1,snapshotId:w.laatsteVersie.id,expectedReleaseId:null,bevestigd:true})).id;
  prepared.push({key,releaseId,hash:f.hash});if(key!=='platform_nda_nl')continue;
  let a=await activation.status();if(a.latest?.releaseId!==releaseId||a.latest.hash!==f.hash)throw Error('fixture release');
  if(!a.current){await activation.activate({actie:'activeren',releaseId,expectedTermsId:null,hash:f.hash,bevestigd:true});a=await activation.status();}
  if(a.current?.releaseId!==releaseId||a.current.versie!==1||!a.current.usable)throw Error('fixture activation');
  prepared.at(-1).voorwaardenId=a.current.voorwaardenId;
  }
  el('legal-confirm').checked=false;el('result').textContent=JSON.stringify({synthetisch:true,documenten:prepared},null,2);
 });
 el('accounts').onclick=()=>void run(async()=>{if(!logged)return;editable=null;el('edit-concept').hidden=true;canCreate=false;el('concept').hidden=true;resetReview();const page=await accounts.read(null);if(cfg.review&&page.items.length===1&&!page.nextCursor){const a=page.items[0];if(a.status==='in_beoordeling'&&a.revision===0&&a.emailGeverifieerd===true&&a.email==='connect-investor-test@example.invalid'&&a.contactOpties.length===1&&a.koppeling==='uniek_contact'&&a.contactOpties[0].relatieId===cfg.review.relationId&&a.contactOpties[0].contactpersoonId===cfg.review.contactId){reviewAccount=a;el('review').hidden=false;}}el('result').textContent=JSON.stringify({aantal:page.items.length,accounts:page.items.map(x=>({id:x.id,status:x.status,revision:x.revision,koppeling:x.koppeling})),volgendePagina:Boolean(page.nextCursor)},null,2);});
 el('review-load').onclick=()=>void run(async()=>{if(!logged||!reviewAccount)return;const w=await reviews.read(reviewAccount.id);
  if(w.revision!==0||!w.bewijs?.actueel||(cfg.review.version&&w.bewijs.versie!==cfg.review.version)||w.bewijs.hash!==cfg.review.hash||Object.entries(cfg.review.party).some(([k,v])=>w.bewijs.partij[k]!==v))throw Error('proof');
  reviewProof=w;el('review-proof').textContent=JSON.stringify(w.bewijs,null,2);el('review-check').hidden=false;el('review-confirm').checked=false;
 });
 el('review-approve').onclick=()=>void run(async()=>{if(!logged||!reviewAccount||!reviewProof||!el('review-confirm').checked)return;
  const r=await reviews.approve({actie:'goedkeuren',accountId:reviewAccount.id,expectedRevision:0,bewijs:reviewProof.bewijs.id,relatieId:cfg.review.relationId,contactpersoonId:cfg.review.contactId,partij:cfg.review.party,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'SYNTHETISCH - technische acceptatie'});
  const page=await accounts.read(null);const a=page.items[0];if(page.items.length!==1||page.nextCursor||a.id!==r.accountId||a.status!=='goedgekeurd'||a.revision!==1||a.relatieId!==cfg.review.relationId||a.contactpersoonId!==cfg.review.contactId)throw Error('readback');
  resetReview();el('result').textContent=JSON.stringify({status:a.status,revision:a.revision,relatieId:a.relatieId,contactpersoonId:a.contactpersoonId,registratiebewijs:r.registratiebewijs},null,2);
 });
 function confirmedChain(){if(!logged||!cfg.chain||!el('chain-confirm').checked)return null;el('chain-confirm').checked=false;return cfg.chain;}
 el('invite-seller').onclick=()=>void run(async()=>{
  const f=confirmedChain();if(!f)return;
  const w=await invites({actie:'lezen',objectId:f.objectId});
  if(w.uitnodigingen.length)throw Error('existing invitation; do not generate twice');
  const r=await invites({actie:'uitnodigen',objectId:f.objectId,expectedMandate:null,partijId:f.sellerId,contactId:f.sellerContact,voorwaarden:f.mandate,gecontroleerd:true});
  if(r.uitnodigingen.length!==1||r.uitnodigingen[0].status!=='open'||!r.link)throw Error('invitation');
  const url=new URL(r.link);if(url.protocol!=='https:'||!url.hostname.endsWith('.vercel.app')||url.pathname!=='/'||url.search||!/^#mandaat=[0-9a-f]{64}$/.test(url.hash))throw Error('link');
  el('seller-link').href=url.href;el('seller-link').hidden=false;el('result').textContent='Fictieve verkopersuitnodiging gereed. Open de link; er is geen e-mail verzonden.';
 });
 el('publish-fixture').onclick=()=>void run(async()=>{
  const f=confirmedChain();if(!f)return;
  let w=await publication.lees(f.objectId);
  if(w.concept?.id!==f.publicationId||w.concept.status!=='concept')throw Error('fixture');
  if(w.mandaat?.status==='ontbreekt'){
   const i=await invites({actie:'lezen',objectId:f.objectId});const v=i.uitnodigingen[0];
   if(i.uitnodigingen.length!==1||v.status!=='ontvangen'||v.naam!==f.sellerName)throw Error('seller approval not received');
   const reviewed=await invites({actie:'beoordelen',objectId:f.objectId,inviteId:v.id,hash:v.hash,bevoegdheidGecontroleerd:true});
   if(reviewed.uitnodigingen[0]?.status!=='goedgekeurd')throw Error('mandate');
   el('seller-link').hidden=true;el('seller-link').removeAttribute('href');w=await publication.lees(f.objectId);
  }
  if(!['akkoord','actief'].includes(w.mandaat?.status)||w.mandaat.dagen!==45||w.mandaat.nawerkingMaanden!==12)throw Error('mandate');
  if(w.concept.revision===1)w=await publication.voerUit(f.objectId,{actie:'opslaan',id:f.publicationId,expectedRevision:1,wijzigingen:{niveau:'geselecteerd',inhoud:f.content,teaser:null,relatieMachtigingen:[f.investorId],accountMachtigingen:[]}});
  if(w.concept.revision!==2||w.concept.niveau!=='geselecteerd'||w.concept.relatieMachtigingen.length!==1||w.concept.relatieMachtigingen[0]!==f.investorId||!w.concept.verkoperToestemmingVersie)throw Error('selection');
  const scope={objectId:f.objectId,publicationId:f.publicationId};
  let c=await objectConfig({actie:'lezen',...scope});
  if(!c.config)c=await objectConfig({actie:'opslaan',...scope,expectedPublicationRevision:2,expectedConfigRevision:0,selection:f.selection});
  if(c.config?.revision!==1)throw Error('configuration');
  if(!c.config.reviewed)c=await objectConfig({actie:'beoordelen',...scope,expectedPublicationRevision:2,expectedConfigRevision:1,reviewer:cfg.legal.reviewer,reference:cfg.legal.reviewReference});
  if(!c.config?.reviewed)throw Error('configuration review');
  const published=await publication.voerUit(f.objectId,{actie:'publiceren',id:f.publicationId,expectedRevision:2,expectedConfigRevision:1});
  if(published.concept?.status!=='gepubliceerd'||published.concept.revision!==3||published.mandaat?.status!=='actief')throw Error('publication');
  showWorkspace(await publication.lees(f.objectId));
 });
 el('followup-check').onclick=()=>void run(async()=>{if(!logged||!cfg.chain)return;const f=cfg.chain;
  const w=await followup({actie:'interesse_historie',objectId:f.objectId,relatieId:f.investorId,cursor:null});
  const types=new Set(w.items.map(i=>i.type));if(w.nextCursor||w.items.length!==3||types.size!==3||!['interesse','bezichtiging','bod'].every(t=>types.has(t))||w.items.some(i=>i.revision!==3||!i.candidateId)||new Set(w.items.map(i=>i.candidateId)).size!==1)throw Error('CRM followup not complete');
  el('result').textContent=JSON.stringify({geslaagd:true,items:w.items.map(i=>({type:i.type,eventId:i.eventId,candidateId:i.candidateId,taakId:i.taakId,revision:i.revision}))},null,2);
 });
 el('close-fixture').onclick=()=>void run(async()=>{
  const f=confirmedChain();if(!f)return;
  const evidence=await followup({actie:'interesse_historie',objectId:f.objectId,relatieId:f.investorId,cursor:null});
  if(evidence.items.length!==3||!['interesse','bezichtiging','bod'].every(t=>evidence.items.some(i=>i.type===t&&i.revision===3)))throw Error('acceptance evidence missing');
  let w=await publication.lees(f.objectId);
  if(w.concept?.status==='gepubliceerd'&&w.concept.revision===3)w=await publication.voerUit(f.objectId,{actie:'pauzeren',id:f.publicationId,expectedRevision:3});
  if(w.concept?.status!=='gepauzeerd'||w.concept.revision!==4)throw Error('pause');
  const page=await accounts.read(null),a=page.items[0];if(page.items.length!==1||page.nextCursor||a.relatieId!==f.investorId||a.contactpersoonId!==f.investorContact)throw Error('account');
  if(a.status==='goedgekeurd'&&a.revision===1)await accounts.transition(a.id,1,'opschorten');
  const current=await accounts.read(null),b=current.items[0];if(current.items.length!==1||b.id!==a.id||b.status!=='opgeschort'||b.revision!==2)throw Error('suspension');
  el('result').textContent=JSON.stringify({publicatie:'gepauzeerd',publicatieRevisie:4,account:'opgeschort',accountRevisie:2},null,2);
 });
 el('publication').onclick=()=>void run(async()=>{if(logged)showWorkspace(await publication.lees(cfg.fixtureObjectId));});
 el('concept').onclick=()=>void run(async()=>{if(!logged||!canCreate)return;canCreate=false;el('concept').hidden=true;showWorkspace(await publication.voerUit(cfg.fixtureObjectId,{actie:'aanmaken'}));});
 el('edit-concept').onclick=()=>void run(async()=>{if(!logged||!editable)return;const id=editable.id;editable=null;el('edit-concept').hidden=true;
  const inhoud={titel:'Fictieve acceptatiepropositie',regio:'Testregio',vastgoedtype:'Bedrijfsruimte',samenvatting:'Uitsluitend fictieve testgegevens.',vraagprijs:500000,jaarhuur:40000,oppervlakte:250,verhuursituatie:null,strategie:null};
  const wijzigingen={niveau:'besloten',inhoud,teaser:null,relatieMachtigingen:[],accountMachtigingen:[]};
  const saved=await publication.voerUit(cfg.fixtureObjectId,{actie:'opslaan',id,expectedRevision:0,wijzigingen});
  if(saved.concept?.status!=='concept'||saved.concept.revision!==1||saved.concept.niveau!=='besloten'||Object.keys(inhoud).some(k=>saved.concept.inhoud[k]!==inhoud[k]))throw Error('save');
  const persisted=await publication.lees(cfg.fixtureObjectId);
  if(persisted.concept?.id!==id||persisted.concept.status!=='concept'||persisted.concept.revision!==1||Object.keys(inhoud).some(k=>persisted.concept.inhoud[k]!==inhoud[k]))throw Error('readback');
  showWorkspace(persisted);
 });
 el('logout').onclick=()=>void run(async()=>{try{await client.auth.signOut({scope:'local'});}finally{reset();}});
}
