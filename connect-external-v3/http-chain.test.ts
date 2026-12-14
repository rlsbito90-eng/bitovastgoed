// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {omitConditionTexts} from '../portal/sellerConditionPresentation';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {maakSellerDashboardTransportReview,SELLER_REVIEW_READ_SQL,SELLER_REVIEW_REQUEST_SQL,SELLER_REVIEW_PHOTO_SQL,SELLER_REVIEW_CONVERSATION_SQL,SELLER_REVIEW_MESSAGE_SQL,SELLER_REVIEW_INTAKE_LIST_SQL,SELLER_REVIEW_INTAKE_SUBMIT_SQL,SELLER_REVIEW_FILES_SQL,SELLER_REVIEW_UPLOAD_SQL} from '../src/lib/portal/server/sellerDashboardTransportReview';
import {maakSellerAdminTransportReview,SELLER_ADMIN_REVIEW_SQL} from '../src/lib/portal/server/sellerAdminTransportReview';
import {maakSellerIntakeFileClient,intakeFileList,type IntakeFileHeader} from '../portal/sellerIntakeFiles';
import {maakSellerIntakeClient,adminIntakes,ownIntakes,intakeReceipt,type IntakeDraft} from '../portal/sellerIntakeContract';
import {maakSellerConversationClient,conversationPage,conversationReceipt} from '../portal/sellerConversationContract';
import {maakSellerAccessRequestClient,maakSellerDashboardClient,maakSellerPhotoClient} from '../portal/sellerDashboardClient';
import {maakSellerAdminReviewClient,sellerAdminState,sellerSourceDirectory,sellerAdminResult,sellerInbox} from '../src/lib/portal/sellerAdminReviewContract';
const require=createRequire(import.meta.url);
const postgres=require('../portal-server/node_modules/postgres');
const allowed=process.env.BITO_SELLER_CHAIN_CI==='1';
const externalIssuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',internalIssuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1',origin='https://seller.example.invalid',crmOrigin='https://crm.example.invalid';
const actor='40000000-0000-4000-8000-000000000001',employee='40000000-0000-4000-8000-000000000002',a='50000000-0000-4000-8000-000000000004',b='50000000-0000-4000-8000-000000000005',c='50000000-0000-4000-8000-000000000006',sessionId='60000000-0000-4000-8000-000000000001';
const relation='10000000-0000-4000-8000-000000000001',contact='20000000-0000-4000-8000-000000000001',object='30000000-0000-4000-8000-000000000001';
async function expand(file:string):Promise<string>{
 const raw=await readFile(file,'utf8');let out='';
 for(const line of raw.split('\n')){if(line.startsWith('\\ir ')){out+=await expand(resolve(dirname(file),line.slice(4).trim()));continue}if(line.startsWith('\\set '))continue;out+=line+'\n'}return out;
}
describe.skipIf(!allowed)('disposable PostgreSQL HTTP chain',()=>{
 it('runs seller request, CRM review, scoped publication release, two sellers and revocation through actual clients and handlers',async()=>{
  if(process.env.CI!=='true'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='portal_ci'||!/^\d+$/.test(process.env.PGPORT??''))throw Error('Disposable localhost CI database required');
  const sql=postgres({host:process.env.PGHOST,port:Number(process.env.PGPORT),database:'portal_ci',username:process.env.PGUSER,password:process.env.PGPASSWORD,max:1,prepare:false});
  try{
   const before=await sql`select current_database() db,to_regclass('public.objecten') existing,to_regnamespace('seller_v3_review') review`;
   expect(before[0]).toMatchObject({db:'portal_ci',existing:null,review:null});
   const fixture=await expand(resolve('connect-external-v3/seller-access-fixture.sql'));
   const boundary=fixture.lastIndexOf('\nrollback;');if(boundary<0||!fixture.includes('PASS: verified request'))throw Error('Unexpected rehearsal fixture');
   // Same connection and same transaction as the independently tested SQL fixture.
   // No real credentials, provider calls or network transport.
   await sql.unsafe(fixture.slice(0,boundary)).simple();
   const scoped=(role:'seller_v3_ci_reader'|'seller_v3_ci_admin',statements:readonly string[])=>({query:async(statement:string,values:readonly unknown[])=>{
    if(!statements.includes(statement))throw Error('Unexpected SQL');
    await sql.unsafe('savepoint seller_http');
    try{await sql.unsafe('set local role '+role);const rows=await sql.unsafe(statement,[...values]);await sql.unsafe('reset role');await sql.unsafe('release savepoint seller_http');return {rows}}catch(e){await sql.unsafe('rollback to savepoint seller_http');await sql.unsafe('release savepoint seller_http');throw e}
   }});
   const verifyExternal=async(t:string)=>t==='a.b.c'?{issuer:externalIssuer,subject:a,emailVerified:true,sessionId}:t==='b.b.c'?{issuer:externalIssuer,subject:b,emailVerified:true,sessionId}:t==='c.c.c'?{issuer:externalIssuer,subject:c,emailVerified:true,sessionId}:null;
   const lookup=async(i:string,s:string)=>i===externalIssuer&&[a,b,c].includes(s)?{issuer:i,subject:s,emailVerified:true,email:s===a?'a@example.invalid':s===b?'b@example.invalid':'c@example.invalid'}:null;
   const seller=maakSellerDashboardTransportReview({enabled:true,origin,externalIssuer,internalIssuer,verify:verifyExternal,lookup,allowRequest:async()=>true,db:scoped('seller_v3_ci_reader',[SELLER_REVIEW_READ_SQL,SELLER_REVIEW_REQUEST_SQL,SELLER_REVIEW_PHOTO_SQL,SELLER_REVIEW_CONVERSATION_SQL,SELLER_REVIEW_MESSAGE_SQL,SELLER_REVIEW_INTAKE_LIST_SQL,SELLER_REVIEW_INTAKE_SUBMIT_SQL,SELLER_REVIEW_FILES_SQL,SELLER_REVIEW_UPLOAD_SQL])});
   const admin=maakSellerAdminTransportReview({enabled:true,origin:crmOrigin,externalIssuer,internalIssuer,verify:async t=>({issuer:internalIssuer,subject:t==='e.b.c'?employee:actor,emailVerified:true,sessionId}),lookup,isAdmin:async id=>id===actor,allowRequest:async()=>true,db:scoped('seller_v3_ci_admin',Object.values(SELLER_ADMIN_REVIEW_SQL))});
   const send=(handler:(r:Request)=>Promise<Response>,host:string)=>((path:string,init:RequestInit)=>{const headers=new Headers(init.headers);headers.set('Origin',host);return handler(new Request(host+path,{...init,headers}))}) as typeof fetch;
   const sellerSend=send(seller,origin),adminSend=send(admin,crmOrigin);
   const requestA=maakSellerAccessRequestClient(async()=> 'a.b.c',sellerSend),requestB=maakSellerAccessRequestClient(async()=> 'b.b.c',sellerSend);
   const readA=maakSellerDashboardClient(async()=> 'a.b.c',sellerSend),readB=maakSellerDashboardClient(async()=> 'b.b.c',sellerSend),manage=maakSellerAdminReviewClient(async()=> 'm.b.c',adminSend),staff=maakSellerAdminReviewClient(async()=> 'e.b.c',adminSend);
   // Verified account may submit before seller dashboard approval.
   const intakeA=maakSellerIntakeClient(async()=> 'a.b.c',sellerSend),intakeB=maakSellerIntakeClient(async()=> 'b.b.c',sellerSend);
   const data:IntakeDraft={titel:'Fictieve bedrijfsruimte',adres:'Nieuwe teststraat 2',postcode:'5678CD',plaats:'Testplaats',type:'bedrijfshallen',vraagprijs:485000,jaarhuur:null,oppervlakte:201,verhuur:'onbekend',rol:'eigenaar',portefeuille:false,transformatie:true,toelichting:'Fictief'};
   const command={actie:'aanmelden' as const,requestId:'92000000-0000-4000-8000-000000000001',gegevens:data,bevestigd:true as const};
   const submitted=intakeReceipt.parse(await intakeA(command));expect(await intakeA(command)).toEqual(submitted);
   expect(await manage({actie:'aanmeldingen_telling'})).toEqual({teBeoordelen:1});expect((await sql.unsafe("select user_id,source_id,metadata from public.notification_events where event_type='connect_seller_intake_due' and resolved_at is null"))).toEqual([{user_id:actor,source_id:submitted.id,metadata:{in_app_only:true}}]);
   await expect(intakeA({...command,gegevens:{...data,vraagprijs:500000}})).rejects.toThrow();
   expect(ownIntakes.parse(await intakeB({actie:'lezen'})).items).toEqual([]);
   await expect(staff({actie:'aanmeldingen'})).rejects.toThrow();
   const filesA=maakSellerIntakeFileClient(async()=> 'a.b.c',sellerSend),filesB=maakSellerIntakeFileClient(async()=> 'b.b.c',sellerSend);
   const meta:IntakeFileHeader={intakeId:submitted.id,requestId:'93000000-0000-4000-8000-000000000001',naam:'Fictieve huurrol.pdf',categorie:'huurlijst',mime:'application/pdf'};
   // Synthetic signature-only bytes; not a claim of malware scanning or PDF integrity.
   const blob=new Blob(['%PDF-1.7 synthetic CI quarantine'],{type:'application/pdf'});
   const fileReceipt=await filesA.upload(meta,blob);expect(await filesA.upload(meta,blob)).toEqual(fileReceipt);
   await expect(filesA.upload(meta,new Blob(['%PDF-1.7 changed CI quarantine'],{type:'application/pdf'}))).rejects.toThrow();
   await expect(filesA.upload({...meta,requestId:'93000000-0000-4000-8000-000000000002'},new Blob(['not a PDF even if declared'],{type:'application/pdf'}))).rejects.toThrow();
   await expect(filesB.list(submitted.id)).rejects.toThrow();await expect(filesB.upload(meta,blob)).rejects.toThrow();
   const fileList=intakeFileList.parse(await filesA.list(submitted.id));expect(fileList.items).toHaveLength(1);expect(fileList.items[0]).toMatchObject({naam:meta.naam,categorie:'huurlijst',status:'in_quarantaine',bytes:blob.size});
   expect(await manage({actie:'aanmelding_bestanden',intakeId:submitted.id})).toEqual(fileList);
   await expect(staff({actie:'aanmelding_bestanden',intakeId:submitted.id})).rejects.toThrow();
   expect((await sql.unsafe("select has_table_privilege('seller_v3_ci_reader','seller_v3_review.intake_files','SELECT') reader,has_table_privilege('seller_v3_ci_admin','seller_v3_review.intake_files','SELECT') admin"))[0]).toEqual({reader:false,admin:false});
   expect(JSON.stringify(fileList)).not.toContain('synthetic CI quarantine');
   const queue=adminIntakes.parse(await manage({actie:'aanmeldingen'}));expect(queue.items[0]).toMatchObject({id:submitted.id,relaties:[{relatieId:relation,contactId:contact}],objecten:[]});
   const process={actie:'aanmelding_verwerken' as const,intakeId:submitted.id,subject:a,relatieId:relation,contactId:contact,objectId:null,gecontroleerd:true as const};
   await expect(manage({...process,subject:b})).rejects.toThrow();
   const created=sellerAdminResult.parse(await manage(process)).id!;expect(sellerAdminResult.parse(await manage(process)).id).toBe(created);
   expect(await manage({actie:'aanmeldingen_telling'})).toEqual({teBeoordelen:0});expect((await sql.unsafe("select count(*)::int n from public.notification_events where event_type='connect_seller_intake_due' and resolved_at is null"))[0].n).toBe(0);
   await expect(filesA.upload({...meta,requestId:'93000000-0000-4000-8000-000000000003'},blob)).rejects.toThrow();expect(await filesA.list(submitted.id)).toEqual(fileList);
   const newRow=(await sql.unsafe('select status,intern_vertrouwelijk,anoniem,aanbieder_relatie_id,eigenaar_relatie_id,verhuurstatus,huurinkomsten from public.objecten where id=$1::uuid',[created]))[0];
   expect(newRow).toMatchObject({status:'te_beoordelen',intern_vertrouwelijk:true,anoniem:true,aanbieder_relatie_id:relation,eigenaar_relatie_id:null,verhuurstatus:null,huurinkomsten:null});
   const dupe=intakeReceipt.parse(await intakeA({...command,requestId:'92000000-0000-4000-8000-000000000002',gegevens:{...data,adres:'Teststraat 1a',postcode:'1234AB'}}));
   expect(adminIntakes.parse(await manage({actie:'aanmeldingen'})).items.find(i=>i.id===dupe.id)?.objecten).toMatchObject([{id:object,archief:false}]);
   await expect(manage({...process,intakeId:dupe.id})).rejects.toThrow();
   expect(sellerAdminResult.parse(await manage({...process,intakeId:dupe.id,objectId:object})).id).toBe(object);
   expect((await sql.unsafe("select count(*)::int n from bito_portal_private.publications where object_id=$1::uuid",[created]))[0].n).toBe(0);
   expect(ownIntakes.parse(await intakeA({actie:'lezen'})).items.every(i=>i.status==='verwerkt'&&!('objectId' in i))).toBe(true);
   const intakeC=maakSellerIntakeClient(async()=> 'c.c.c',sellerSend);
   const fresh=intakeReceipt.parse(await intakeC({...command,requestId:'92000000-0000-4000-8000-000000000003',gegevens:{...data,adres:'Andere testweg 3',postcode:'6789EF',contactgegevens:{naam:'Fictieve nieuwe persoon',bedrijf:'Fictieve nieuwe onderneming',telefoon:null}}}));
   const freshRow=adminIntakes.parse(await manage({actie:'aanmeldingen'})).items.find(i=>i.id===fresh.id);expect(freshRow?.nieuweRelatieMogelijk).toBe(true);
   const newRelationCommand={actie:'aanmelding_nieuwe_relatie' as const,intakeId:fresh.id,subject:c,objectId:null,gecontroleerd:true as const};
   await expect(staff(newRelationCommand)).rejects.toThrow();
   const freshObject=sellerAdminResult.parse(await manage(newRelationCommand)).id;expect(sellerAdminResult.parse(await manage(newRelationCommand)).id).toBe(freshObject);
   expect((await sql.unsafe("select count(*)::int n from public.relaties where email='c@example.invalid'"))[0].n).toBe(1);
   expect((await sql.unsafe("select count(*)::int n from public.relatie_contactpersonen where email='c@example.invalid' and is_primair"))[0].n).toBe(1);
   const duplicateContact=intakeReceipt.parse(await intakeC({...command,requestId:'92000000-0000-4000-8000-000000000004',gegevens:{...data,adres:'Nog een testweg 4',contactgegevens:{naam:'Fictieve nieuwe persoon',bedrijf:'Fictieve nieuwe onderneming',telefoon:null}}}));
   expect(adminIntakes.parse(await manage({actie:'aanmeldingen'})).items.find(i=>i.id===duplicateContact.id)?.nieuweRelatieMogelijk).toBe(false);
   await expect(manage({...newRelationCommand,intakeId:duplicateContact.id})).rejects.toThrow();await manage({actie:'aanmelding_afwijzen',intakeId:duplicateContact.id});
   await expect(readA()).rejects.toThrow();expect(await requestA()).toBe(true);expect(await requestB()).toBe(true);
   await expect(staff({actie:'bronnen'})).rejects.toThrow();
   const directory=sellerSourceDirectory.parse(await manage({actie:'bronnen'}));
   expect(directory.applicants.find(x=>x.id===a)?.relaties[0]?.contacts[0]?.id).toBe(contact);
   const approval=sellerAdminResult.parse(await manage({actie:'goedkeuren',subject:a,relatieId:relation,contactId:contact,bevoegdheidGecontroleerd:true}));
   const account=approval.id!;expect(account).toBeTruthy();expect(await readA()).toEqual({items:[]});
   const source=sellerSourceDirectory.parse(await manage({actie:'bronnen'})).releaseChoices.find(x=>x.accountId===account&&x.id===object)!;
   expect(source.projectie.biedingen).toHaveLength(1);expect(source.projectie.biedingen[0].details).toMatchObject({financiering:'ja',dd:'geen',geldigTot:'2027-01-15',geldigTotTijd:'17:00',levering:'2027-04-01',prijsconditie:'k.k.'});
   await expect(manage({actie:'vrijgeven',accountId:account,objectId:object,expectedRevision:1,projectie:{...source.projectie,biedingen:source.projectie.biedingen.map(b=>({...b,details:{...b.details!,financiering:'geen'}}))},gecontroleerd:true})).rejects.toThrow();
   await expect(manage({actie:'vrijgeven',accountId:account,objectId:object,expectedRevision:1,projectie:{...source.projectie,interesse:99},gecontroleerd:true})).rejects.toThrow();
   expect(source.projectie.biedingen[0].details?.aanvullendeVoorwaarden?.[0]).toMatchObject({type:'overig',toelichting:'75% voorverkoop'});
   await expect(manage({actie:'vrijgeven',accountId:account,objectId:object,expectedRevision:1,projectie:source.projectie,gecontroleerd:true})).rejects.toThrow();
   const safe=omitConditionTexts(source.projectie);
   await expect(manage({actie:'vrijgeven',accountId:account,objectId:object,expectedRevision:1,projectie:{...safe,biedingen:safe.biedingen.map(b=>({...b,details:{...b.details!,aanvullendeVoorwaarden:b.details!.aanvullendeVoorwaarden!.map(c=>({...c,toelichting:'Manipulated text'}))}}))},toelichtingenDelen:true,gecontroleerd:true})).rejects.toThrow();
   const release=sellerAdminResult.parse(await manage({actie:'vrijgeven',accountId:account,objectId:object,expectedRevision:1,projectie:safe,gecontroleerd:true})).id!;
   const dashboard=await readA();expect(dashboard.items).toHaveLength(1);expect(dashboard.items[0].titel).toBe('Bron A');expect(JSON.stringify(dashboard)).not.toContain('DO NOT SHARE');await expect(readB()).rejects.toThrow();
   expect(dashboard.items[0].biedingen[0].details?.aanvullendeVoorwaarden?.[0]?.toelichting).toBeNull();expect(dashboard.items[0].biedingen[0].details?.waarborgsom?.percentage).toBe(10);expect(JSON.stringify(dashboard)).not.toContain('75% voorverkoop');
   const photo=dashboard.items[0].fotos?.[0];expect(photo).toBeTruthy();expect(dashboard.items[0].fotos).toHaveLength(1);
   const getA=maakSellerPhotoClient(async()=> 'a.b.c',sellerSend),getB=maakSellerPhotoClient(async()=> 'b.b.c',sellerSend),signal=new AbortController().signal;
   expect((await getA(release,photo!,signal)).size).toBe(photo!.bytes);
   await expect(getB(release,photo!,signal)).rejects.toThrow();
   await expect(getA(release,{...photo!,id:'73000000-0000-4000-8000-000000000002'},signal)).rejects.toThrow();
   await expect(getA(release,{...photo!,id:'73000000-0000-4000-8000-000000000003'},signal)).rejects.toThrow();
   await sql.unsafe("update bito_portal_private.prepared_media set source_current=false where id='72000000-0000-4000-8000-000000000001'");
   expect((await readA()).items[0].fotos).toEqual([]);await expect(getA(release,photo!,signal)).rejects.toThrow();
   await sql.unsafe("update bito_portal_private.prepared_media set source_current=true where id='72000000-0000-4000-8000-000000000001'");
   await sql.unsafe("update bito_portal_private.seller_permissions set allow_images=false");
   expect((await readA()).items[0].fotos).toEqual([]);await expect(getA(release,photo!,signal)).rejects.toThrow();
   await sql.unsafe("update bito_portal_private.seller_permissions set allow_images=true");
   await expect(staff({actie:'melding_toewijzen',accountId:account,releaseId:release,aanMij:true})).rejects.toThrow();
   // First seller message must notify the sole administrator with no per-dossier assignment.
   expect((await sql.unsafe('select count(*)::int n from seller_v3_review.notification_recipients'))[0].n).toBe(0);
   const talkA=maakSellerConversationClient(async()=> 'a.b.c',sellerSend),talkB=maakSellerConversationClient(async()=> 'b.b.c',sellerSend);
   const msg={actie:'versturen' as const,releaseId:release,requestId:'91000000-0000-4000-8000-000000000001',tekst:'Wanneer verwachten jullie een volgende bezichtiging?'};
   expect(conversationPage.parse(await talkA({actie:'lezen',releaseId:release})).items).toEqual([]);
   expect(sellerInbox.parse(await manage({actie:'inbox',alleenReactieNodig:false})).items).toEqual([]);
   const receipt=conversationReceipt.parse(await talkA(msg));expect(await talkA(msg)).toEqual(receipt);
   const alerts=await sql.unsafe("select * from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null");expect(alerts).toHaveLength(1);expect(alerts[0]).toMatchObject({user_id:actor,source_id:release,metadata:{in_app_only:true}});expect(alerts[0].body).not.toContain(msg.tekst);await sql.unsafe('update public.notification_events set read_at=now(),dismissed_at=now() where id=$1::uuid',[alerts[0].id]);
   await expect(talkA({...msg,tekst:'Changed'})).rejects.toThrow();await expect(talkB({actie:'lezen',releaseId:release})).rejects.toThrow();await expect(talkB(msg)).rejects.toThrow();
   expect(conversationPage.parse(await manage({actie:'gesprek_lezen',accountId:account,releaseId:release})).items[0].tekst).toBe(msg.tekst);
   const inbox=sellerInbox.parse(await manage({actie:'inbox',alleenReactieNodig:true}));expect(inbox.items).toHaveLength(1);expect(inbox.items[0]).toMatchObject({accountId:account,releaseId:release,reactieNodig:true,meldingToewijzing:'aan_mij',meldingRoute:'automatisch',meldingTeam:false,laatsteBericht:{richting:'verkoper',samenvatting:msg.tekst}});await expect(staff({actie:'inbox',alleenReactieNodig:false})).rejects.toThrow();
   await expect(staff({actie:'bericht_beantwoorden',accountId:account,releaseId:release,requestId:msg.requestId,tekst:'Onbevoegd'})).rejects.toThrow();
   await manage({actie:'bericht_beantwoorden',accountId:account,releaseId:release,requestId:msg.requestId,tekst:'Wij stemmen een moment af.'});
   expect(conversationPage.parse(await talkA({actie:'lezen',releaseId:release})).items.map(m=>m.richting)).toEqual(['verkoper','bito']);
   expect((await sql.unsafe("select count(*)::int n from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].n).toBe(0);
   expect(sellerInbox.parse(await manage({actie:'inbox',alleenReactieNodig:true})).items).toEqual([]);expect(sellerInbox.parse(await manage({actie:'inbox',alleenReactieNodig:false})).items[0].reactieNodig).toBe(false);
   const state=sellerAdminState.parse(await manage({actie:'lezen'}));expect(state.accounts.find(x=>x.id===account)?.releases[0]?.actief).toBe(true);
   const update=sellerAdminResult.parse(await manage({actie:'update_delen',accountId:account,releaseId:release,titel:'Marktbenadering',tekst:'Wij hebben de propositie besproken met geselecteerde partijen.',gecontroleerd:true})).id!;
   expect((await readA()).items[0].updates?.[0]).toMatchObject({id:update,titel:'Marktbenadering'});
   await expect(readB()).rejects.toThrow();
   await expect(staff({actie:'update_delen',accountId:account,releaseId:release,titel:'Onbevoegd',tekst:'Mag niet',gecontroleerd:true})).rejects.toThrow();
   await manage({actie:'update_intrekken',accountId:account,releaseId:release,updateId:update});expect((await readA()).items[0].updates).toEqual([]);
   await talkA({...msg,requestId:'91000000-0000-4000-8000-000000000002',tekst:'Nieuwe vraag'});expect((await sql.unsafe("select count(*)::int n from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].n).toBe(1);
   // When a second admin joins, the established primary remains default.
   await sql.unsafe("insert into public.user_roles(user_id,role) values($1::uuid,'admin')",[employee]);
   await sql.unsafe('select seller_v3_review.reconcile_message_notifications()');
   expect((await sql.unsafe("select user_id from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].user_id).toBe(actor);
   // Test optional override using the restricted SQL admin function; HTTP employee gate remains closed.
   await sql.unsafe('set local role seller_v3_ci_admin');
   await sql.unsafe('select seller_v3_review.assign_notification($1::uuid,$2::uuid,$3::uuid,true)',[employee,account,release]);
   await sql.unsafe('reset role');
   expect((await sql.unsafe("select user_id from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].user_id).toBe(employee);
   await expect(manage({actie:'melding_toewijzen',accountId:account,releaseId:release,aanMij:true})).rejects.toThrow();
   // An override can be removed only by its owner: automatically fall back to primary.
   await sql.unsafe('set local role seller_v3_ci_admin');
   await sql.unsafe('select seller_v3_review.assign_notification($1::uuid,$2::uuid,$3::uuid,false)',[employee,account,release]);
   await sql.unsafe('reset role');
   expect((await sql.unsafe("select user_id from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].user_id).toBe(actor);
   await sql.unsafe("delete from public.user_roles where user_id=$1::uuid and role='admin'",[employee]);
   await manage({actie:'melding_toewijzen',accountId:account,releaseId:release,aanMij:false});expect((await sql.unsafe("select count(*)::int n from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].n).toBe(1);
   await manage({actie:'intrekken',accountId:account,releaseId:release});expect((await sql.unsafe("select count(*)::int n from public.notification_events where event_type='connect_seller_reply_due' and resolved_at is null"))[0].n).toBe(0);expect(await readA()).toEqual({items:[]});await expect(getA(release,photo!,signal)).rejects.toThrow();await expect(talkA({actie:'lezen',releaseId:release})).rejects.toThrow();await expect(talkA(msg)).rejects.toThrow();expect(sellerInbox.parse(await manage({actie:'inbox',alleenReactieNodig:false})).items).toEqual([]);
   await manage({actie:'opschorten',accountId:account,expectedRevision:1});await expect(readA()).rejects.toThrow();
   console.log('PASS actual HTTP clients + admin/seller handlers + execute-only PostgreSQL: request, release, isolation, revocation');
  }finally{await sql.unsafe('rollback');const after=await sql`select to_regnamespace('seller_v3_review') review,to_regclass('public.objecten') objects`;expect(after[0]).toEqual({review:null,objects:null});await sql.end()}
 },30000);
});
