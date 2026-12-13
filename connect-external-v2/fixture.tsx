// Offline UX fixture. Never import this file into portal/main.tsx or deploy it.
import {createRoot} from 'react-dom/client';
import PortalApp from '../portal/PortalApp';
import SellerMandate from '../portal/SellerMandate';
import SellerDashboard from '../portal/SellerDashboard';
import type {SellerPhoto} from '../portal/sellerDashboardContract';
import ManagementDemo from './ManagementDemo';
import SellerJourneyDemo from './SellerJourneyDemo';
import {sellerCommand, sellerResponse, type SellerResponse} from '../portal/mandateLinkContract';
import type {PortalAuth} from '../portal/authClient';
import type {ConnectPropositie,Presentatie} from '../portal/presentatie';
import type {AgreementClient,ViewingResponse} from '../portal/agreementContract';
import type {ActivityPage} from '../portal/activityContract';
import type {ReceiptRow} from '../portal/receiptContract';
import type {PreferenceState} from '../portal/preferenceContract';
import type {OnboardingResponse} from '../portal/onboardingContract';
import '../portal/portal.css';

const uid=(n:number)=>'de000000-0000-4000-8000-'+String(n).padStart(12,'0');
let serial=1000;
const next=()=>uid(serial++);
const today=new Date().toISOString().slice(0,10);
const stamp=()=>new Date().toISOString();
const after=(days:number)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
const hash='a'.repeat(64), party='FICTIEVE TESTRELATIE B.V.', person='Testvertegenwoordiger';
const termsText='UITSLUITEND FICTIEVE DEMONSTRATIE. Dit document heeft geen juridische werking. Er wordt geen overeenkomst gesloten of opdracht verstrekt.';
const fixtures:ConnectPropositie[]=[
 {id:uid(1),revision:1,titel:'Bedrijfsruimte – Randstad',regio:'Randstad',vastgoedtype:'Commercieel',samenvatting:'Fictieve verhuurde bedrijfsruimte. Het voorbeeld is uitsluitend bedoeld om de objectpresentatie, kerncijfers en commerciële acties te beoordelen.',vraagprijs:850000,jaarhuur:68000,oppervlakte:620,verhuursituatie:'Verhuurd',strategie:'Belegging'},
 {id:uid(2),revision:1,titel:'Appartementencomplex – Brabant',regio:'Noord-Brabant',vastgoedtype:'Residentieel',samenvatting:'Fictief appartementencomplex met acht woningen. Alle cijfers zijn illustratief.',vraagprijs:1450000,jaarhuur:108000,oppervlakte:580,verhuursituatie:'Verhuurd',strategie:'Belegging'},
 {id:uid(3),revision:1,titel:'Transformatielocatie – Zuid-Holland',regio:'Zuid-Holland',vastgoedtype:'Ontwikkeling',samenvatting:'Fictieve locatie voor transformatie. Geen werkelijke vergunning of propositie.',vraagprijs:975000,jaarhuur:null,oppervlakte:1200,verhuursituatie:'Leeg',strategie:'Herontwikkeling'}
];
const images=new Map<string,Blob>();
async function prepare(){
 for(const [index,item] of fixtures.entries()){
  const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Illustratie niet beschikbaar');
  ctx.fillStyle='#dbe4e9';ctx.fillRect(0,0,960,540);
  ctx.fillStyle='#b2bcb6';ctx.fillRect(0,415,960,125);
  ctx.fillStyle=['#7b8e9b','#ac9987','#9e897c'][index];ctx.fillRect(120,140,720,275);
  ctx.fillStyle='#324e60';for(let r=0;r<(index===1?3:2);r++)for(let c=0;c<6;c++)ctx.fillRect(150+c*112,165+r*80,65,46);
  ctx.fillStyle='#072438';ctx.fillRect(0,485,960,55);ctx.fillStyle='#fff';ctx.font='22px system-ui';ctx.fillText('FICTIEVE ARCHITECTUURILLUSTRATIE · GEEN WERKELIJK OBJECT',25,520);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Afbeelding mislukt')),'image/png'));
  const mediaId=uid(20+index);images.set(mediaId,blob);
  const presentatie:Presentatie={oppervlakteType:index===2?'perceel':index===1?'GO':'BVO',huurgrondslag:item.jaarhuur===null?null:'contractueel',prijsconditie:'k.k.',peildatum:today,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:index===1?8:null,rendementsbasisBevestigd:item.jaarhuur!==null,media:[{id:mediaId,type:'foto',titel:'Fictieve illustratie',mime:'image/png',bytes:blob.size,hoofdfoto:true}]};
  item.presentatie=presentatie;item.brochureBeschikbaar=true;
 }
}
function samplePdf():Blob{
 const stream='BT /F1 14 Tf 50 760 Td (BITO CONNECT - FICTIEVE DEMONSTRATIE) Tj 0 -25 Td (Geen juridisch geldig bewijs of werkelijk aanbod.) Tj ET';
 const parts=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
 let s='%PDF-1.4\n';const offsets=[0];parts.forEach((p,i)=>{offsets.push(s.length);s+=(i+1)+' 0 obj\n'+p+'\nendobj\n';});const x=s.length;s+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF';
 return new Blob([s],{type:'application/pdf'});
}
function download(){const url=URL.createObjectURL(samplePdf());const a=document.createElement('a');a.href=url;a.download='FICTIEF-voorbeeld.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
const receipts:ReceiptRow[]=[];
const activities:ActivityPage['items']=[];
const find=(id:string)=>{const v=fixtures.find(i=>i.id===id);if(!v)throw Error('Onbekende demo');return v;};
const objectRef=(id:string)=>uid(100+fixtures.findIndex(i=>i.id===id));
function receipt(kind:ReceiptRow['soort'],id?:string):ReceiptRow{
 const item=id?find(id):undefined;
 const r:ReceiptRow={bewijs:next(),soort:kind,objectId:id?objectRef(id):null,voorwaardenId:kind==='platform_nda'?uid(500):uid(600+fixtures.findIndex(i=>i.id===id)*2+(kind==='buyer_fee'?1:0)),versie:1,hash,tekst:termsText,partij:party,contact:person,datum:stamp(),bevoegd:true,ingetrokken:false,...(item?{propositie:{titel:item.titel,regio:item.regio,publicatieId:item.id,revision:item.revision}}:{}),...(kind==='buyer_fee'?{percentageBp:150}:{})};
 receipts.unshift(r);return r;
}
receipt('platform_nda');receipt('object_nda',uid(1));receipt('buyer_fee',uid(1));receipt('object_nda',uid(2));
const own=(kind:ReceiptRow['soort'],id?:string)=>receipts.find(r=>r.soort===kind&&r.objectId===(id?objectRef(id):null));
const activityBase=(id:string,revision:number)=>({referentie:next(),datum:stamp(),revision,titel:find(id).titel,publicatieId:id,status:'ontvangen' as const,bijgewerkt:null,momenten:[],voorkeur:null,bod:null});
const viewingStatus=(id:string,revision:number):ViewingResponse=>{const a=activities.find(x=>x.type==='bezichtiging'&&x.publicatieId===id);return {ok:true,id,revision,status:own('buyer_fee',id)?'toegestaan':'fee_verplicht',bewijs:a?.referentie??null,venster:{vanaf:after(1),tot:after(30)},momenten:a?.momenten??[],voorkeur:a?.voorkeur??null};};
const agreement:AgreementClient={
 async locked(){return {ok:true,items:[],nextCursor:null};},
 async terms(){throw Error('Oud akkoordpad niet actief in demo');},
 async accept(){throw Error('Oud akkoordpad niet actief in demo');},
 async activities(_cursor,type){return {ok:true,items:activities.filter(a=>!type||a.type===type),nextCursor:null};},
 async interestStatus(id,revision){return {ok:true,id,revision,bewijs:activities.find(a=>a.type==='interesse'&&a.publicatieId===id)?.referentie??null};},
 async interest(id,revision){const existing=activities.find(a=>a.type==='interesse'&&a.publicatieId===id);if(existing)return {ok:true,id,revision,bewijs:existing.referentie};const a={...activityBase(id,revision),type:'interesse' as const};activities.unshift(a);return {ok:true,id,revision,bewijs:a.referentie};},
 async viewingStatus(id,revision){return viewingStatus(id,revision);},
 async viewing(id,revision,momenten,voorkeur){if(!own('buyer_fee',id))return viewingStatus(id,revision);if(!activities.some(a=>a.type==='bezichtiging'&&a.publicatieId===id))activities.unshift({...activityBase(id,revision),type:'bezichtiging',momenten,voorkeur});return viewingStatus(id,revision);},
 async bidStatus(id,revision){return {ok:true,id,revision,status:own('buyer_fee',id)?'toegestaan':'fee_verplicht',vandaag:today,gestructureerdeVoorwaarden:true,bewijs:null,bod:null};},
 async bid(id,revision,requestId,bod){if(!own('buyer_fee',id))return {ok:true,id,revision,status:'fee_verplicht',vandaag:today,bewijs:null,bod:null};const existing=activities.find(x=>x.referentie===requestId);if(!existing)activities.unshift({...activityBase(id,revision),referentie:requestId,type:'bod',bod});return {ok:true,id,revision,status:'toegestaan',vandaag:today,bewijs:requestId,bod:existing?.bod??bod};}
};
activities.push({...activityBase(uid(1),1),type:'interesse',status:'in_behandeling'});
let preference:PreferenceState={accountRevision:1,version:0,nieuwAanbod:true,weekoverzicht:false};
let account:'goedgekeurd'|'in_beoordeling'|null='goedgekeurd';
let onboarding:OnboardingResponse={accountRevision:0,versie:uid(500),nummer:1,hash,tekst:termsText,geldigTot:null,toegang:false,status:'akkoord_verplicht',bewijs:null,datum:null,partij:null};
const subscribers=new Set<()=>void>();const notify=()=>subscribers.forEach(cb=>cb());
const auth:PortalAuth={
 aanbod:{voorwaarden:agreement,async lijst(){return {items:fixtures,nextCursor:null};},async detail(id){return fixtures.find(x=>x.id===id)??null;},async media(_id,_rev,item){const b=images.get(item.id);if(!b)throw Error('Geen demo-afbeelding');return b;},async brochure(){return samplePdf();}},
 agreements:{
  async platform(){const r=own('platform_nda')!;return {status:'geaccepteerd',versie:r.voorwaardenId,hash,tekst:termsText,bewijs:r.bewijs,datum:r.datum,nummer:1,geldigTot:null};},
  async object(cmd){find(cmd.id);let r=own(cmd.soort,cmd.id);if(cmd.actie==='bevestigen'&&!r)r=receipt(cmd.soort,cmd.id);const base={id:cmd.id,revision:cmd.revision,soort:cmd.soort,versie:r?.voorwaardenId??uid(600+fixtures.findIndex(i=>i.id===cmd.id)*2+(cmd.soort==='buyer_fee'?1:0)),nummer:1,hash,tekst:termsText,...(cmd.soort==='buyer_fee'?{percentageBp:150}:{})};return r?{...base,status:'geaccepteerd',bewijs:r.bewijs,datum:r.datum}:{...base,status:'akkoord_verplicht',bewijs:null,datum:null};},
  async receipts(){return {items:[...receipts],nextCursor:null};},async download(){download();},async downloadPlatform(){download();}
 },
 preferences:async cmd=>{if(cmd.actie==='opslaan')preference={accountRevision:cmd.accountRevision,version:cmd.version+1,nieuwAanbod:cmd.nieuwAanbod,weekoverzicht:cmd.weekoverzicht};return {...preference};},
 onboarding:{async request(cmd){if(cmd.actie==='bevestigen')onboarding={...onboarding,status:'registratieakkoord',bewijs:next(),datum:stamp(),partij:cmd.partij};return onboarding;},async download(){download();}},
 async requestLink(_email,create){account=create?'in_beoordeling':'goedgekeurd';notify();},
 async status(){return account?{status:account,toegang:account==='goedgekeurd'}:null;},
 async signOut(){account=null;notify();},
 subscribe(cb){subscribers.add(cb);return()=>subscribers.delete(cb);}
};
// No real form submission, mail delivery, navigation to live website or API.
document.addEventListener('click',e=>{const target=e.target instanceof Element?e.target.closest('a[href]'):null;if(target instanceof HTMLAnchorElement&&/^https?:/i.test(target.href)){e.preventDefault();e.stopPropagation();alert('Fictieve demo: de echte website wordt niet geopend.');}},true);
// The demo's seller route uses the real seller component and response parser.
// The only possible fetch is handled in memory; no fallback to network.
const sellerToken='b'.repeat(64),sellerHash='c'.repeat(64);
function installSellerFixture(expired:boolean){
 let received:SellerResponse|null=null;
 const open:SellerResponse=sellerResponse.parse({ok:true,status:'open',hash:sellerHash,geldigTot:after(7)+'T12:00:00Z',voorwaarden:{
  object:'Fictieve bedrijfsruimte – Randstad',partij:'FICTIEVE VERKOPER B.V.',contact:'Testvertegenwoordiger',vorm:'publicatie',dagen:45,nawerkingMaanden:12,startwijze:'publicatie',startdatum:null,uiterlijkPubliceren:null,
  tekst:termsText,uitzonderingen:'Fictieve uitzondering: bestaande contacten zijn uitgesloten.',niveau:'geselecteerd',locatie:'regio',media:{fotos:true,documenten:false}
 }});
 window.fetch=async(input,init)=>{
  const headers=new Headers(init?.headers);
  if(input!=='/api/verkoper/mandaat'||init?.method!=='POST'||headers.get('Authorization')!=='Bearer '+sellerToken)throw Error('Offline demo: verzoek niet toegestaan');
  if(init.signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(expired)return new Response('Niet beschikbaar',{status:404});
  const cmd=sellerCommand.parse(JSON.parse(String(init.body)));
  if(cmd.actie==='bevestigen'){
   if(cmd.hash!==sellerHash)return new Response('Versie gewijzigd',{status:409});
   received??=sellerResponse.parse({ok:true,status:'ontvangen',bewijs:next(),datum:stamp()});
  }
  return new Response(JSON.stringify(received??open),{headers:{'Content-Type':'application/json'}});
 };
}
const sellerPhotos=new Map<string,SellerPhoto[]>();
async function prepareSellerPhotos(){
 for(const [index,release] of [uid(801),uid(802)].entries()){
  const photos:SellerPhoto[]=[];
  for(let angle=0;angle<(index===0?2:1);angle++){
   const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Illustratie ontbreekt');
   ctx.fillStyle='#dbe4e9';ctx.fillRect(0,0,960,540);ctx.fillStyle='#a8b5a9';ctx.fillRect(0,405,960,135);
   const main=index===0?'#889da9':'#b8a18e';ctx.fillStyle=main;ctx.beginPath();ctx.moveTo(100,angle?160:120);ctx.lineTo(720,angle?100:120);ctx.lineTo(720,420);ctx.lineTo(100,420);ctx.closePath();ctx.fill();
   ctx.fillStyle=index===0?'#627b89':'#897566';ctx.beginPath();ctx.moveTo(720,angle?100:120);ctx.lineTo(855,190);ctx.lineTo(855,420);ctx.lineTo(720,420);ctx.closePath();ctx.fill();
   for(let r=0;r<(index===0?2:3);r++)for(let c=0;c<6;c++){ctx.fillStyle='#2d495b';ctx.fillRect(130+c*95,175+r*72,62,46);ctx.fillStyle='#a6bdc5';ctx.fillRect(132+c*95,177+r*72,58,18)}
   ctx.fillStyle='#072438';ctx.fillRect(0,480,960,60);ctx.fillStyle='#fff';ctx.font='21px system-ui';ctx.fillText('FICTIEVE ILLUSTRATIE · GEEN WERKELIJK OBJECT',25,518);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Afbeelding mislukt')),'image/png'));
   const mediaId=uid(830+index*10+angle);images.set(mediaId,blob);photos.push({id:mediaId,titel:angle?'Fictieve zijaanzichtillustratie':'Fictieve hoofdillustratie',mime:'image/png',bytes:blob.size,hoofdfoto:angle===0});
  }
  sellerPhotos.set(release,photos);
 }
}
const loadSellerPhoto=async(releaseId:string,photo:SellerPhoto,signal:AbortSignal)=>{
 const selected=location.hash==='#review-seller-a'?uid(801):location.hash==='#review-seller-b'?uid(802):null;
 if(signal.aborted||releaseId!==selected||!sellerPhotos.get(releaseId)?.some(p=>p.id===photo.id&&p.bytes===photo.bytes))throw Error('Geen vrijgegeven illustratie');
 const blob=images.get(photo.id);if(!blob)throw Error('Geen illustratie');return blob;
};
const sellerA=async()=>({items:[{id:uid(801),fotos:sellerPhotos.get(uid(801)),updates:[{id:uid(850),titel:'Marktbenadering',tekst:'Fictieve verkoopupdate: geselecteerde partijen zijn benaderd.',datum:stamp()}],titel:'Fictief bedrijfsgebouw A',regio:'Brabant',vraagprijs:1250000,status:'in_onderhandeling',interesse:4,bezichtigingen:2,biedingen:[{referentie:'B-1',bedrag:1180000,status:'indicatief',details:{karakter:'indicatief',processtatus:'in_behandeling',bieddatum:today,geldigTot:after(10),geldigTotTijd:'17:00',levering:after(90),financiering:'geen',dd:'ja',prijsconditie:'k.k.'}},{referentie:'B-2',bedrag:1210000,status:'formeel',details:{karakter:'formeel',processtatus:'in_behandeling',bieddatum:today,geldigTot:after(7),geldigTotTijd:null,levering:after(120),financiering:'ja',dd:'ja',prijsconditie:'k.k.',aanvullendeVoorwaarden:[{type:'overig',karakter:'voorbehoud',deadline:after(30),toelichting:'Minimaal 75% voorverkoop (fictief)'},{type:'lege_oplevering',karakter:'transactiebepaling',deadline:null,toelichting:'Leeg en vrij van huur opleveren (fictief)'}],waarborgsom:{bedrag:null,percentage:10}}}],documenten:[{titel:'Objectinformatie',status:'ontvangen'},{titel:'Publicatiemandaat',status:'in_beoordeling'}]}]});
const sellerB=async()=>({items:[{id:uid(802),fotos:sellerPhotos.get(uid(802)),titel:'Fictief woongebouw B',regio:'Randstad',vraagprijs:1850000,status:'gepubliceerd',interesse:1,bezichtigingen:0,biedingen:[],documenten:[]}]});
function go(mode:string){window.location.hash=mode;window.location.reload();}
async function start(){
 const sellerMode=location.hash==='#review-seller'||location.hash==='#review-seller-expired';
 const dashboardMode=location.hash==='#review-seller-a'||location.hash==='#review-seller-b';
 const closed=location.hash==='#review-closed';
 const management=location.hash==='#review-management';
 const journey=location.hash==='#review-v3-journey';
 if(location.hash==='#review-frontpage')account=null;
 if(sellerMode)installSellerFixture(location.hash==='#review-seller-expired');
 else if(dashboardMode)await prepareSellerPhotos();
 else if(!closed&&!management&&!journey)await prepare();
 const root=document.getElementById('root');if(!root)throw Error('Demo root ontbreekt');
 createRoot(root).render(<>
  <div style={{background:'#fff1d8',color:'#553b15',padding:12,textAlign:'center',fontWeight:650}}>FICTIEVE OFFLINE DEMO — geen echte gegevens, e-mails, biedingen of rechtsgeldige akkoorden. Herladen wist wijzigingen.
   <div style={{display:'flex',flexWrap:'wrap',justifyContent:'center',gap:8,marginTop:8}}>
    <button type="button" onClick={()=>go('review-frontpage')}>Demo frontpage</button>
    <button type="button" onClick={()=>go('review-investor')}>Demo investeerder</button>
    <button type="button" onClick={()=>go('review-seller-a')}>Verkopersdashboard A</button>
    <button type="button" onClick={()=>go('review-seller-b')}>Verkopersdashboard B</button>
    <button type="button" onClick={()=>go('review-closed')}>Gesloten toegang</button>
    <button type="button" onClick={()=>go('review-management')}>Demo beheercentrum</button>
    <button type="button" onClick={()=>go('review-v3-journey')}>V3 ketenproef</button>
    <button type="button" onClick={()=>go('review-seller')}>Demo verkoper</button>
    <button type="button" onClick={()=>go('review-seller-expired')}>Demo verlopen verkoperslink</button>
   </div>
  </div>
  {journey?<SellerJourneyDemo/>:management?<ManagementDemo/>:sellerMode?<SellerMandate token={sellerToken}/>:dashboardMode?<SellerDashboard load={location.hash==='#review-seller-a'?sellerA:sellerB} sessionKey={location.hash} loadPhoto={loadSellerPhoto}/>:<PortalApp auth={closed?null:auth}/>}
 </>);
}
void start().catch(()=>{const root=document.getElementById('root');if(root)root.textContent='Fictieve demo kan niet worden geopend.';});
