import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
import {verifyFreshFunctionalAcceptance} from './fresh-functional-acceptance.mjs';
import {verifyFreshCrmBrowser} from './fresh-crm-browser.mjs';

const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',subject='fresh-security-regression-fixture',email='fresh@example.invalid';
const actor='00000000-0000-4000-8000-000000000001',object='00000000-0000-4000-8000-000000000012';
const relation='00000000-0000-4000-8000-000000000010';
const identity=[issuer,subject,email];
const party={naam:'Synthetic BV',registratienummer:'12345678',adres:'Synthetic street 1 1234 AB Synthetic city',land:'Nederland',vertegenwoordiger:'Synthetic contact'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const settled=p=>p.then(rows=>({rows}),error=>({error}));

// Only invoked after the two physical disposable DBs and rights matrix exist.
export async function verifyFreshSecurityRegression({admin,byRole,inventory}){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
 const [guard]=await admin`select current_database() as db,exists(select 1 from bito_portal_private.accounts where identity_subject='fresh-lifecycle-fixture') as fixture`;
 assert.deepEqual({...guard},{db:'portal_ci',fixture:true});
 const connection=kind=>{const c=byRole.get(inventory[kind].role);assert.ok(c,kind);return c;};
 const call=async(kind,name,args,conn=connection(kind))=>{
  const [sql]=inventory[kind].queries.find(([s])=>s.includes('.'+name+'('))??[];
  assert.ok(sql,kind+':'+name);
  assertFreshStagingQuery(kind,sql,args);
  return conn.unsafe(sql,args);
 };
 const one=async(kind,name,args)=>{const rows=await call(kind,name,args);assert.equal(rows.length,1);return rows[0].result;};
 const action=(cmd,conn)=>call('action','runtime_v1_action',[...identity,JSON.stringify(cmd)],conn);
 const live=async()=> (await call('live','runtime_v1_live_access',identity))[0].allowed;
 const details=async p=>(await call('offer','runtime_v1_offer_detail',[...identity,p]))[0].item;
 const terms=cmd=>one('terms','runtime_v1_terms',[...identity,'object',JSON.stringify(cmd)]);
 const receipts=()=>one('receipt','runtime_v1_own_receipts',[...identity,null,null]);
 const workspace=cmd=>one('publication','runtime_internal_publication',[actor,object,JSON.stringify({objectId:object,...cmd})]);
 const previous=await workspace({actie:'lezen'});
 assert.equal(previous.concept.status,'gepauzeerd');
 assert.equal(previous.mandaat.status,'opgezegd');
 const [source]=await admin`select contactpersoon_id as contact from bito_portal_private.accounts where identity_subject='fresh-guard-fixture'`;
 // Create a genuinely new synthetic account via the actual restricted entrypoints,
 // after the platform terms version has changed. No reactivation shortcut.
 await admin`update bito_portal_private.settings set enabled=true,external_issuer=${issuer} where singleton`;
 let first,second;
 try{
  // Prior rehearsal deliberately revoked the mandate. Create a NEW reviewed
  // written agreement and explicitly republish; never undo historical revocation.
  const [timing]=await admin`select to_char((now()-interval '2 minutes') at time zone 'Europe/Amsterdam','YYYY-MM-DD"T"HH24:MI') as agreed`;
  const registered=await workspace({actie:'mandaat_registreren',expectedMandate:previous.mandaat.id,partijId:relation,vorm:'publicatie',dagen:45,nawerkingMaanden:12,akkoordOp:timing.agreed,uiterlijkPubliceren:null,tekst:'Synthetic regression mandate',uitzonderingen:'',bewijs:'Synthetic regression written agreement',kanaal:'email',niveau:'besloten',locatie:'regio',media:{fotos:false,documenten:false},gecontroleerd:true});
  assert.equal(registered.mandaat.status,'akkoord');
  assert.notEqual(registered.mandaat.id,previous.mandaat.id);
  const linked=await workspace({actie:'toestemming_koppelen',id:registered.concept.id,expectedRevision:registered.concept.revision});
  const [cfg]=await admin`select revision from bito_portal_private.object_terms_configs where publication_id=${linked.concept.id}`;
  assert.equal(cfg.revision,2);
  const released=await workspace({actie:'publiceren',id:linked.concept.id,expectedRevision:linked.concept.revision,expectedConfigRevision:cfg.revision});
  assert.equal(released.concept.status,'gepubliceerd');
  const pub={id:released.concept.id,rev:released.concept.revision};
  const [old]=await admin`select revoked_at is not null as revoked from bito_portal_private.exclusive_mandates where id=${previous.mandaat.id}`;
  assert.equal(old.revoked,true);
  const [status]=await call('status','runtime_account_status',[issuer,subject]);
  assert.equal(status.toegang,false);
  const doc=await one('onboarding','runtime_onboarding_nda',[issuer,subject,'{"actie":"lezen"}']);
  const registration=await one('onboarding','runtime_onboarding_nda',[issuer,subject,JSON.stringify({actie:'bevestigen',versie:doc.versie,hash:doc.hash,accountRevision:0,bevoegd:true,akkoord:true,partij:party})]);
  assert.ok(registration.bewijs);
  const [account]=await admin`select id from bito_portal_private.accounts where identity_issuer=${issuer} and identity_subject=${subject}`;
  const approved=await one('account','runtime_approve_verified_source',[actor,JSON.stringify({accountId:account.id,expectedRevision:0,bewijs:registration.bewijs,relatieId:relation,contactpersoonId:source.contact,partij:party,bevoegdheidGecontroleerd:true,partijGecontroleerd:true,referentie:'Synthetic security regression'}),email]);
  assert.equal(approved.status,'goedgekeurd');
  assert.equal(await live(),true);
  assert.equal(await details(pub.id),null);
  for(const soort of ['object_nda','buyer_fee']){
   const cmd={actie:'lezen',soort,id:pub.id,revision:pub.rev};
   const d=await terms(cmd);
   assert.equal(d.status,'akkoord_verplicht');
   const accepted=await terms({...cmd,actie:'bevestigen',versie:d.versie,hash:d.hash,bevoegd:true,akkoord:true});
   assert.ok(accepted.bewijs);
  }
  assert.ok(await details(pub.id));
  const history=await receipts();assert.equal(history.length,3);
  const [date]=await admin`select to_char((now() at time zone 'Europe/Amsterdam')::date+10,'YYYY-MM-DD') as until`;
  const requestId=randomUUID();
  const cmd={actie:'bod',id:pub.id,revision:pub.rev,requestId,bevestigd:true,bod:{bedrag:531234,karakter:'formeel',kosten:'kk',financiering:'geen',dd:'ja',geldigTot:date.until,levering:null,voorwaarden:'Synthetic simultaneous retry'}};
  const actionDb=connection('action');
  first=await actionDb.reserve();second=await actionDb.reserve();
  const [{pid:ap}]=await first`select pg_backend_pid() as pid`,[{pid:bp}]=await second`select pg_backend_pid() as pid`;
  assert.notEqual(ap,bp);
  const start=async c=>{await c.unsafe('begin');await c.unsafe("set local statement_timeout='10000ms'");};
  async function blockedBy(waiter,holder){
   for(let i=0;i<60;i++){
    const [row]=await admin`select ${holder}::int=any(pg_blocking_pids(${waiter}::int)) as blocked`;
    if(row.blocked)return;
    await sleep(50);
   }
   throw Error('Fresh concurrent submission did not wait for the active transaction');
  }
  const counts=async()=>{const [r]=await admin`select
   (select count(*)::integer from bito_portal_private.bid_receipts where account_id=${account.id}) as receipts,
   (select count(*)::integer from public.biedingen where object_id=${object} and bedrag=531234) as bids,
   (select count(*)::integer from bito_portal_private.interest_events where account_id=${account.id}) as events,
   (select count(*)::integer from bito_portal_private.interest_followups f join bito_portal_private.interest_events e on e.id=f.event_id where e.account_id=${account.id}) as followups`;return {...r};};
  assert.deepEqual(await counts(),{receipts:0,bids:0,events:0,followups:0});
  await start(first);const [a]=await action(cmd,first);assert.ok(a.result.bewijs);
  await start(second);const retry=settled(action(cmd,second));
  await blockedBy(bp,ap);await first.unsafe('commit');
  const same=await retry;assert.ifError(same.error);assert.equal(same.rows[0].result.bewijs,a.result.bewijs);
  await second.unsafe('commit');
  assert.deepEqual(await counts(),{receipts:1,bids:1,events:1,followups:1});
  await assert.rejects(action({...cmd,bod:{...cmd.bod,bedrag:531235}},first),/bid_request_conflict/);
  assert.deepEqual(await counts(),{receipts:1,bids:1,events:1,followups:1});
  console.log('PASS: fresh physical concurrent committed bid replay, one CRM bid, one receipt and one follow-up; changed payload denied');

  // Emergency stop must close external entrypoints and preserve evidence.
  const snapshot=async()=>{const [r]=await admin`select
   (select count(*)::integer from bito_portal_private.accounts) as accounts,
   (select count(*)::integer from bito_portal_private.terms_evidence) as evidence,
   (select count(*)::integer from bito_portal_private.onboarding_nda_evidence) as registration,
   (select count(*)::integer from bito_portal_private.bid_receipts) as receipts,
   (select count(*)::integer from public.biedingen) as bids,
   (select count(*)::integer from public.taken) as tasks,
   (select count(*)::integer from bito_portal_private.interest_events) as events,
   (select count(*)::integer from bito_portal_private.publication_versions) as versions`;return {...r};};
  const before=await snapshot();
  await admin`update bito_portal_private.settings set enabled=false where singleton`;
  assert.equal(await live(),false);assert.equal(await details(pub.id),null);
  assert.equal((await call('offer','runtime_v1_offer_page',[...identity,null,25])).length,0);
  assert.equal((await call('offer','runtime_v1_media',[...identity,pub.id,pub.rev,randomUUID()])).length,0);
  assert.equal((await call('offer','runtime_v1_brochure',[...identity,pub.id,pub.rev])).length,0);
  await assert.rejects(call('status','runtime_account_status',[issuer,'fresh-security-disabled-new']),{code:'42501'});
  await assert.rejects(receipts(),{code:'42501'});
  await assert.rejects(terms({actie:'lezen',soort:'object_nda',id:pub.id,revision:pub.rev}),{code:'42501'});
  await assert.rejects(action({...cmd,requestId:randomUUID()},first),/terms_not_available/);
  assert.equal(await one('mailPreview','preview_offer_mail_key',[...identity,'nieuw_aanbod',pub.id]),null);
  assert.deepEqual(await snapshot(),before);
  await admin`update bito_portal_private.settings set enabled=true where singleton`;
  assert.equal(await live(),true);assert.ok(await details(pub.id));
  assert.deepEqual(await receipts(),history);
  assert.equal((await action(cmd,first))[0].result.bewijs,a.result.bewijs);
  assert.deepEqual(await snapshot(),before);
  console.log('PASS: fresh physical kill switch, external entrypoint denial, retained history and explicit recovery');

  // A committed pause must win against an already waiting fresh bid.
  const publication=connection('publication');
  const holder=await publication.reserve();
  try{
   const [{pid:hp}]=await holder`select pg_backend_pid() as pid`;
   await start(holder);
   const pauseCmd={actie:'pauzeren',objectId:object,id:pub.id,expectedRevision:pub.rev};
   const [paused]=await call('publication','runtime_internal_publication',[actor,object,JSON.stringify(pauseCmd)],holder);
   assert.equal(paused.result.concept.status,'gepauzeerd');
   await start(second);
   const pending=settled(action({...cmd,requestId:randomUUID()},second));
   await blockedBy(bp,hp);await holder.unsafe('commit');
   const denied=await pending;assert.match(denied.error?.message??'',/terms_not_available/);
   await second.unsafe('rollback');
   assert.deepEqual(await counts(),{receipts:1,bids:1,events:1,followups:1});
   assert.equal(await details(pub.id),null);
   console.log('PASS: fresh physical committed pause rejects waiting bid without CRM side effects');
  }finally{await holder.unsafe('rollback').catch(()=>{});holder.release();}
  // Reuse the same actual physical ports, but begin acceptance with a new release.
  const paused=await workspace({actie:'lezen'});
  const reopened=await workspace({actie:'publiceren',id:pub.id,expectedRevision:paused.concept.revision,expectedConfigRevision:cfg.revision});
  assert.equal(reopened.concept.status,'gepubliceerd');
  await verifyFreshFunctionalAcceptance({admin,call,one,action:cmd=>action(cmd,first),terms,identity,actor,object,relation,accountId:account.id,pub:{id:pub.id,rev:reopened.concept.revision}});
  await verifyFreshCrmBrowser({admin,byRole,inventory,actor,object,relation,accountId:account.id,publication:{id:pub.id,rev:reopened.concept.revision}});
 }finally{
  await Promise.all([first,second].filter(Boolean).map(c=>c.unsafe('rollback').catch(()=>{})));
  first?.release();second?.release();
  await admin`update bito_portal_private.settings set enabled=false,external_issuer=null where singleton`;
 }
}
