// Production-only fixed read commands, matching the installed SQL facades.
// No generic query, staging expansion or permission to activate the portal.
export const OWN_PROOF_SQL='select bito_portal_private.runtime_pilot_own_registration_proof($1::text,$2::text,$3::text,$4::uuid) as result';
export const OWN_REFS_SQL='select bito_portal_private.runtime_pilot_own_registration_refs($1::text,$2::text,$3::text,$4::uuid) as result';
export const CRM_PROOF_SQL='select bito_portal_private.runtime_pilot_relation_registration_proof($1::uuid,$2::uuid,$3::uuid) as result';
export const CRM_REFS_SQL='select bito_portal_private.runtime_pilot_relation_registration_refs($1::uuid,$2::uuid,$3::uuid) as result';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const email=v=>typeof v==='string'&&v.length<=254&&v===v.trim().toLowerCase()&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isOwnProofQuery=s=>s===OWN_PROOF_SQL||s===OWN_REFS_SQL;
export const isCrmProofQuery=s=>s===CRM_PROOF_SQL||s===CRM_REFS_SQL;
export function assertOwnProofQuery(kind,s,v,ref){
 if(kind!=='receipt'||!isOwnProofQuery(s)||!/^[a-z0-9]{20}$/.test(ref??'')||!Array.isArray(v)||v.length!==4||v[0]!=='https://'+ref+'.supabase.co/auth/v1'||!uuid(v[1])||!email(v[2])||!uuid(v[3]))throw Error('Invalid production proof query');
}
export function assertCrmProofQuery(kind,s,v,slot){
 if(kind!=='history'||slot!=='durable-v2'||!isCrmProofQuery(s)||!Array.isArray(v)||v.length!==3||!v.every(uuid))throw Error('Invalid internal proof query');
}
