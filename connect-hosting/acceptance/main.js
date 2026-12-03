import {createClient} from '@supabase/supabase-js';
const cfg=__BITO_EXTERNAL_TEST_CONFIG__;
const el=id=>document.getElementById(id);
if(cfg){
 const client=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 let busy=false,logged=false,nda=null;
 function resetNda(){nda=null;el('nda-review').hidden=true;el('nda-confirm').checked=false;el('registration').hidden=true;}
 function reset(){resetNda();logged=false;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=logged?'Externe testsessie':'Meld aan met het fictieve account.';}
  catch(e){resetNda();el('result').textContent='';el('status').textContent='Opdracht niet bevestigd.'+(/^HTTP (401|403|429|503)$/.test(e?.message??'')?' ('+e.message+')':'');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('status').textContent='Meld aan met het fictieve account.';
 el('login-form').onsubmit=e=>{e.preventDefault();const password=el('password').value;el('password').value='';void run(async()=>{const {data,error}=await client.auth.signInWithPassword({email:'connect-investor-test@example.invalid',password});if(error||!data.session)throw Error('login');logged=true;el('login').hidden=true;el('workspace').hidden=false;});};
 async function post(path,body){
  const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
  const r=await fetch(path,{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);return r.json();
 }
 const ndaPath='/api/portal/akkoorden/registratie';
 function validateNda(r){if(!cfg.registration||r.versie!==cfg.registration.version||r.hash!==cfg.registration.hash||r.accountRevision!==0||r.toegang!==false||typeof r.tekst!=='string'||!r.tekst.startsWith('SYNTHETISCH - GEEN JURIDISCHE WERKING'))throw Error('unexpected NDA');return r;}
 el('load-nda').onclick=()=>void run(async()=>{if(!logged||!cfg.registration)return;nda=validateNda(await post(ndaPath,{actie:'lezen'}));el('nda-text').textContent=nda.tekst;el('nda-party').textContent=JSON.stringify(cfg.registration.party,null,2);el('nda-confirm').checked=false;el('nda-review').hidden=nda.status!=='akkoord_verplicht';el('result').textContent=JSON.stringify({status:nda.status,bewijs:nda.bewijs},null,2);});
 el('submit-nda').onclick=()=>void run(async()=>{if(!logged||!nda||nda.status!=='akkoord_verplicht'||!el('nda-confirm').checked)return;
  const r=validateNda(await post(ndaPath,{actie:'bevestigen',versie:nda.versie,hash:nda.hash,accountRevision:nda.accountRevision,partij:cfg.registration.party,bevoegd:true,akkoord:true}));
  if(r.status!=='registratieakkoord'||typeof r.bewijs!=='string'||Object.entries(cfg.registration.party).some(([k,v])=>r.partij?.[k]!==v))throw Error('proof');
  nda=null;el('nda-review').hidden=true;el('nda-confirm').checked=false;el('result').textContent=JSON.stringify({status:r.status,bewijs:r.bewijs,toegang:r.toegang},null,2);
 });
 el('account').onclick=()=>void run(async()=>{if(!logged)return;const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
 const r=await fetch('/api/portal/account/status',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json'},credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('HTTP '+r.status);const result=await r.json();if(result.ok!==true||!['in_beoordeling','goedgekeurd'].includes(result.status)||typeof result.toegang!=='boolean'||(result.status==='in_beoordeling'&&result.toegang!==false))throw Error('unexpected status');el('result').textContent=JSON.stringify({status:result.status,toegang:result.toegang},null,2);el('registration').hidden=!cfg.registration||result.status!=='in_beoordeling';});
 el('logout').onclick=()=>void run(async()=>{try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;}finally{reset();}});
}