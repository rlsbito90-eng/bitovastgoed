import {createHash} from 'node:crypto';
const marker='SYNTHETISCH - GEEN JURIDISCHE WERKING';
export const syntheticLegal=Object.freeze({
 key:'platform_nda_nl',kind:'platform_nda',language:'nl',
 title:'SYNTHETISCH - testregistratieakkoord',
 text:marker+'. Uitsluitend fictief registratieakkoord voor technische acceptatie van Bito Connect in de afgeschermde testomgeving. Geen echte partijen, vastgoed, geheimhoudingsverplichtingen of vergoedingen. Geen juridisch document.',
 reviewer:'SYNTHETISCH - technische testfixture',
 reviewReference:'Uitsluitend technische testdata; geen juridische beoordeling of productiegoedkeuring.'
});
export const syntheticLegalHash=createHash('sha256').update(syntheticLegal.text,'utf8').digest('hex');
const keys=(o,a)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===a.length&&a.every(k=>Object.hasOwn(o,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const syntheticLegalPaths=Object.freeze(['/api/internal/connect/templates','/api/internal/connect/documenten','/api/internal/connect/platform-activering']);
export function allowSyntheticLegal(path,c){
 if(path.endsWith('/templates')){
  if(c?.key!==syntheticLegal.key)return false;
  if(c.actie==='lezen')return keys(c,['actie','key']);
  if(c.actie==='opslaan')return keys(c,['actie','key','expectedRevision','kind','language','title','text'])&&c.expectedRevision===0&&['kind','language','title','text'].every(k=>c[k]===syntheticLegal[k]);
  if(c.actie==='beoordeling_registreren')return keys(c,['actie','key','expectedRevision','reviewer','reviewReference'])&&c.expectedRevision===1&&c.reviewer===syntheticLegal.reviewer&&c.reviewReference===syntheticLegal.reviewReference;
  return c.actie==='goedkeuren'&&keys(c,['actie','key','expectedRevision'])&&c.expectedRevision===1;
 }
 if(path.endsWith('/documenten')){
  if(c?.key!==syntheticLegal.key)return false;
  if(c.actie==='historie')return keys(c,['actie','key']);
  return c.actie==='vrijgeven'&&keys(c,['actie','key','expectedRevision','snapshotId','expectedReleaseId','bevestigd'])&&c.expectedRevision===1&&uuid(c.snapshotId)&&c.expectedReleaseId===null&&c.bevestigd===true;
 }
 if(path.endsWith('/platform-activering')){
  if(c?.actie==='lezen')return keys(c,['actie']);
  return c?.actie==='activeren'&&keys(c,['actie','releaseId','expectedTermsId','hash','bevestigd'])&&uuid(c.releaseId)&&c.expectedTermsId===null&&c.hash===syntheticLegalHash&&c.bevestigd===true;
 }
 return false;
}
const matchesDraft=d=>d?.key===syntheticLegal.key&&d.revision===1&&['kind','language','title','text'].every(k=>d[k]===syntheticLegal[k]);
const matchesHistory=h=>h?.conceptRevisie===1&&h.tekst===syntheticLegal.text&&h.titel===syntheticLegal.title&&h.hash===syntheticLegalHash&&h.reviewer===syntheticLegal.reviewer&&h.reviewReference===syntheticLegal.reviewReference;
export async function verifySyntheticLegalState(path,c,db,actor){
 if(!allowSyntheticLegal(path,c))return false;
 const read=async(sql,values)=>{const r=await db.query(sql,values);if(r.rows?.length!==1||!r.rows[0]?.result)throw Error('Invalid synthetic legal state');return r.rows[0].result;};
 if(path.endsWith('/templates')){
  const w=await read('select bito_portal_private.runtime_template_admin($1::uuid,$2::text::jsonb) as result',[actor,JSON.stringify({actie:'lezen',key:syntheticLegal.key})]);
  if(w.key!==syntheticLegal.key)return false;
  if(w.concept===null)return c.actie==='lezen'||c.actie==='opslaan';
  if(!matchesDraft(w.concept)||w.laatsteVersie&&(w.laatsteVersie.hash!==syntheticLegalHash||w.laatsteVersie.versie!==1||w.laatsteVersie.conceptRevisie!==1))return false;
  return c.actie==='lezen'||c.actie==='beoordeling_registreren'||(c.actie==='goedkeuren'&&w.beoordeeld===true);
 }
 if(path.endsWith('/platform-activering')&&c.actie==='lezen'){
  const status=await read('select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',[actor]);
  if(status.latest===null&&status.current===null)return true;
  if(status.latest?.hash!==syntheticLegalHash||status.latest.versie!==1)return false;
  if(status.current&&(status.current.versie!==1||status.current.releaseId!==status.latest.releaseId))return false;
 }
 const history=await read('select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',[actor,syntheticLegal.key]);
 if(history.key!==syntheticLegal.key||!Array.isArray(history.items)||history.items.length>1)return false;
 if(history.items.length===0)return path.endsWith('/documenten')&&c.actie==='historie';
 const h=history.items[0];if(!matchesHistory(h))return false;
 if(path.endsWith('/documenten'))return c.actie==='historie'||(c.snapshotId===h.snapshotId&&h.releaseId===null);
 if(path.endsWith('/platform-activering'))return c.actie==='lezen'||(h.releaseId===c.releaseId&&h.versie===1);
 return false;
}
