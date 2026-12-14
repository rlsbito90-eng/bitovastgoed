import {useState,useRef} from 'react';
import SellerDashboard from '../portal/SellerDashboard';
import SellerIntake from '../portal/SellerIntake';
import {maakSellerIntakeFileClient,intakeFileHeader,intakeFileSignature,type IntakeFileList} from '../portal/sellerIntakeFiles';
import {maakSellerIntakeClient,intakeCommand,type adminIntakeRow} from '../portal/sellerIntakeContract';
import {maakSellerConversationClient,conversationCommand,type ConversationPage} from '../portal/sellerConversationContract';
import {maakSellerAccessRequestClient,maakSellerDashboardClient} from '../portal/sellerDashboardClient';
import SellerAccountManagementReview from '../src/components/portal/SellerAccountManagementReview';
import {maakSellerAdminReviewClient,sellerAdminCommand,type SellerAdminState,type SellerSourceDirectory,type SellerReleaseProjection} from '../src/lib/portal/sellerAdminReviewContract';
import './seller-journey-demo.css';
const id=(n:number)=>'de000000-0000-4000-8000-'+String(n).padStart(12,'0');
const A=id(9001),B=id(9002),relA=id(9003),relB=id(9004),contactA=id(9005),contactB=id(9006),accountA=id(9007),accountB=id(9008),objectA=id(9009),objectB=id(9010);
const pA:SellerReleaseProjection={titel:'V3 fictief bedrijfsgebouw A',regio:'Brabant',vraagprijs:1250000,status:'in_onderhandeling',interesse:4,bezichtigingen:2,biedingen:[{referentie:'B-1',bedrag:1180000,status:'indicatief'}],documenten:[]};
const pB:SellerReleaseProjection={titel:'V3 fictief woongebouw B',regio:'Randstad',vraagprijs:1850000,status:'gepubliceerd',interesse:1,bezichtigingen:0,biedingen:[],documenten:[]};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
function makeDemo(){
 let requested=false,serial=9100;
 const accounts:SellerAdminState['accounts']=[{id:accountB,relatieId:relB,contactId:contactB,email:'verkoper-b@example.invalid',status:'approved',revision:1,releases:[{id:id(9011),objectId:objectB,actief:true,titel:pB.titel}]}];
 const snapshots=new Map([[id(9011),pB]]);
 const intakes:ReturnType<typeof adminIntakeRow.parse>[]=[];const intakeRequests=new Map<string,string>();const intakeFiles=new Map<string,IntakeFileList['items']>();const fileRequests=new Map<string,string>();const assigned=new Set<string>();
 const messages=new Map<string,ConversationPage['items']>();const receipts=new Map<string,{id:string;tekst:string}>();
 const conversation=(release:string,direction:'verkoper'|'bito',requestId?:string,tekst?:string)=>{const items=messages.get(release)??[];if(!requestId||tekst===undefined)return json({items});const key=release+direction+requestId,existing=receipts.get(key);if(existing)return existing.tekst===tekst?json({ok:true,id:existing.id}):json({ok:false},409);if(items.length>=100)return json({ok:false},409);const m={id:id(serial++),richting:direction,tekst,datum:new Date().toISOString()};messages.set(release,[...items,m]);receipts.set(key,{id:m.id,tekst});return json({ok:true,id:m.id})};
 const directory=():SellerSourceDirectory=>({applicants:requested&&!accounts.some(a=>a.id===accountA)?[{id:A,label:'verkoper-a@example.invalid',relaties:[{id:relA,label:'Fictieve relatie A',contacts:[{id:contactA,label:'Fictief contact A'}]}]}]:[],releaseChoices:accounts.filter(a=>a.status==='approved').map(a=>a.id===accountA?{id:objectA,accountId:a.id,label:pA.titel,projectie:pA}:{id:objectB,accountId:a.id,label:pB.titel,projectie:pB})});
 const send=async(path:string,init:RequestInit)=>{
  if(init.signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(init.method!=='POST')return json({ok:false},405);
  const token=new Headers(init.headers).get('Authorization');
  if(path==='/api/verkoper/toegang-aanvragen'&&token==='Bearer demo.a.seller'){requested=true;return json({ok:true})}
  if(path.startsWith('/api/verkoper/objectaanmelding/bestanden?')){
   const sub=token==='Bearer demo.a.seller'?A:token==='Bearer demo.b.seller'?B:null;const iid=new URL(path,'https://demo.invalid').searchParams.get('intakeId');const i=intakes.find(x=>x.id===iid&&x.subject===sub);
   if(!i||!sub||accounts.some(a=>a.id===(sub===A?accountA:accountB)&&a.status!=='approved'))return json({ok:false},403);
   const items=intakeFiles.get(i.id)??[];if(init.body==null)return json({items});
   if(i.status!=='ontvangen'||!(init.body instanceof Blob)||items.length>=10)return json({ok:false},409);const h=new Headers(init.headers);
   const m=intakeFileHeader.parse({intakeId:i.id,requestId:h.get('X-Upload-Request'),naam:decodeURIComponent(h.get('X-Upload-Name')??''),categorie:h.get('X-Upload-Category'),mime:h.get('Content-Type')});
   if(!intakeFileSignature(m.mime,new Uint8Array(await init.body.arrayBuffer())))return json({ok:false},400);
   const key=i.id+m.requestId,old=fileRequests.get(key);if(old)return json({ok:true,id:old});const fid=id(serial++);
   intakeFiles.set(i.id,[...items,{id:fid,naam:m.naam,categorie:m.categorie,mime:m.mime,bytes:init.body.size,datum:new Date().toISOString(),status:'in_quarantaine'}]);fileRequests.set(key,fid);return json({ok:true,id:fid});
  }
  if(path==='/api/verkoper/objectaanmelding'){
   const sub=token==='Bearer demo.a.seller'?A:token==='Bearer demo.b.seller'?B:null;if(!sub||accounts.some(a=>a.id===(sub===A?accountA:accountB)&&a.status!=='approved'))return json({ok:false},403);
   const cmd=intakeCommand.parse(JSON.parse(String(init.body)));if(cmd.actie==='lezen')return json({items:intakes.filter(i=>i.subject===sub).map(i=>({id:i.id,titel:i.gegevens.titel,status:i.status,datum:i.datum})),meer:false});
   const key=sub+cmd.requestId,old=intakeRequests.get(key);if(old){const i=intakes.find(x=>x.id===old);return JSON.stringify(i?.gegevens)===JSON.stringify(cmd.gegevens)?json({ok:true,id:old}):json({ok:false},409)}
   const intakeId=id(serial++),rel=sub===A?relA:relB,ct=sub===A?contactA:contactB;
   intakes.unshift({id:intakeId,subject:sub,email:sub===A?'verkoper-a@example.invalid':'verkoper-b@example.invalid',gegevens:cmd.gegevens,status:'ontvangen',datum:new Date().toISOString(),relaties:[{relatieId:rel,contactId:ct,relatie:'Fictieve relatie '+(sub===A?'A':'B'),contact:'Fictief contact '+(sub===A?'A':'B')}],objecten:[],meerMatches:false,objectId:null});intakeRequests.set(key,intakeId);return json({ok:true,id:intakeId});
  }
  if(path==='/api/verkoper/berichten'){const cmd=conversationCommand.parse(JSON.parse(String(init.body)));const a=accounts.find(a=>a.id===(token==='Bearer demo.a.seller'?accountA:token==='Bearer demo.b.seller'?accountB:'none')&&a.status==='approved');if(!a?.releases.some(r=>r.id===cmd.releaseId&&r.actief))return json({ok:false},403);return cmd.actie==='lezen'?conversation(cmd.releaseId,'verkoper'):conversation(cmd.releaseId,'verkoper',cmd.requestId,cmd.tekst)}
  if(path==='/api/verkoper/dashboard'){
   const account=accounts.find(a=>a.id===(token==='Bearer demo.a.seller'?accountA:token==='Bearer demo.b.seller'?accountB:'none')&&a.status==='approved');
   if(!account)return json({ok:false},403);
   return json({items:account.releases.filter(r=>r.actief).map(r=>({...snapshots.get(r.id),id:r.id,updates:r.updates?.filter(u=>u.actief).map(({actief,...u})=>u)??[]}))});
  }
  if(path!=='/api/internal/connect/verkopers-review'||token!=='Bearer demo.admin.crm')return json({ok:false},403);
  const cmd=sellerAdminCommand.parse(JSON.parse(String(init.body)));
  if(cmd.actie==='lezen')return json({accounts});
  if(cmd.actie==='bronnen')return json(directory());
  if(cmd.actie==='aanmelding_bestand_overnemen')return json({ok:false},409); // No fabricated scanner result in demo.
  if(cmd.actie==='aanmelding_bestanden')return intakes.some(i=>i.id===cmd.intakeId)?json({items:intakeFiles.get(cmd.intakeId)??[]}):json({ok:false},404);
  if(cmd.actie==='aanmeldingen_telling')return json({teBeoordelen:intakes.filter(i=>i.status==='ontvangen').length});
  if(cmd.actie==='aanmeldingen')return json({items:intakes,meer:false});
  if(cmd.actie==='aanmelding_nieuwe_relatie')return json({ok:false},409);
  if(cmd.actie==='aanmelding_verwerken'||cmd.actie==='aanmelding_afwijzen'){const i=intakes.find(x=>x.id===cmd.intakeId&&x.status==='ontvangen');if(!i)return json({ok:false},409);if(cmd.actie==='aanmelding_afwijzen'){i.status='afgewezen';return json({ok:true})}if(i.subject!==cmd.subject||!i.relaties.some(r=>r.relatieId===cmd.relatieId&&r.contactId===cmd.contactId)||cmd.objectId!==null)return json({ok:false},409);i.status='verwerkt';i.objectId=id(serial++);return json({ok:true,id:i.objectId})}

  if(cmd.actie==='inbox'){const items=accounts.filter(a=>a.status==='approved').flatMap(a=>a.releases.filter(r=>r.actief).flatMap(r=>{const m=messages.get(r.id)?.at(-1);return m&&(!cmd.alleenReactieNodig||m.richting==='verkoper')?[{accountId:a.id,releaseId:r.id,objectId:r.objectId,titel:r.titel,email:a.email,laatsteBericht:{id:m.id,richting:m.richting,samenvatting:m.tekst.slice(0,180),datum:m.datum},reactieNodig:m.richting==='verkoper',meldingToewijzing:'aan_mij',meldingRoute:'automatisch',meldingTeam:false}]:[]})).sort((a,b)=>b.laatsteBericht.datum.localeCompare(a.laatsteBericht.datum));return json({items:items.slice(0,100),meer:items.length>100})}
  if(cmd.actie==='goedkeuren'){
   if(!requested||cmd.subject!==A||cmd.relatieId!==relA||cmd.contactId!==contactA||accounts.some(a=>a.id===accountA))return json({ok:false},409);
   accounts.push({id:accountA,relatieId:relA,contactId:contactA,email:'verkoper-a@example.invalid',status:'approved',revision:1,releases:[]});requested=false;return json({ok:true,id:accountA});
  }
  const account=accounts.find(a=>a.id===cmd.accountId);
  if(!account||account.status!=='approved')return json({ok:false},403);
  if(cmd.actie==='melding_toewijzen'){if(!account.releases.some(r=>r.id===cmd.releaseId&&r.actief))return json({ok:false},403);if(cmd.aanMij)assigned.add(cmd.releaseId);else assigned.delete(cmd.releaseId);return json({ok:true})}
  if(cmd.actie==='gesprek_lezen'||cmd.actie==='bericht_beantwoorden'){if(!account.releases.some(r=>r.id===cmd.releaseId&&r.actief))return json({ok:false},403);return cmd.actie==='gesprek_lezen'?conversation(cmd.releaseId,'bito'):conversation(cmd.releaseId,'bito',cmd.requestId,cmd.tekst)}
  if(cmd.actie==='update_delen'){const r=account.releases.find(r=>r.id===cmd.releaseId&&r.actief);if(!r)return json({ok:false},409);const update={id:id(serial++),titel:cmd.titel,tekst:cmd.tekst,datum:new Date().toISOString(),actief:true};r.updates=[update,...(r.updates??[])];return json({ok:true,id:update.id})}
  if(cmd.actie==='update_intrekken'){const r=account.releases.find(r=>r.id===cmd.releaseId);const u=r?.updates?.find(u=>u.id===cmd.updateId&&u.actief);if(!u)return json({ok:false},409);u.actief=false;return json({ok:true})}
  if(cmd.actie==='intrekken'){const r=account.releases.find(r=>r.id===cmd.releaseId&&r.actief);if(!r)return json({ok:false},409);r.actief=false;return json({ok:true})}
  if(cmd.expectedRevision!==account.revision)return json({ok:false},409);
  if(cmd.actie==='vrijgeven'){
   const source=directory().releaseChoices.find(x=>x.accountId===account.id&&x.id===cmd.objectId);
   if(!source||JSON.stringify(source.projectie)!==JSON.stringify(cmd.projectie)||account.releases.some(r=>r.objectId===cmd.objectId&&r.actief))return json({ok:false},409);
   const release=id(serial++);snapshots.set(release,source.projectie);account.releases.push({id:release,objectId:cmd.objectId,actief:true,titel:source.projectie.titel});return json({ok:true,id:release});
  }
  account.status=cmd.actie==='opschorten'?'suspended':'revoked';account.revision++;account.releases.forEach(r=>r.actief=false);return json({ok:true});
 };
 return {filesA:maakSellerIntakeFileClient(async()=> 'demo.a.seller',send as typeof fetch),filesB:maakSellerIntakeFileClient(async()=> 'demo.b.seller',send as typeof fetch),intakeA:maakSellerIntakeClient(async()=> 'demo.a.seller',send as typeof fetch),intakeB:maakSellerIntakeClient(async()=> 'demo.b.seller',send as typeof fetch),talkA:maakSellerConversationClient(async()=> 'demo.a.seller',send as typeof fetch),talkB:maakSellerConversationClient(async()=> 'demo.b.seller',send as typeof fetch),manage:maakSellerAdminReviewClient(async()=> 'demo.admin.crm',send as typeof fetch),requestA:maakSellerAccessRequestClient(async()=> 'demo.a.seller',send as typeof fetch),loadA:maakSellerDashboardClient(async()=> 'demo.a.seller',send as typeof fetch),loadB:maakSellerDashboardClient(async()=> 'demo.b.seller',send as typeof fetch)};
}
export default function SellerJourneyDemo(){
 const demo=useRef<ReturnType<typeof makeDemo>|null>(null);if(!demo.current)demo.current=makeDemo();
 const [mode,setMode]=useState<'a'|'b'|'admin'>('a'),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
 const d=demo.current;
 return <main className="seller-journey-demo"><header><p className="eyebrow">BITO CONNECT / V3 KETENPROEF</p><h1>Verkoperstoegang en dossiervrijgave</h1><p>Fictieve keten in deze browser. Wissel van rol zonder gegevensverlies; herladen wist alles. Geen echte database, account of e-mail.</p></header>
 <nav aria-label="V3 demonstratierollen"><button type="button" className="secondary" aria-pressed={mode==='a'} onClick={()=>setMode('a')}>V3 verkoper A</button><button type="button" className="secondary" aria-pressed={mode==='b'} onClick={()=>setMode('b')}>V3 verkoper B</button><button type="button" className="secondary" aria-pressed={mode==='admin'} onClick={()=>setMode('admin')}>V3 beheerder</button></nav>
 {mode==='admin'?<SellerAccountManagementReview enabled sourceBacked sessionKey="demo-admin" send={d.manage} applicants={[]} releaseChoices={[]}/>:<>{mode==='a'&&<div className="panel"><button className="primary" onClick={()=>void d.requestA().then(()=>{setNotice('Fictieve verkopersaanvraag ontvangen.');setRevision(n=>n+1)}).catch(()=>setNotice('Aanvraag niet beschikbaar.'))}>Vraag verkoperstoegang aan</button>{notice&&<p role="status">{notice}</p>}</div>}<SellerIntake key={'intake-'+mode} client={mode==='a'?d.intakeA:d.intakeB} fileClient={mode==='a'?d.filesA:d.filesB}/><SellerDashboard key={mode+revision} sessionKey={mode} load={mode==='a'?d.loadA:d.loadB} conversation={mode==='a'?d.talkA:d.talkB}/></>}
 </main>
}
