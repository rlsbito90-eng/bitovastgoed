// Exact SQL contract for the installed session-bound private role concept facades.
// No generic query, direct table access, legal confirmation, or connection here.
export const ROLE_SESSION_SQL=Object.freeze({
 read:'select bito_portal_private.role_transport_session_read($1::uuid,$2::uuid,$3::uuid) as result',
 append:'select bito_portal_private.role_transport_session_append($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::text,$6::uuid,$7::text) as result'
});
export const ROLE_SESSION_ROLES=Object.freeze({read:'bito_role_session_read',write:'bito_role_session_write'});
const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const deny=()=>{throw Error('Invalid role concept transport command');};
export function assertRoleSessionQuery(kind,statement,values){
 if(!Object.hasOwn(ROLE_SESSION_ROLES,kind)||!Array.isArray(values)||!id(values[0])||!id(values[1])||!id(values[2]))deny();
 if(kind==='read'){if(statement!==ROLE_SESSION_SQL.read||values.length!==3)deny();return;}
 if(statement!==ROLE_SESSION_SQL.append||values.length!==7||!Number.isSafeInteger(values[3])||values[3]<0||values[3]>2147483645||
 !['onbekend','koper','verkoper'].includes(values[4])||(values[4]==='onbekend'?values[5]!==null:!id(values[5]))||
 typeof values[6]!=='string'||values[6]!==values[6].trim()||values[6].length<1||values[6].length>1000||values[6].includes('\u0000'))deny();
}
