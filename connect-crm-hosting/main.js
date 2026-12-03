import {createClient} from '@supabase/supabase-js';
import {maakAccountInboxClient} from '../src/lib/portal/accountInboxClient';
import {maakConnectPublicatieClient} from '../src/lib/portal/connectPublicatieClient';
import {makeProtectedCrmFetch} from './protected-fetch.mjs';
const cfg=__BITO_CONNECT_CRM_TEST_CONFIG__;
const el=id=>document.getElementById(id);
if(cfg){
 const client=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const token=async()=>{const {data,error}=await client.auth.getSession();return error?null:data.session?.access_token??null;};
 const send=makeProtectedCrmFetch(window.location.origin,fetch);
 const accounts=maakAccountInboxClient(token,send),publication=maakConnectPublicatieClient(token,send);
 let busy=false,logged=false,canCreate=false,editable=null;
 function reset(){logged=false;canCreate=false;editable=null;el('edit-concept').hidden=true;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;el('concept').hidden=true;}
 function showWorkspace(w){editable=w.concept?.id===cfg.editConceptId&&w.concept?.status==='concept'&&w.concept?.revision===0?w.concept:null;el('edit-concept').hidden=!editable;canCreate=!w.concept;el('concept').hidden=!canCreate;el('result').textContent=JSON.stringify({objectId:w.objectId,concept:w.concept?{id:w.concept.id,status:w.concept.status,revision:w.concept.revision,inhoud:w.concept.inhoud}:null,mandaat:w.mandaat?.status??'onbekend'},null,2);}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=logged?'Interne testsessie':'Beheer gesloten voor niet-aangemelde gebruikers.';}
  catch(error){el('result').textContent='';canCreate=false;editable=null;el('edit-concept').hidden=true;el('concept').hidden=true;const code=typeof error?.message==='string'?error.message.match(/^Acceptatie HTTP (400|401|403|404|405|429|500|502|503|504)$/)?.[1]:null;el('status').textContent='Opdracht niet bevestigd.'+(code?' (HTTP '+code+')':' Controleer de testsessie of probeer opnieuw.');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('email').value='connect-crm-test@example.invalid';el('email').readOnly=true;el('status').textContent='Meld aan met het fictieve interne testaccount.';
 el('login-form').addEventListener('submit',event=>{event.preventDefault();const password=el('password').value,email=el('email').value;el('password').value='';void run(async()=>{
  const {data,error}=await client.auth.signInWithPassword({email,password});if(error||!data.session)throw Error('login');
  logged=true;el('login').hidden=true;el('workspace').hidden=false;
 });});
 el('accounts').onclick=()=>void run(async()=>{if(!logged)return;editable=null;el('edit-concept').hidden=true;canCreate=false;el('concept').hidden=true;const page=await accounts.read(null);el('result').textContent=JSON.stringify({aantal:page.items.length,accounts:page.items.map(x=>({id:x.id,status:x.status,revision:x.revision,koppeling:x.koppeling})),volgendePagina:Boolean(page.nextCursor)},null,2);});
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
