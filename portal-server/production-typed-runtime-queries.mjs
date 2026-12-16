// Internal release candidate only. No live activation from source alone.
// A separately pinned production deployment AND matching database rights are required.
export const TYPED_RUNTIME_PRODUCTION_APPROVED=true;
export function typedRuntimeReleaseEnabled(env,release){
 return TYPED_RUNTIME_PRODUCTION_APPROVED&&release?.slot==='durable-v2'&&/^[a-f0-9]{40}$/.test(release?.commit??'')&&env.BITO_CONNECT_INTERNAL_TYPED_RUNTIME_ENABLED==='true'&&env.BITO_CONNECT_INTERNAL_TYPED_RUNTIME_EXPECTED_COMMIT===release.commit;
}
const cap=(signature,legacy,implementation)=>`select to_regprocedure('${signature}') is not null as installed, coalesce(has_function_privilege(current_user,to_regprocedure('${signature}')::oid,'EXECUTE'),false) as executable, coalesce(has_function_privilege(current_user,to_regprocedure('${legacy}')::oid,'EXECUTE'),false) as legacy_execute, ${implementation?`to_regprocedure('${implementation}') is not null`:'false'} as implementation_installed, ${implementation?`coalesce(has_function_privilege(current_user,to_regprocedure('${implementation}')::oid,'EXECUTE'),false)`:'false'} as implementation_execute`;
export const PILOT_DOCUMENT_REVIEW_APPROVED=true; // reviewed internal candidate; exact release pin still required
export const PILOT_DOCUMENT_KEYS=Object.freeze(['platform_nda_nl','terms_of_use_nl','seller_mandate_nl','buyer_fee_nl','privacy_notice_nl']);
export const TYPED_RUNTIME_SQL=Object.freeze({
 documentReview:'select bito_portal_private.review_pilot_document_session($1::uuid,$2::uuid,$3::text::jsonb) as result',
 legalStatus:cap('bito_portal_private.review_typed_object_config_session(uuid,uuid,jsonb)','bito_portal_private.runtime_object_config(uuid,jsonb)'),
 publicationStatus:cap('bito_portal_private.review_typed_publication_session(uuid,uuid,uuid,jsonb)','bito_portal_private.runtime_internal_publication(uuid,uuid,jsonb)','bito_portal_private.review_typed_publication_impl(uuid,uuid,jsonb)'),
 config:'select bito_portal_private.review_typed_object_config_session($1::uuid,$2::uuid,$3::text::jsonb) as result',
 publication:'select bito_portal_private.review_typed_publication_session($1::uuid,$2::uuid,$3::uuid,$4::text::jsonb) as result'
});
export const isTypedRuntimeQuery=s=>Object.values(TYPED_RUNTIME_SQL).includes(s);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const deny=()=>{throw Error('Typed runtime transport denied');};
const rev=v=>Number.isSafeInteger(v)&&v>=0&&v<=2147483646;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===[...keys].sort().join(',');
export function assertTypedRuntimeQuery(kind,statement,values,slot){
 if(slot!=='durable-v2'||!Array.isArray(values))deny();
 if(statement===TYPED_RUNTIME_SQL.legalStatus||statement===TYPED_RUNTIME_SQL.publicationStatus){
  if(values.length!==0||statement!==TYPED_RUNTIME_SQL[kind==='legal'?'legalStatus':kind==='publication'?'publicationStatus':'none'])deny();return;
 }
 if(!uuid(values[0])||!uuid(values[1]))deny();
 if(statement===TYPED_RUNTIME_SQL.documentReview){
  if(kind!=='legal'||values.length!==3||typeof values[2]!=='string'||new TextEncoder().encode(values[2]).length>65536)deny();
  let c;try{c=JSON.parse(values[2]);}catch{deny();}
  if(!c||!PILOT_DOCUMENT_KEYS.includes(c.key)||!rev(c.expectedRevision)||c.expectedRevision<1)deny();
  const keys=['actie','key','expectedRevision'];
  if(c.actie==='beoordeling_registreren'){if(!exact(c,[...keys,'reviewer','reviewReference'])||typeof c.reviewer!=='string'||!c.reviewer.trim()||c.reviewer.length>200||typeof c.reviewReference!=='string'||!c.reviewReference.trim()||c.reviewReference.length>500)deny();}
  else if(c.actie==='goedkeuren'){if(!exact(c,keys))deny();}
  else if(c.actie==='vrijgeven'){if(!exact(c,[...keys,'snapshotId','expectedReleaseId','bevestigd'])||c.bevestigd!==true||!uuid(c.snapshotId)||(c.expectedReleaseId!==null&&!uuid(c.expectedReleaseId)))deny();}
  else deny();return;
 }
 const config=kind==='legal'&&statement===TYPED_RUNTIME_SQL.config;
 const publication=kind==='publication'&&statement===TYPED_RUNTIME_SQL.publication;
 if(!config&&!publication)deny();
 if(values.length!==(config?3:4)||(publication&&!uuid(values[2])))deny();
 const raw=values[values.length-1];if(typeof raw!=='string'||new TextEncoder().encode(raw).length>65536)deny();
 let c;try{c=JSON.parse(raw);}catch{deny();}
 if(!c||!uuid(c.objectId))deny();
 if(config){
  if(!uuid(c.publicationId))deny();
  const scope=['actie','publicationId','objectId'];
  if(c.actie==='lezen'){if(!exact(c,scope))deny();return;}
  if(!rev(c.expectedPublicationRevision)||!rev(c.expectedConfigRevision))deny();
  const keys=[...scope,'expectedPublicationRevision','expectedConfigRevision'];
  if(c.actie==='opslaan'){
   if(!exact(c,[...keys,'selection'])||c.selection?.schema!=='typed_v1'||c.selection?.publicationId!==c.publicationId||c.selection?.objectId!==c.objectId)deny();
  }else if(c.actie==='beoordelen'){
   if(!exact(c,[...keys,'reviewer','reference'])||typeof c.reviewer!=='string'||!c.reviewer.trim()||c.reviewer.length>200||typeof c.reference!=='string'||!c.reference.trim()||c.reference.length>500)deny();
  }else deny();
 }else{
  if(c.objectId!==values[2])deny();
  if(c.actie==='lezen'){if(!exact(c,['actie','objectId']))deny();return;}
  const keys=['actie','objectId','id','expectedRevision'];
  if(!uuid(c.id)||!rev(c.expectedRevision))deny();
  if(c.actie==='publiceren'){if(!exact(c,[...keys,'expectedConfigRevision'])||!rev(c.expectedConfigRevision)||c.expectedConfigRevision<1)deny();}
  else if(!['pauzeren','archiveren'].includes(c.actie)||!exact(c,keys))deny();
 }
}

// Partial installation, inconsistent privileges or a failed capability read
// must never be treated as legacy mode. No business rows are inspected.
export function typedRuntimeMode(legal,publication){
 const keys=['installed','executable','legacy_execute','implementation_installed','implementation_execute'];
 if(![legal,publication].every(r=>exact(r,keys)&&keys.every(k=>typeof r[k]==='boolean')))return 'geblokkeerd';
 const l=legal,p=publication;
 if(l.implementation_installed||l.implementation_execute||p.implementation_execute)return 'geblokkeerd';
 if(!l.installed&&!l.executable&&l.legacy_execute&&!p.installed&&!p.executable&&p.legacy_execute&&!p.implementation_installed)return 'voorbereiding';
 if(l.installed&&l.executable&&!l.legacy_execute&&p.installed&&p.executable&&p.legacy_execute&&p.implementation_installed)return 'typed_v1';
 return 'geblokkeerd';
}
