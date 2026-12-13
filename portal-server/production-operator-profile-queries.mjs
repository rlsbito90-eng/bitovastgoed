// Narrow existing durable legal transport extension. Does not enable a route.
export const OPERATOR_PROFILE_SQL=Object.freeze({
 read:'select bito_portal_private.runtime_operator_profile_read($1::uuid,$2::uuid) as result',
 append:'select bito_portal_private.runtime_operator_profile_append($1::uuid,$2::uuid,$3::integer,$4::text::jsonb,$5::boolean) as result'
});
export const isOperatorProfileQuery=s=>s===OPERATOR_PROFILE_SQL.read||s===OPERATOR_PROFILE_SQL.append;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const keys={legalName:200,place:120,address:300,kvk:8,contact:300,privacyContact:300};
const deny=()=>{throw Error('Invalid production operator profile query');};
export function assertOperatorProfileQuery(kind,s,v,slot){
 if(kind!=='legal'||slot!=='durable-v2'||!isOperatorProfileQuery(s)||!Array.isArray(v)||!uuid(v[0])||!uuid(v[1]))deny();
 if(s===OPERATOR_PROFILE_SQL.read){if(v.length!==2)deny();return;}
 if(v.length!==5||!Number.isInteger(v[2])||v[2]<0||v[2]>2147483645||typeof v[3]!=='string'||new TextEncoder().encode(v[3]).length>8192||v[4]!==true)deny();
 let f;try{f=JSON.parse(v[3]);}catch{deny();}
 if(!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).length!==6)deny();
 for(const [k,max] of Object.entries(keys)){
  if(!Object.hasOwn(f,k)||typeof f[k]!=='string'||f[k].length<1||f[k].length>max||f[k]!==f[k].trim()||/[\[\]{}\x00-\x1f\x7f]/u.test(f[k]))deny();
 }
 if(!/^[0-9]{8}$/.test(f.kvk))deny();
}
