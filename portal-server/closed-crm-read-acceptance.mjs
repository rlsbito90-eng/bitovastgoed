import {fixtureChain} from './synthetic-chain-acceptance.mjs';
import {syntheticDocuments,verifySyntheticLegalState,syntheticLegalPaths} from './synthetic-legal-acceptance.mjs';

// Review-only access to the already completed, paused synthetic rehearsal.
// No write command is valid in this scope. The real HTTP/SQL checks still apply.
export const closedCrmFixture=Object.freeze({
 project:'prj_yqF0AaRVQoEIFSI5ggpds58pEkyM',
 subject:'c59ae12b-6864-480d-8933-08d4a7ee9c7d',
 externalSubject:'a0a67662-aee6-4ad8-a94a-a94762a09ad4',
 accountId:'0c07cdcf-5e89-4055-b556-8b49f48e1e3a',
 objectId:fixtureChain.objectId,
 relationId:fixtureChain.investorId,
 publicationId:fixtureChain.publicationId
});
const keys=(c,ks)=>c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).length===ks.length&&ks.every(k=>Object.hasOwn(c,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const exactKey=k=>syntheticDocuments.some(d=>d.key===k);
const prefix='/api/internal/connect/';
export const closedCrmReadPaths=Object.freeze(['accounts','publicatie','mandaatlink','objectvoorwaarden','interesse','voorwaardenhistorie','templates','documenten','platform-activering','relatieakkoorden','relatieakkoord-pdf','document-pdf'].map(p=>prefix+p));
export function allowClosedCrmRead(path,c){
 const f=closedCrmFixture;
 if(!closedCrmReadPaths.includes(path)||!c||typeof c!=='object')return false;
 switch(path.slice(prefix.length)){
  case 'accounts':return keys(c,['actie','cursor'])&&c.actie==='lezen'&&c.cursor===null;
  case 'publicatie':case 'mandaatlink':return keys(c,['actie','objectId'])&&c.actie==='lezen'&&c.objectId===f.objectId;
  case 'objectvoorwaarden':return keys(c,['actie','objectId','publicationId'])&&c.actie==='lezen'&&c.objectId===f.objectId&&c.publicationId===f.publicationId;
  case 'interesse':return keys(c,['actie','objectId','relatieId','cursor'])&&c.actie==='interesse_historie'&&c.objectId===f.objectId&&(c.relatieId===null||c.relatieId===f.relationId)&&c.cursor===null;
  case 'voorwaardenhistorie':
   if(c.objectId!==f.objectId||!(c.relatieId===null||c.relatieId===f.relationId))return false;
   return c.actie==='historie'?keys(c,['actie','objectId','relatieId','cursor'])&&c.cursor===null:c.actie==='bewijs'&&keys(c,['actie','objectId','relatieId','bewijs'])&&uuid(c.bewijs);
  case 'templates':case 'documenten':return keys(c,['actie','key'])&&exactKey(c.key)&&c.actie===(path.endsWith('/templates')?'lezen':'historie');
  case 'platform-activering':return keys(c,['actie'])&&c.actie==='lezen';
  case 'relatieakkoorden':return keys(c,['relatieId','cursor'])&&c.relatieId===f.relationId&&c.cursor===null;
  case 'relatieakkoord-pdf':return keys(c,['relatieId','bewijs'])&&c.relatieId===f.relationId&&uuid(c.bewijs);
  case 'document-pdf':return keys(c,['key','releaseId'])&&exactKey(c.key)&&uuid(c.releaseId);
  default:return false;
 }
}
const one=async(db,sql,values)=>{
 const r=await db.query(sql,values);
 if(r.rows?.length!==1||r.rows[0]?.result==null)throw Error('Missing closed fixture state');
 return r.rows[0].result;
};
export async function verifyClosedCrmRead(path,c,dbs,actor,issuer,subject){
 const f=closedCrmFixture;
 if(!allowClosedCrmRead(path,c)||actor!==f.subject||subject!==f.externalSubject||issuer!=='https://qjidjzhqftohhfuqlsbj.supabase.co/auth/v1')return false;
 const a=await one(dbs.account,'select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result',[actor,null]);
 if(!Array.isArray(a)||a.length!==1||a[0].id!==f.accountId||a[0].issuer!==issuer||a[0].subject!==subject||a[0].status!=='opgeschort'||a[0].revision!==2||a[0].relatieId!==f.relationId||a[0].contactpersoonId!==fixtureChain.investorContact)return false;
 const w=await one(dbs.publication,'select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result',[actor,f.objectId,JSON.stringify({actie:'lezen',objectId:f.objectId})]);
 const p=w.concept;
 if(w.objectId!==f.objectId||p?.id!==f.publicationId||p.status!=='gepauzeerd'||p.revision!==4||p.niveau!=='geselecteerd'||!p.inhoud||Object.keys(p.inhoud).length!==Object.keys(fixtureChain.content).length||!Object.entries(fixtureChain.content).every(([k,v])=>p.inhoud[k]===v)||p.relatieMachtigingen?.length!==1||p.relatieMachtigingen[0]!==f.relationId||p.accountMachtigingen?.length!==0)return false;
 if(syntheticLegalPaths.includes(path))return await verifySyntheticLegalState(path,c,dbs.legal,actor,true);
 if(path.endsWith('/document-pdf')){
  const doc=syntheticDocuments.find(d=>d.key===c.key);
  const h=await one(dbs.legal,'select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',[actor,c.key]);
  return h.key===doc.key&&h.items?.length===1&&h.items[0].releaseId===c.releaseId&&h.items[0].versie===1&&h.items[0].hash===doc.hash&&h.items[0].tekst===doc.text;
 }
 return true;
}
