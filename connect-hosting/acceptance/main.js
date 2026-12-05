import {createClient} from '@supabase/supabase-js';
const cfg=__BITO_EXTERNAL_TEST_CONFIG__;
const el=id=>document.getElementById(id);
if(cfg){
 const client=createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 let busy=false,logged=false,nda=null,termsPending=null,termStep=0,sellerDraft=null;
 const sellerToken=cfg.chain?window.location.hash.match(/^#mandaat=([0-9a-f]{64})$/)?.[1]:null;
 if(sellerToken)window.history.replaceState(null,'',window.location.pathname);
 function resetTerms(){termsPending=null;termStep=0;el('terms-review').hidden=true;el('terms-confirm').checked=false;el('actions-confirm').checked=false;el('chain').hidden=true;}
 function resetNda(){nda=null;el('nda-review').hidden=true;el('nda-confirm').checked=false;el('registration').hidden=true;}
 function reset(){resetTerms();resetNda();logged=false;el('result').textContent='';el('workspace').hidden=true;el('login').hidden=false;}
 async function run(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;el('status').textContent='Bezig…';
  try{await fn();el('status').textContent=sellerToken?'Fictieve verkoperstestsessie':logged?'Externe testsessie':'Meld aan met het fictieve account.';}
  catch(e){resetNda();termsPending=null;el('terms-review').hidden=true;el('terms-confirm').checked=false;el('actions-confirm').checked=false;el('result').textContent='';el('status').textContent='Opdracht niet bevestigd.'+(/^HTTP (401|403|429|503)$/.test(e?.message??'')?' ('+e.message+')':'');}
  finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
 reset();el('status').textContent='Meld aan met het fictieve account.';
 if(sellerToken){el('login').hidden=true;el('seller').hidden=false;el('status').textContent='Fictieve verkoperstestsessie';}
 el('login-form').onsubmit=e=>{e.preventDefault();const password=el('password').value;el('password').value='';void run(async()=>{const {data,error}=await client.auth.signInWithPassword({email:'connect-investor-test@example.invalid',password});if(error||!data.session)throw Error('login');logged=true;el('login').hidden=true;el('workspace').hidden=false;});};
 async function request(path,body,bearer,accept='application/json'){
  const r=await fetch(path,{method:'POST',headers:{Authorization:'Bearer '+bearer,Accept:accept,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);return r;
 }
 async function post(path,body){
  const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
  return (await request(path,body,data.session.access_token)).json();
 }
 const same=(a,b)=>a===b||Boolean(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k)&&same(a[k],b[k])));
 el('seller-load').onclick=()=>void run(async()=>{
  if(!sellerToken||!cfg.chain)return;
  const r=await (await request('/api/verkoper/mandaat',{actie:'lezen'},sellerToken)).json();
  if(r.ok!==true||r.status!=='open'||!same(r.voorwaarden,cfg.chain.sellerSnapshot)||!/^[a-f0-9]{64}$/.test(r.hash))throw Error('seller fixture');
  sellerDraft=r;el('seller-text').textContent=JSON.stringify(r.voorwaarden,null,2);el('seller-review').hidden=false;el('seller-confirm').checked=false;
 });
 el('seller-submit').onclick=()=>void run(async()=>{
  if(!sellerToken||!sellerDraft||!el('seller-confirm').checked)return;
  const r=await (await request('/api/verkoper/mandaat',{actie:'bevestigen',hash:sellerDraft.hash,naam:cfg.chain.sellerName,bevoegd:true,akkoord:true},sellerToken)).json();
  if(r.ok!==true||r.status!=='ontvangen'||!r.bewijs)throw Error('seller proof');
  sellerDraft=null;el('seller-review').hidden=true;el('seller-confirm').checked=false;el('seller-load').disabled=true;el('seller-result').textContent=JSON.stringify({status:r.status,bewijs:r.bewijs,datum:r.datum},null,2);
 });
 const ndaPath='/api/portal/akkoorden/registratie';
 function validateNda(r){if(!cfg.registration||(cfg.registration.version&&r.versie!==cfg.registration.version)||r.nummer!==1||r.hash!==cfg.registration.hash||r.accountRevision!==0||r.toegang!==false||typeof r.tekst!=='string'||!r.tekst.startsWith('SYNTHETISCH - GEEN JURIDISCHE WERKING'))throw Error('unexpected NDA');return r;}
 el('load-nda').onclick=()=>void run(async()=>{if(!logged||!cfg.registration)return;nda=validateNda(await post(ndaPath,{actie:'lezen'}));el('nda-text').textContent=nda.tekst;el('nda-party').textContent=JSON.stringify(cfg.registration.party,null,2);el('nda-confirm').checked=false;el('nda-review').hidden=nda.status!=='akkoord_verplicht';el('result').textContent=JSON.stringify({status:nda.status,bewijs:nda.bewijs},null,2);});
 el('submit-nda').onclick=()=>void run(async()=>{if(!logged||!nda||nda.status!=='akkoord_verplicht'||!el('nda-confirm').checked)return;
  const r=validateNda(await post(ndaPath,{actie:'bevestigen',versie:nda.versie,hash:nda.hash,accountRevision:nda.accountRevision,partij:cfg.registration.party,bevoegd:true,akkoord:true}));
  if(r.status!=='registratieakkoord'||typeof r.bewijs!=='string'||Object.entries(cfg.registration.party).some(([k,v])=>r.partij?.[k]!==v))throw Error('proof');
  nda=null;el('nda-review').hidden=true;el('nda-confirm').checked=false;el('result').textContent=JSON.stringify({status:r.status,bewijs:r.bewijs,toegang:r.toegang},null,2);
 });
 el('account').onclick=()=>void run(async()=>{if(!logged)return;const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
 const r=await fetch('/api/portal/account/status',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json'},credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('HTTP '+r.status);const result=await r.json();if(result.ok!==true||!['in_beoordeling','goedgekeurd','opgeschort'].includes(result.status)||typeof result.toegang!=='boolean'||(result.status!=='goedgekeurd'&&result.toegang!==false))throw Error('unexpected status');el('result').textContent=JSON.stringify({status:result.status,toegang:result.toegang},null,2);el('registration').hidden=!cfg.registration||result.status!=='in_beoordeling';el('chain').hidden=!cfg.chain||!['goedgekeurd','opgeschort'].includes(result.status);});
 const fixtureTarget=()=>({id:cfg.chain.publicationId,revision:cfg.chain.revision});
 const termsKinds=['platform','object_nda','buyer_fee'];
 const termLabels=['Fictieve platform-NDA','Fictieve object-NDA','Fictieve koperfee'];
 const termPath=kind=>'/api/portal/akkoorden/'+(kind==='platform'?'platform':'object');
 const termTarget=kind=>kind==='platform'?{}:{...fixtureTarget(),soort:kind};
 function verifyTerm(r,kind){if(r.hash!==cfg.chain.hashes[kind]||!r.versie||typeof r.tekst!=='string'||!r.tekst.startsWith('SYNTHETISCH - GEEN JURIDISCHE WERKING')||!['akkoord_verplicht','geaccepteerd'].includes(r.status)||kind!=='platform'&&(r.id!==cfg.chain.publicationId||r.revision!==cfg.chain.revision||r.soort!==kind))throw Error('unexpected agreement');return r;}
 async function nextTerm(){
  while(termStep<termsKinds.length){
   const kind=termsKinds[termStep],r=verifyTerm(await post(termPath(kind),{actie:'lezen',...termTarget(kind)}),kind);
   if(r.status==='geaccepteerd'){if(!r.bewijs)throw Error('missing proof');termStep++;continue;}
   termsPending={kind,r};el('terms-title').textContent=termLabels[termStep];el('terms-text').textContent=r.tekst;el('terms-confirm').checked=false;el('terms-review').hidden=false;return;
  }
  termsPending=null;el('terms-review').hidden=true;el('result').textContent='Alle drie de fictieve akkoorden zijn bevestigd.';
 }
 el('terms-load').onclick=()=>void run(async()=>{if(!logged||!cfg.chain)return;await nextTerm();});
 el('terms-submit').onclick=()=>void run(async()=>{
  if(!logged||!termsPending||!el('terms-confirm').checked)return;
  const {kind,r}=termsPending;
  const proof=verifyTerm(await post(termPath(kind),{actie:'bevestigen',...termTarget(kind),versie:r.versie,hash:r.hash,bevoegd:true,akkoord:true}),kind);
  if(proof.status!=='geaccepteerd'||!proof.bewijs)throw Error('agreement proof');
  termsPending=null;el('terms-confirm').checked=false;termStep++;await nextTerm();
 });
 el('offer-check').onclick=()=>void run(async()=>{
  if(!logged||!cfg.chain)return;
  const f=cfg.chain,p=await post('/api/portal/aanbod'),d=await post('/api/portal/aanbod/detail?id='+encodeURIComponent(f.publicationId));
  if(p.ok!==true||p.nextCursor!==null||p.items?.length!==1||p.items[0].id!==f.publicationId||p.items[0].revision!==3||d.ok!==true||d.item?.id!==f.publicationId||d.item.revision!==3||Object.entries(f.content).some(([k,v])=>d.item[k]!==v))throw Error('offer');
  el('result').textContent=JSON.stringify({geslaagd:true,aanbod:p.items.length,propositie:d.item.titel,revision:d.item.revision,brochureBeschikbaar:d.item.brochureBeschikbaar??false},null,2);
 });
 el('actions-run').onclick=()=>void run(async()=>{
  if(!logged||!cfg.chain||!el('actions-confirm').checked)return;el('actions-confirm').checked=false;
  const f=cfg.chain,target=fixtureTarget(),route='/api/portal/voorwaarden';
  const cmd=actie=>({actie,...target});
  const interest=await post(route,cmd('interesse'));if(!interest.bewijs||(await post(route,cmd('interesse'))).bewijs!==interest.bewijs)throw Error('interest');
  const view=await post(route,cmd('bezichtiging_status'));if(view.status!=='toegestaan'||!view.venster?.vanaf)throw Error('viewing window');
  const viewing={...cmd('bezichtiging'),momenten:[{datum:view.venster.vanaf,tijd:'09:30'}],voorkeur:'SYNTHETISCH - testbezichtiging'};
  const v=await post(route,viewing);if(!v.bewijs||(await post(route,viewing)).bewijs!==v.bewijs)throw Error('viewing');
  const bid=await post(route,cmd('bod_status'));if(bid.status!=='toegestaan'||!bid.vandaag)throw Error('bid status');
  const day=new Date(bid.vandaag+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+2);
  const b={...cmd('bod'),requestId:f.bidId,bevestigd:true,bod:{bedrag:475000,karakter:'indicatief',kosten:'kk',financiering:'nader_te_bepalen',dd:'ja',geldigTot:day.toISOString().slice(0,10),levering:null,voorwaarden:'SYNTHETISCH - geen echt bod'}};
  const saved=await post(route,b);if(!saved.bewijs||(await post(route,b)).bewijs!==saved.bewijs)throw Error('bid');
  const activity=await post(route,{actie:'activiteiten',cursor:null,type:null});
  const proofs=[interest.bewijs,v.bewijs,saved.bewijs];if(activity.nextCursor!==null||activity.items?.length!==3||!proofs.every(id=>activity.items.some(i=>i.referentie===id)))throw Error('activity');
  el('result').textContent=JSON.stringify({geslaagd:true,interesse:interest.bewijs,bezichtiging:v.bewijs,bod:saved.bewijs,activiteiten:activity.items.length,dubbeleRegistraties:0},null,2);
 });
 el('proof-check').onclick=()=>void run(async()=>{
  if(!logged||!cfg.chain)return;
  const h=await post('/api/portal/akkoorden/historie',{cursor:null}),expected={platform_nda:cfg.chain.hashes.platform,object_nda:cfg.chain.hashes.object_nda,buyer_fee:cfg.chain.hashes.buyer_fee};
  if(h.items?.length!==3||h.nextCursor!==null||!Object.keys(expected).every(k=>h.items.some(i=>i.soort===k&&i.hash===expected[k]&&i.versie===1&&!i.ingetrokken)))throw Error('agreement history');
  const {data,error}=await client.auth.getSession();if(error||!data.session?.access_token)throw Error('session');
  const files=[];
  for(const item of h.items){
   const r=await request('/api/portal/akkoorden/bewijs-pdf',{bewijs:item.bewijs},data.session.access_token,'application/pdf');
   const b=await r.arrayBuffer();if(r.headers.get('Content-Type')?.split(';')[0]!=='application/pdf'||b.byteLength<5||b.byteLength>4000000||new TextDecoder().decode(b.slice(0,5))!=='%PDF-')throw Error('agreement PDF');
   files.push({soort:item.soort,bewijs:item.bewijs,bytes:b.byteLength});
  }
  el('result').textContent=JSON.stringify({geslaagd:true,akkoordbewijzen:files},null,2);
 });
 el('denial-check').onclick=()=>void run(async()=>{
  if(!logged||!cfg.chain)return;
  const account=await post('/api/portal/account/status');if(account.status!=='opgeschort'||account.toegang!==false)throw Error('not suspended');
  let denied=false;try{const p=await post('/api/portal/aanbod');denied=Array.isArray(p.items)&&p.items.length===0;}catch(e){denied=/^HTTP (401|403|404)$/.test(e?.message??'');}
  if(!denied)throw Error('access not denied');
  el('result').textContent=JSON.stringify({account:'opgeschort',toegang:false,aanbodGeblokkeerd:true},null,2);
 });
 el('logout').onclick=()=>void run(async()=>{try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;}finally{reset();}});
}