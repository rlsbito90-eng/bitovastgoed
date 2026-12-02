import assert from 'node:assert/strict';

// Local synthetic acceptance, using already verified separate physical logins.
// No provider calls, messages, live CRM or externally visible publication.
export async function verifyFreshFunctionalAcceptance({admin,call,one,action,terms,identity,actor,object,relation,accountId,pub}){
 const target={id:pub.id,revision:pub.rev};
 const result=async cmd=>(await action(cmd))[0].result;
 const doc=await terms({actie:'lezen',soort:'object_nda',...target});
 if(doc.status==='akkoord_verplicht'){
  const accepted=await terms({actie:'bevestigen',soort:'object_nda',...target,versie:doc.versie,hash:doc.hash,bevoegd:true,akkoord:true});
  assert.ok(accepted.bewijs);
 }else assert.equal(doc.status,'geaccepteerd');
 const visible=await call('offer','runtime_v1_offer_page',[...identity,null,25]);
 assert.ok(visible.some(r=>r.item.id===pub.id&&r.item.revision===pub.rev));
 const interest=await result({actie:'interesse',...target});
 assert.ok(interest.bewijs);
 assert.equal((await result({actie:'interesse',...target})).bewijs,interest.bewijs);
 const fee=await terms({actie:'lezen',soort:'buyer_fee',...target});
 if(fee.status==='akkoord_verplicht'){
  assert.equal((await result({actie:'bod_status',...target})).status,'fee_verplicht');
  assert.ok((await terms({actie:'bevestigen',soort:'buyer_fee',...target,versie:fee.versie,hash:fee.hash,bevoegd:true,akkoord:true})).bewijs);
 }else assert.equal(fee.status,'geaccepteerd');
 const window=await result({actie:'bezichtiging_status',...target});
 assert.equal(window.status,'toegestaan');
 const day=new Date(window.venster.vanaf+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+1);
 const moments=[{datum:window.venster.vanaf,tijd:'09:30'},{datum:window.venster.vanaf,tijd:'14:00'},{datum:day.toISOString().slice(0,10),tijd:'11:00'}];
 const cmd={actie:'bezichtiging',...target,momenten:moments,voorkeur:'Synthetic two-day viewing'};
 const viewing=await result(cmd);
 assert.ok(viewing.bewijs);assert.deepEqual(viewing.momenten,moments);
 assert.equal((await result(cmd)).bewijs,viewing.bewijs);
 const followup=cmd=>one('followup','runtime_interest_followups',[actor,JSON.stringify({objectId:object,relatieId:relation,...cmd})]);
 const crm=await followup({actie:'interesse_historie',cursor:null});
 const visit=crm.items.find(x=>x.eventId===viewing.bewijs),lead=crm.items.find(x=>x.eventId===interest.bewijs);
 assert.ok(visit?.taakId&&lead?.taakId);
 assert.equal(visit.candidateId,lead.candidateId);assert.equal(visit.taakId,lead.taakId);
 assert.deepEqual(visit.momenten,moments);
 assert.equal(visit.voorkeur,cmd.voorkeur);
 const updated=await followup({actie:'voortgang_delen',eventId:visit.eventId,verwachteVersie:visit.voortgangVersie,status:'contact_volgt'});
 assert.equal(updated.items.find(x=>x.eventId===visit.eventId).gedeeldeStatus,'contact_volgt');
 const activities=await result({actie:'activiteiten',cursor:null,type:'bezichtiging'});
 assert.equal(activities.items.length,1);
 assert.equal(activities.items[0].status,'contact_volgt');assert.deepEqual(activities.items[0].momenten,moments);
 assert.equal(activities.items[0].referentie,viewing.bewijs);
 const [audit]=await admin`select count(*)::integer as events,count(distinct e.candidate_id)::integer as candidates,count(distinct f.task_id)::integer as tasks from bito_portal_private.interest_events e join bito_portal_private.interest_followups f on f.event_id=e.id where e.account_id=${accountId} and e.revision=${pub.rev} and e.publication_id=${pub.id}`;
 assert.deepEqual({...audit},{events:2,candidates:1,tasks:1});
 console.log('PASS: fresh functional republication, investor NDA/fee, multi-day viewing, idempotent interest and CRM follow-up with shared progress');
 const prefs=cmd=>one('preferences','runtime_offer_email_preferences',[...identity,JSON.stringify(cmd)]);
 const preview=(kind,id)=>one('mailPreview','preview_offer_mail_key',[...identity,kind,id]);
 const before=await prefs({actie:'lezen'});
 assert.equal(before.nieuwAanbod,false);assert.equal(before.weekoverzicht,false);
 assert.equal(await preview('nieuw_aanbod',pub.id),null);
 const saved=await prefs({actie:'opslaan',accountRevision:before.accountRevision,version:before.version,nieuwAanbod:true,weekoverzicht:true});
 assert.equal(saved.version,before.version+1);
 const key=await preview('nieuw_aanbod',pub.id);
 assert.ok(key);assert.equal(await preview('nieuw_aanbod',pub.id),key);
 assert.ok(await preview('weekoverzicht',null));
 const stopped=await prefs({actie:'opslaan',accountRevision:saved.accountRevision,version:saved.version,nieuwAanbod:false,weekoverzicht:false});
 assert.equal(stopped.version,saved.version+1);
 assert.equal(await preview('nieuw_aanbod',pub.id),null);assert.equal(await preview('weekoverzicht',null),null);
 const [delivery]=await admin`select count(*)::integer as n from public.notification_deliveries`;
 assert.equal(delivery.n,0);
 console.log('PASS: fresh functional explicit email opt-in, stable preview, opt-out and no delivery');
}
