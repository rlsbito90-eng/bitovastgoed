import {createClient} from '@supabase/supabase-js';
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
 const accounts=maakAccountInboxClient(token,send),publication=maakConnectPublicatieClient(token,send),reviews=maakOnboardingReviewClient(token,send);
 let busy=false,logged=false,canCreate=false,editable=null,reviewAccount=null,reviewProof=null;
 function resetReview(){reviewAccount=null;reviewProof=null;el('review').hidden=true;el('review-check').hidden=true;el('review-confirm').checked=false;}
 function reset(){resetReview();logged=false;canCreate=false;editable=null;el('edit-concept').hidden=true;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;el('concept').hidden=true;}
 function showWorkspace(w){editable=w.concept?.id===cfg.editConceptId&&w.concept?.status==='concept'&&w.concept?.revision===0?w.concept:null;el('edit-concept').hidden=!editable;canCreate=!w.concept;el('concept').hidden=!canCreate;el('result').textContent=JSON.stringify({objectId:w.objectId,concept:w.concept?{id:w.concept.id,status:w.concept.status,revision:w.concept.revision,inhoud:w.concept.inhoud}:null,mandaat:w.mandaat?.status??'onbekend'},null,2);}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=logged?'Interne testsessie':'Beheer gesloten voor niet-aangemelde gebruikers.';}
  catch(error){resetReview();el('result').textContent='';canCreate=false;editable=null;el('edit-concept').hidden=true;el('concept').hidden=true;const code=typeof error?.message==='string'?error.message.match(/^Acceptatie HTTP (400|401|403|404|405|429|500|502|503|504)$/)?.[1]:null;el('status').textContent='Opdracht niet bevestigd.'+(code?' (HTTP '+code+')':' Controleer de testsessie of probeer opnieuw.');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('email').value='connect-crm-test@example.invalid';el('email').readOnly=true;el('status').textContent='Meld aan met het fictieve interne testaccount.';
 el('login-form').addEventListener('submit',event=>{event.preventDefault();const password=el('password').value,email=el('email').value;el('password').value='';void run(async()=>{
  const {data,error}=await client.auth.signInWithPassword({email,password});if(error||!data.session)throw Error('login');
  logged=true;el('login').hidden=true;el('workspace').hidden=false;
 });});
 el('accounts').onclick=()=>void run(async()=>{if(!logged)return;editable=null;el('edit-concept').hidden=true;canCreate=false;el('concept').hidden=true;resetReview();const page=await accounts.read(null);if(cfg.review&&page.items.length===1&&!page.nextCursor){const a=page.items[0];if(a.status==='in_beoordeling'&&a.revision===0&&a.emailGeverifieerd===true&&a.email==='connect-investor-test@example.invalid'&&a.contactOpties.length===1&&a.koppeling==='uniek_contact'&&a.contactOpties[0].relatieId===cfg.review.relationId&&a.contactOpties[0].contactpersoonId===cfg.review.contactId){reviewAccount=a;el('review').hidden=false;}}el('result').textContent=JSON.stringify({aantal:page.items.length,accounts:page.items.map(x=>({id:x.id,status:x.status,revision:x.revision,koppeling:x.koppeling})),volgendePagina:Boolean(page.nextCursor)},null,2);});
 el('review-load').onclick=()=>void run(async()=>{if(!logged||!reviewAccount)return;const w=await reviews.read(reviewAccount.id);
  if(w.revision!==0||!w.bewijs?.actueel||w.bewijs.versie!==cfg.review.version||w.bewijs.hash!==cfg.review.hash||Object.entries(cfg.review.party).some(([k,v])=>w.bewijs.partij[k]!==v))throw Error('proof');
  reviewProof=w;el('review-proof').textContent=JSON.stringify(w.bewijs,null,2);el('review-check').hidden=false;el('review-confirm').checked=false;
 });
 el('review-approve').onclick=()=>void run(async()=>{if(!logged||!reviewAccount||!reviewProof||!el('review-confirm').checked)return;
  const r=await reviews.approve({actie:'goedkeuren',accountId:reviewAccount.id,expectedRevision:0,bewijs:reviewProof.bewijs.id,relatieId:cfg.review.relationId,contactpersoonId:cfg.review.contactId,partij:cfg.review.party,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'SYNTHETISCH - technische acceptatie'});
  const page=await accounts.read(null);const a=page.items[0];if(page.items.length!==1||page.nextCursor||a.id!==r.accountId||a.status!=='goedgekeurd'||a.revision!==1||a.relatieId!==cfg.review.relationId||a.contactpersoonId!==cfg.review.contactId)throw Error('readback');
  resetReview();el('result').textContent=JSON.stringify({status:a.status,revision:a.revision,relatieId:a.relatieId,contactpersoonId:a.contactpersoonId,registratiebewijs:r.registratiebewijs},null,2);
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
