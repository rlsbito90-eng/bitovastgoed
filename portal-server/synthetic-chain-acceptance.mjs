import {createHash} from 'node:crypto';
import {syntheticObjectId as objectId,syntheticPublicationId as publicationId,syntheticInvestorId as investorId,syntheticInvestorContact as investorContact,syntheticSellerId as sellerId,syntheticSellerContact as sellerContact,syntheticLegalHash,syntheticObjectHashes} from './synthetic-legal-acceptance.mjs';
const keys=(o,a)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===a.length&&a.every(k=>Object.hasOwn(o,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'));
const same=(v,w)=>v===w||Boolean(v&&w&&typeof v==='object'&&typeof w==='object'&&Array.isArray(v)===Array.isArray(w)&&Object.keys(v).length===Object.keys(w).length&&Object.keys(w).every(k=>Object.hasOwn(v,k)&&same(v[k],w[k])));
export const fixtureContent=Object.freeze({titel:'Fictieve acceptatiepropositie',regio:'Testregio',vastgoedtype:'Bedrijfsruimte',samenvatting:'Uitsluitend fictieve testgegevens.',vraagprijs:500000,jaarhuur:40000,oppervlakte:250,verhuursituatie:null,strategie:null});
export const fixtureMandate=Object.freeze({object:'SYNTHETISCH - Connect acceptatiedossier',vorm:'publicatie',dagen:45,nawerkingMaanden:12,startwijze:'publicatie',startdatum:null,uiterlijkPubliceren:null,tekst:'SYNTHETISCH - GEEN JURIDISCHE WERKING. Fictief verkopersmandaat uitsluitend voor de technische acceptatie.',uitzonderingen:'',niveau:'geselecteerd',locatie:'regio',media:{fotos:false,documenten:false}});
export const fixtureSellerName='Fictieve Verkoper';
export const fixtureSellerSnapshot=Object.freeze({...fixtureMandate,partij:'SYNTHETISCH - Connect testverkoper',contact:fixtureSellerName});
export const fixtureBidId='b1700000-0000-4000-8000-000000000040';
export const fixtureChain=Object.freeze({objectId,publicationId,investorId,investorContact,sellerId,sellerContact,content:fixtureContent,mandate:fixtureMandate,sellerName:fixtureSellerName,sellerSnapshot:fixtureSellerSnapshot,bidId:fixtureBidId,revision:3,hashes:{platform:syntheticLegalHash,...syntheticObjectHashes}});
const matchingPublication=c=>c?.objectId===objectId&&c.id===publicationId;
export function allowCrmChain(path,c){
 if(path.endsWith('/mandaatlink')){
  if(c?.objectId!==objectId)return false;
  if(c.actie==='lezen')return keys(c,['actie','objectId']);
  if(c.actie==='uitnodigen')return keys(c,['actie','objectId','expectedMandate','partijId','contactId','voorwaarden','gecontroleerd'])&&c.expectedMandate===null&&c.partijId===sellerId&&c.contactId===sellerContact&&c.gecontroleerd===true&&same(c.voorwaarden,fixtureMandate);
  return c.actie==='beoordelen'&&keys(c,['actie','objectId','inviteId','hash','bevoegdheidGecontroleerd'])&&uuid(c.inviteId)&&hash(c.hash)&&c.bevoegdheidGecontroleerd===true;
 }
 if(path.endsWith('/publicatie')&&matchingPublication(c)){
  if(c.actie==='opslaan')return keys(c,['actie','objectId','id','expectedRevision','wijzigingen'])&&c.expectedRevision===1&&same(c.wijzigingen,{niveau:'geselecteerd',inhoud:fixtureContent,teaser:null,relatieMachtigingen:[investorId],accountMachtigingen:[]});
  if(c.actie==='publiceren')return keys(c,['actie','objectId','id','expectedRevision','expectedConfigRevision'])&&c.expectedRevision===2&&c.expectedConfigRevision===1;
  return c.actie==='pauzeren'&&keys(c,['actie','objectId','id','expectedRevision'])&&c.expectedRevision===3;
 }
 if(path.endsWith('/interesse'))return keys(c,['actie','objectId','relatieId','cursor'])&&c.actie==='interesse_historie'&&c.objectId===objectId&&c.relatieId===investorId&&c.cursor===null;
 if(path.endsWith('/accounts'))return keys(c,['actie','accountId','expectedRevision','statusActie'])&&c.actie==='status'&&uuid(c.accountId)&&c.expectedRevision===1&&c.statusActie==='opschorten';
 return false;
}
const one=async(db,sql,values)=>{const r=await db.query(sql,values);if(r.rows?.length!==1||r.rows[0]?.result==null)throw Error('Missing fixture state');return r.rows[0].result;};
export async function verifyCrmChain(path,c,dbs,actor,issuer,subject){
 if(!allowCrmChain(path,c))return false;
 const rows=await one(dbs.account,'select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result',[actor,null]);
 if(!Array.isArray(rows)||rows.length!==1)return false;
 const a=rows[0];if(a.issuer!==issuer||a.subject!==subject||a.status!=='goedgekeurd'||a.revision!==1||a.relatieId!==investorId||a.contactpersoonId!==investorContact)return false;
 if(path.endsWith('/accounts'))return c.accountId===a.id;
 if(path.endsWith('/interesse'))return true;
 const w=await one(dbs.publication,'select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result',[actor,objectId,JSON.stringify({actie:'lezen',objectId})]);
 if(w.objectId!==objectId||w.concept?.id!==publicationId||!same(w.concept.inhoud,fixtureContent))return false;
 if(path.endsWith('/mandaatlink')){
  if(w.concept.status!=='concept'||w.concept.revision!==1||w.mandaat?.status!=='ontbreekt')return false;
  const inv=await one(dbs.mandate,'select bito_portal_private.runtime_mandate_invites($1::uuid,$2::text::jsonb,$3::text) as result',[actor,JSON.stringify({actie:'lezen',objectId}),null]);
  if(inv.objectId!==objectId||inv.contacten?.length!==1||inv.contacten[0].id!==sellerContact||inv.contacten[0].partijId!==sellerId||inv.contacten[0].email!=='connect-seller-test@example.invalid'||!Array.isArray(inv.uitnodigingen))return false;
  if(c.actie==='lezen')return inv.uitnodigingen.every(i=>same(i.voorwaarden,fixtureSellerSnapshot));
  if(c.actie==='uitnodigen')return inv.uitnodigingen.length===0;
  return inv.uitnodigingen.length===1&&inv.uitnodigingen[0].id===c.inviteId&&inv.uitnodigingen[0].hash===c.hash&&inv.uitnodigingen[0].status==='ontvangen'&&inv.uitnodigingen[0].naam===fixtureSellerName&&same(inv.uitnodigingen[0].voorwaarden,fixtureSellerSnapshot);
 }
 if(c.actie==='pauzeren')return w.concept.status==='gepubliceerd'&&w.concept.revision===3;
 if(w.concept.status!=='concept'||w.concept.revision!==c.expectedRevision||!['akkoord','actief'].includes(w.mandaat?.status)||w.mandaat.vorm!=='publicatie'||w.mandaat.dagen!==45||w.mandaat.nawerkingMaanden!==12)return false;
 if(c.actie==='opslaan')return w.concept.niveau==='besloten'&&same(w.concept.relatieMachtigingen,[])&&same(w.concept.accountMachtigingen,[]);
 if(c.actie==='publiceren'){
  if(w.concept.niveau!=='geselecteerd'||!same(w.concept.relatieMachtigingen,[investorId])||!same(w.concept.accountMachtigingen,[])||!w.concept.verkoperToestemmingVersie)return false;
  const config=await one(dbs.legal,'select bito_portal_private.runtime_object_config($1::uuid,$2::text::jsonb) as result',[actor,JSON.stringify({actie:'lezen',objectId,publicationId})]);
  const digest=t=>typeof t==='string'?createHash('sha256').update(t,'utf8').digest('hex'):null;
  return config.publicationId===publicationId&&config.publicationRevision===2&&config.config?.revision===1&&config.config.reviewed===true&&digest(config.config.nda)===syntheticObjectHashes.object_nda&&digest(config.config.fee)===syntheticObjectHashes.buyer_fee;
 }
 return false;
}
export function allowExternalChain(url,c){
 const p=url.pathname;
 if(p==='/api/portal/aanbod')return !url.search&&c===null;
 if(p==='/api/portal/aanbod/detail')return c===null&&url.searchParams.size===1&&url.searchParams.get('id')===publicationId;
 if(url.search)return false;
 if(p==='/api/verkoper/mandaat')return keys(c,['actie'])&&c.actie==='lezen'||keys(c,['actie','hash','naam','bevoegd','akkoord'])&&c.actie==='bevestigen'&&hash(c.hash)&&c.naam===fixtureSellerName&&c.bevoegd===true&&c.akkoord===true;
 if(p==='/api/portal/akkoorden/historie')return keys(c,['cursor'])&&c.cursor===null;
 if(p==='/api/portal/akkoorden/bewijs-pdf')return keys(c,['bewijs'])&&uuid(c.bewijs);
 if(p==='/api/portal/akkoorden/registratie-pdf'||p==='/api/portal/akkoorden/platform-pdf')return keys(c,['versie','hash'])&&uuid(c.versie)&&c.hash===syntheticLegalHash;
 if(p==='/api/portal/akkoorden/platform'){
  return keys(c,['actie'])&&c.actie==='lezen'||keys(c,['actie','versie','hash','bevoegd','akkoord'])&&c.actie==='bevestigen'&&uuid(c.versie)&&c.hash===syntheticLegalHash&&c.bevoegd===true&&c.akkoord===true;
 }
 if(p==='/api/portal/akkoorden/object'){
  if(c?.id!==publicationId||c.revision!==3||!Object.hasOwn(syntheticObjectHashes,c.soort))return false;
  return keys(c,['actie','id','revision','soort'])&&c.actie==='lezen'||keys(c,['actie','id','revision','soort','versie','hash','bevoegd','akkoord'])&&c.actie==='bevestigen'&&uuid(c.versie)&&c.hash===syntheticObjectHashes[c.soort]&&c.bevoegd===true&&c.akkoord===true;
 }
 if(p!=='/api/portal/voorwaarden')return false;
 if(c?.actie==='afgeschermd')return keys(c,['actie','cursor'])&&c.cursor===null;
 if(c?.actie==='activiteiten')return keys(c,['actie','cursor','type'])&&c.cursor===null&&c.type===null;
 if(c?.id!==publicationId||c.revision!==3)return false;
 if(['interesse_status','interesse','bezichtiging_status','bod_status'].includes(c.actie))return keys(c,['actie','id','revision']);
 if(c.actie==='bezichtiging')return keys(c,['actie','id','revision','momenten','voorkeur'])&&c.voorkeur==='SYNTHETISCH - testbezichtiging'&&Array.isArray(c.momenten)&&c.momenten.length===1&&keys(c.momenten[0],['datum','tijd'])&&date(c.momenten[0].datum)&&c.momenten[0].tijd==='09:30';
 if(c.actie==='bod'){
  const b=c.bod;return keys(c,['actie','id','revision','requestId','bod','bevestigd'])&&c.requestId===fixtureBidId&&c.bevestigd===true&&keys(b,['bedrag','karakter','kosten','financiering','dd','geldigTot','levering','voorwaarden'])&&b.bedrag===475000&&b.karakter==='indicatief'&&b.kosten==='kk'&&b.financiering==='nader_te_bepalen'&&b.dd==='ja'&&date(b.geldigTot)&&b.levering===null&&b.voorwaarden==='SYNTHETISCH - geen echt bod';
 }
 return false;
}
export async function verifySyntheticSeller(request,db){
 const token=request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];if(!token)return false;
 const c=await request.clone().json(),w=await one(db,'select bito_portal_private.runtime_seller_mandate_link($1::text,$2::text::jsonb) as result',[createHash('sha256').update(token,'utf8').digest('hex'),JSON.stringify({actie:'lezen'})]);
 return w.ok===true&&w.status==='open'&&same(w.voorwaarden,fixtureSellerSnapshot)&&hash(w.hash)&&(c.actie==='lezen'||c.hash===w.hash);
}
export async function verifyChainResponse(path,response){
 if(response.ok&&path==='/api/portal/akkoorden/historie'){
  const w=await response.clone().json(),hashes={platform_nda:syntheticLegalHash,...syntheticObjectHashes};
  return Array.isArray(w.items)&&w.nextCursor===null&&w.items.every(i=>Object.hasOwn(hashes,i.soort)&&i.hash===hashes[i.soort]&&i.versie===1&&i.objectId===(i.soort==='platform_nda'?null:objectId));
 }
 if(!response.ok||!['/api/portal/aanbod','/api/portal/aanbod/detail','/api/portal/voorwaarden'].includes(path))return true;
 const w=await response.clone().json();
 const matches=i=>i?.id===publicationId&&i.revision===3;
 if(path.endsWith('/detail'))return matches(w.item);
 if(Array.isArray(w.items))return w.nextCursor===null&&w.items.every(i=>matches(i)||Object.hasOwn(i,'publicatieId')&&i.publicatieId===publicationId&&i.revision===3);
 return matches(w);
}
