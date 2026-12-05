import {createHash} from 'node:crypto';
const marker='SYNTHETISCH - GEEN JURIDISCHE WERKING';
export const syntheticLegal=Object.freeze({
 key:'platform_nda_nl',kind:'platform_nda',language:'nl',
 title:'SYNTHETISCH - testregistratieakkoord',
 text:marker+'. Uitsluitend fictief registratieakkoord voor technische acceptatie van Bito Connect in de afgeschermde testomgeving. Geen echte partijen, vastgoed, geheimhoudingsverplichtingen of vergoedingen. Geen juridisch document.',
 reviewer:'SYNTHETISCH - technische testfixture',
 reviewReference:'Uitsluitend technische testdata; geen juridische beoordeling of productiegoedkeuring.'
});
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
export const syntheticLegalHash=digest(syntheticLegal.text);
export const syntheticDocuments=Object.freeze([syntheticLegal,
 Object.freeze({...syntheticLegal,key:'object_nda_c01_nl',kind:'object_nda_clause',title:'SYNTHETISCH - aanvullende testclausule',text:marker+'. Fictieve objectclausule, uitsluitend voor technische acceptatie.'}),
 Object.freeze({...syntheticLegal,key:'buyer_fee_nl',kind:'buyer_fee',title:'SYNTHETISCH - testfee',text:marker+'. Fictief testpercentage {{fee_percentage}}%. Geen vergoeding verschuldigd.'})
].map(d=>Object.freeze({...d,hash:digest(d.text)})));
export const syntheticObjectSelection=Object.freeze({clauses:[{key:'c01'}],fee:{vereist:true,percentageBp:200,voor:['bod']}});
export const syntheticObjectHashes=Object.freeze({object_nda:syntheticDocuments[1].hash,buyer_fee:digest(syntheticDocuments[2].text.replace('{{fee_percentage}}','2,00'))});
export const syntheticObjectId='b1700000-0000-4000-8000-000000000001';
export const syntheticPublicationId='b51a8ba7-a15c-44d3-80f3-df94194dc6d3';
export const syntheticInvestorId='b1700000-0000-4000-8000-000000000010';
export const syntheticInvestorContact='b1700000-0000-4000-8000-000000000011';
export const syntheticSellerId='b1700000-0000-4000-8000-000000000020';
export const syntheticSellerContact='b1700000-0000-4000-8000-000000000021';
const keys=(o,a)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===a.length&&a.every(k=>Object.hasOwn(o,k));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const syntheticLegalPaths=Object.freeze(['/api/internal/connect/templates','/api/internal/connect/documenten','/api/internal/connect/platform-activering','/api/internal/connect/objectvoorwaarden']);
export function allowSyntheticLegal(path,c,chain=false){
 const d=(chain?syntheticDocuments:[syntheticDocuments[0]]).find(x=>x.key===c?.key);
 if(path.endsWith('/objectvoorwaarden')){
  if(!chain||c?.objectId!==syntheticObjectId||c.publicationId!==syntheticPublicationId)return false;
  if(c.actie==='lezen')return keys(c,['actie','objectId','publicationId']);
  if(c.expectedPublicationRevision!==2)return false;
  if(c.actie==='opslaan')return keys(c,['actie','objectId','publicationId','expectedPublicationRevision','expectedConfigRevision','selection'])&&c.expectedConfigRevision===0&&keys(c.selection,['clauses','fee'])&&Array.isArray(c.selection.clauses)&&c.selection.clauses.length===1&&keys(c.selection.clauses[0],['key'])&&c.selection.clauses[0].key==='c01'&&keys(c.selection.fee,['vereist','percentageBp','voor'])&&c.selection.fee.vereist===true&&c.selection.fee.percentageBp===200&&Array.isArray(c.selection.fee.voor)&&c.selection.fee.voor.length===1&&c.selection.fee.voor[0]==='bod';
  return c.actie==='beoordelen'&&keys(c,['actie','objectId','publicationId','expectedPublicationRevision','expectedConfigRevision','reviewer','reference'])&&c.expectedConfigRevision===1&&c.reviewer===syntheticLegal.reviewer&&c.reference===syntheticLegal.reviewReference;
 }
 if(path.endsWith('/templates')){
  if(!d)return false;
  if(c.actie==='lezen')return keys(c,['actie','key']);
  if(c.actie==='opslaan')return keys(c,['actie','key','expectedRevision','kind','language','title','text'])&&c.expectedRevision===0&&['kind','language','title','text'].every(k=>c[k]===d[k]);
  if(c.actie==='beoordeling_registreren')return keys(c,['actie','key','expectedRevision','reviewer','reviewReference'])&&c.expectedRevision===1&&c.reviewer===syntheticLegal.reviewer&&c.reviewReference===syntheticLegal.reviewReference;
  return c.actie==='goedkeuren'&&keys(c,['actie','key','expectedRevision'])&&c.expectedRevision===1;
 }
 if(path.endsWith('/documenten')){
  if(!d)return false;
  if(c.actie==='historie')return keys(c,['actie','key']);
  return c.actie==='vrijgeven'&&keys(c,['actie','key','expectedRevision','snapshotId','expectedReleaseId','bevestigd'])&&c.expectedRevision===1&&uuid(c.snapshotId)&&c.expectedReleaseId===null&&c.bevestigd===true;
 }
 if(path.endsWith('/platform-activering')){
  if(c?.actie==='lezen')return keys(c,['actie']);
  return c?.actie==='activeren'&&keys(c,['actie','releaseId','expectedTermsId','hash','bevestigd'])&&uuid(c.releaseId)&&c.expectedTermsId===null&&c.hash===syntheticLegalHash&&c.bevestigd===true;
 }
 return false;
}
const matchesDraft=(d,f)=>d?.key===f.key&&d.revision===1&&['kind','language','title','text'].every(k=>d[k]===f[k]);
const matchesHistory=(h,f)=>h?.conceptRevisie===1&&h.tekst===f.text&&h.titel===f.title&&h.hash===f.hash&&h.reviewer===f.reviewer&&h.reviewReference===f.reviewReference;
export async function verifySyntheticLegalState(path,c,db,actor,chain=false){
 if(!allowSyntheticLegal(path,c,chain))return false;
 const f=syntheticDocuments.find(x=>x.key===c?.key)??syntheticDocuments[0];
 const read=async(sql,values)=>{const r=await db.query(sql,values);if(r.rows?.length!==1||!r.rows[0]?.result)throw Error('Invalid synthetic legal state');return r.rows[0].result;};
 if(path.endsWith('/objectvoorwaarden')){
  // The actual official source snapshots must all be the exact synthetic documents.
  for(const doc of syntheticDocuments.slice(1)){
   const h=await read('select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',[actor,doc.key]);
   if(h.key!==doc.key||h.items?.length!==1||!matchesHistory(h.items[0],doc)||h.items[0].versie!==1||!uuid(h.items[0].releaseId))return false;
  }
  const w=await read('select bito_portal_private.runtime_object_config($1::uuid,$2::text::jsonb) as result',[actor,JSON.stringify({actie:'lezen',objectId:syntheticObjectId,publicationId:syntheticPublicationId})]);
  if(w.objectId!==syntheticObjectId||w.publicationId!==syntheticPublicationId)return false;
  if(c.actie==='lezen')return true;
  if(w.publicationRevision!==2)return false;
  if(c.actie==='opslaan')return w.config===null;
  return w.config?.revision===1&&w.config.nda===syntheticDocuments[1].text&&w.config.fee===syntheticDocuments[2].text.replace('{{fee_percentage}}','2,00')&&w.config.selection?.fee?.percentageBp===200;
 }
 if(path.endsWith('/templates')){
  const w=await read('select bito_portal_private.runtime_template_admin($1::uuid,$2::text::jsonb) as result',[actor,JSON.stringify({actie:'lezen',key:f.key})]);
  if(w.key!==f.key)return false;
  if(w.concept===null)return c.actie==='lezen'||c.actie==='opslaan';
  if(!matchesDraft(w.concept,f)||w.laatsteVersie&&(w.laatsteVersie.hash!==f.hash||w.laatsteVersie.versie!==1||w.laatsteVersie.conceptRevisie!==1))return false;
  return c.actie==='lezen'||c.actie==='beoordeling_registreren'||(c.actie==='goedkeuren'&&w.beoordeeld===true);
 }
 if(path.endsWith('/platform-activering')&&c.actie==='lezen'){
  const status=await read('select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',[actor]);
  if(status.latest===null&&status.current===null)return true;
  if(status.latest?.hash!==syntheticLegalHash||status.latest.versie!==1)return false;
  if(status.current&&(status.current.versie!==1||status.current.releaseId!==status.latest.releaseId))return false;
 }
 const history=await read('select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result',[actor,f.key]);
 if(history.key!==f.key||!Array.isArray(history.items)||history.items.length>1)return false;
 if(history.items.length===0)return path.endsWith('/documenten')&&c.actie==='historie';
 const h=history.items[0];if(!matchesHistory(h,f))return false;
 if(path.endsWith('/documenten'))return c.actie==='historie'||(c.snapshotId===h.snapshotId&&h.releaseId===null);
 if(path.endsWith('/platform-activering'))return c.actie==='lezen'||(h.releaseId===c.releaseId&&h.versie===1);
 return false;
}
