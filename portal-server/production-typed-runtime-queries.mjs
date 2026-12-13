// Source-controlled closed release boundary. Never enable with env alone.
export const TYPED_RUNTIME_PRODUCTION_APPROVED=false;
export const TYPED_RUNTIME_SQL=Object.freeze({
 config:'select bito_portal_private.review_typed_object_config_session($1::uuid,$2::uuid,$3::text::jsonb) as result',
 publication:'select bito_portal_private.review_typed_publication_session($1::uuid,$2::uuid,$3::uuid,$4::text::jsonb) as result'
});
export const isTypedRuntimeQuery=s=>Object.values(TYPED_RUNTIME_SQL).includes(s);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const deny=()=>{throw Error('Typed runtime transport denied');};
const rev=v=>Number.isSafeInteger(v)&&v>=0&&v<=2147483646;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===[...keys].sort().join(',');
export function assertTypedRuntimeQuery(kind,statement,values,slot){
 if(slot!=='durable-v2'||!Array.isArray(values)||!uuid(values[0])||!uuid(values[1]))deny();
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
