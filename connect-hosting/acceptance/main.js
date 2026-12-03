import {createClient} from '@supabase/supabase-js';
const cfg=__BITO_EXTERNAL_TEST_CONFIG__;
const el=id=>document.getElementById(id);
if(cfg){
 const client=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 let busy=false,logged=false;
 function reset(){logged=false;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=logged?'Externe testsessie':'Meld aan met het fictieve account.';}
  catch(e){el('result').textContent='';el('status').textContent='Opdracht niet bevestigd.'+(/^HTTP (401|403|429|503)$/.test(e?.message??'')?' ('+e.message+')':'');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('status').textContent='Meld aan met het fictieve account.';
 el('login-form').onsubmit=e=>{e.preventDefault();const password=el('password').value;el('password').value='';void run(async()=>{const {data,error}=await client.auth.signInWithPassword({email:'connect-investor-test@example.invalid',password});if(error||!data.session)throw Error('login');logged=true;el('login').hidden=true;el('workspace').hidden=false;});};
 el('account').onclick=()=>void run(async()=>{if(!logged)return;const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
 const r=await fetch('/api/portal/account/status',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json'},credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('HTTP '+r.status);const result=await r.json();if(result.ok!==true||result.status!=='in_beoordeling'||result.toegang!==false)throw Error('unexpected status');el('result').textContent=JSON.stringify({status:result.status,toegang:result.toegang},null,2);});
 el('logout').onclick=()=>void run(async()=>{try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;}finally{reset();}});
}