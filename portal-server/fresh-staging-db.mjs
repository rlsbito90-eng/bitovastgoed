import postgres from 'postgres';

// Only fixed, reviewed statements. These are intended staging login names,
// not roles that this module creates. No default project, DSN or credentials.
const ports=Object.freeze({
 live:{role:'bito_portal_live_access',queries:[
  ['select bito_portal_private.runtime_v1_live_access($1::text,$2::text,$3::text) as allowed',3]]},
 receipt:{role:'bito_portal_receipt_reader',queries:[
  ['select bito_portal_private.runtime_v1_own_receipts($1::text,$2::text,$3::text,$4::uuid,$5::uuid) as result',5]]},
 history:{role:'bito_portal_internal_history',queries:[
  ['select bito_portal_private.runtime_relation_receipts($1::uuid,$2::uuid,$3::uuid,$4::uuid) as result',4],
  ['select bito_portal_private.runtime_agreement_history($1::uuid,$2::text::jsonb) as result',2]]},
 account:{role:'bito_portal_account_admin',queries:[
  ['select bito_portal_private.runtime_internal_session_exists($1::uuid,$2::uuid) as allowed',2],
  ["select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result",2],
  ["select bito_portal_private.runtime_inbox_contacts($1::uuid,$2::uuid,$3::integer,$4::text) as result",4],
  ["select bito_portal_private.runtime_inbox_transition($1::uuid,$2::uuid,$3::integer,$4::text) as result",4],
  ["select bito_portal_private.runtime_onboarding_review_read($1::uuid,$2::uuid) as result",2],
  ["select bito_portal_private.runtime_reactivation_read($1::uuid,$2::uuid) as result",2],
  ["select bito_portal_private.runtime_request_onboarding_correction($1::uuid,$2::text::jsonb) as result",2],
  ["select bito_portal_private.runtime_onboarding_review_identity($1::uuid,$2::uuid,$3::integer) as result",3],
  ["select bito_portal_private.runtime_reactivation_identity($1::uuid,$2::uuid,$3::integer) as result",3],
  ["select bito_portal_private.runtime_approve_verified_source($1::uuid,$2::text::jsonb,$3::text) as result",3],
  ["select bito_portal_private.runtime_reactivate_verified_source($1::uuid,$2::text::jsonb,$3::text) as result",3],
  ['select bito_portal_private.runtime_contact_control_read($1::uuid,$2::uuid,$3::uuid) as result',3],
  ['select bito_portal_private.runtime_contact_control($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::boolean,$6::text) as result',6]]},
 legal:{role:'bito_portal_legal_admin',queries:[
  ["select bito_portal_private.runtime_template_admin($1::uuid,$2::text::jsonb) as result",2],
  ["select bito_portal_private.runtime_template_history($1::uuid,$2::text) as result",2],
  ["select bito_portal_private.runtime_document_release($1::uuid,$2::text,$3::integer,$4::uuid,$5::uuid) as result",5],
  ["select bito_portal_private.runtime_platform_activation_status($1::uuid) as result",1],
  ["select bito_portal_private.runtime_activate_platform_document($1::uuid,$2::uuid,$3::uuid,$4::text) as result",4],
  ["select bito_portal_private.runtime_object_config($1::uuid,$2::text::jsonb) as result",2]]},
 mandate:{role:'bito_portal_mandate_admin',queries:[
  ["select bito_portal_private.runtime_mandate_invites($1::uuid,$2::text::jsonb,$3::text) as result",3]]},
 seller:{role:'bito_portal_seller_worker',queries:[
  ["select bito_portal_private.runtime_seller_mandate_link($1::text,$2::text::jsonb) as result",2]]},
 publication:{role:'bito_portal_internal_publication',queries:[
  ['select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as result',3]]},
 session:{role:'bito_portal_external_session',queries:[
  ['select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed',2]]},
 followup:{role:'bito_portal_internal_followup',queries:[
  ['select bito_portal_private.runtime_interest_followups($1::uuid,$2::text::jsonb) as result',2]]},
 brochure:{role:'bito_portal_brochure_generator',queries:[
  ['select bito_portal_private.runtime_brochure_input($1::uuid,$2::integer) as payload',2],
  ['select data from bito_portal_private.runtime_brochure_image($1::uuid,$2::integer,$3::uuid,$4::text)',4],
  ['select bito_portal_private.runtime_store_brochure($1::uuid,$2::integer,$3::uuid,$4::text,$5::bytea) as saved',5],
  ['select id,revision,lease from bito_portal_private.runtime_claim_brochure_job()',0],
  ['select bito_portal_private.runtime_finish_brochure_job($1::uuid,$2::integer,$3::uuid) as status',3]]},
 media:{role:'bito_portal_media_worker',queries:[
  ['select bito_portal_private.runtime_media_source($1::uuid,$2::uuid,$3::integer,$4::text,$5::uuid) as result',5],
  ['select bito_portal_private.runtime_store_prepared_media($1::uuid,$2::uuid,$3::integer,$4::text,$5::uuid,$6::text::jsonb,$7::text,$8::bytea) as result',8]]},
 mandateTasks:{role:'bito_portal_mandate_task_worker',queries:[
  ['select bito_portal_private.sweep_mandate_renewal_tasks($1::uuid,$2::integer) as result',2]]},
 accountNotifications:{role:'bito_portal_account_notification_worker',queries:[
  ['select bito_portal_private.sync_account_review_notifications($1::uuid,$2::integer) as result',2]]},
 mailPreview:{role:'bito_portal_mail_preview',queries:[
  ['select bito_portal_private.preview_offer_mail_key($1::text,$2::text,$3::text,$4::text,$5::uuid) as result',5]]},
 status:{role:'bito_portal_registration',queries:[
  ['select status,toegang from bito_portal_private.runtime_account_status($1::text,$2::text)',2]]},
 offer:{role:'bito_portal_offer_reader',queries:[
  ['select item from bito_portal_private.runtime_v1_offer_page($1::text,$2::text,$3::text,$4::uuid,$5::integer)',5],
  ['select bito_portal_private.runtime_v1_offer_detail($1::text,$2::text,$3::text,$4::uuid) as item',4],
  ['select mime,data from bito_portal_private.runtime_v1_media($1::text,$2::text,$3::text,$4::uuid,$5::integer,$6::uuid)',6],
  ['select data from bito_portal_private.runtime_v1_brochure($1::text,$2::text,$3::text,$4::uuid,$5::integer)',5]]},
 action:{role:'bito_portal_action_worker',queries:[
  ['select bito_portal_private.runtime_v1_action($1::text,$2::text,$3::text,$4::text::jsonb) as result',4]]},
 preferences:{role:'bito_portal_preferences_worker',queries:[
  ['select bito_portal_private.runtime_offer_email_preferences($1::text,$2::text,$3::text,$4::text::jsonb) as result',4]]},
 budget:{role:'bito_portal_budget_worker',queries:[
  ['select bito_portal_private.consume_request_budget($1::text,$2::text) as allowed',2]]},
 terms:{role:'bito_portal_terms_worker',queries:[
  ['select bito_portal_private.runtime_v1_terms($1::text,$2::text,$3::text,$4::text,$5::text::jsonb) as result',5]]},
 onboarding:{role:'bito_portal_onboarding_worker',queries:[
  ['select bito_portal_private.runtime_onboarding_nda($1::text,$2::text,$3::text::jsonb) as result',3]]}
});
// A read-only structural projection for deployment preflight and CI; no credentials.
export function freshStagingPortInventory(){
 return Object.freeze(Object.fromEntries(Object.entries(ports).map(([k,v])=>[k,Object.freeze({role:v.role,queries:Object.freeze(v.queries.map(q=>Object.freeze([...q])))})])));
}
const ref=/^[a-z0-9]{20}$/;
export function validateFreshStagingDb(kind,cfg){
 const spec=Object.hasOwn(ports,kind)?ports[kind]:null;
 const project=kind==='session'?cfg?.externalProjectRef:cfg?.projectRef;
 const direct=cfg?.transport===undefined&&cfg?.host==='db.'+project+'.supabase.co'&&cfg?.user===spec?.role;
 // Hosted rehearsal pair only; not a generic DNS/DSN override. Session mode
 // binds pooler login to role.project_ref and still checks actual SQL identity.
 const pooled=(cfg?.transport==='session-pooler'&&cfg?.port===5432||cfg?.transport==='transaction-pooler'&&cfg?.port===6543&&Object.hasOwn(ports,kind)&&FRESH_HTTP_DB_KINDS.includes(kind))&&cfg?.projectRef==='omdxaxicsolspjzbsjfb'&&
 cfg?.externalProjectRef==='qjidjzhqftohhfuqlsbj'&&/^aws-[0-9]+-eu-north-1\.pooler\.supabase\.com$/.test(cfg?.host??'')&&
 cfg?.user===spec?.role+'.'+project;
 if(!spec||!cfg||cfg.environment!=='staging'||cfg.enabled!==true||
 !ref.test(cfg.projectRef??'')||!Array.isArray(cfg.approvedStagingProjectRefs)||!Array.isArray(cfg.reservedProjectRefs)||
 cfg.approvedStagingProjectRefs.length!==2||new Set(cfg.approvedStagingProjectRefs).size!==2||
 !cfg.reservedProjectRefs.length||![...cfg.approvedStagingProjectRefs,...cfg.reservedProjectRefs].every(x=>ref.test(x))||
 cfg.approvedStagingProjectRefs.some(x=>cfg.reservedProjectRefs.includes(x))||
 !ref.test(cfg.externalProjectRef??'')||cfg.externalProjectRef===cfg.projectRef||
 !cfg.approvedStagingProjectRefs.includes(cfg.projectRef)||!cfg.approvedStagingProjectRefs.includes(cfg.externalProjectRef)||
 (!direct&&!pooled)||(direct&&cfg.port!==5432)||cfg.database!=='postgres'||
 typeof cfg.password!=='string'||cfg.password.length<16||
 typeof cfg.ca!=='string'||!cfg.ca.includes('BEGIN CERTIFICATE'))throw Error('Invalid isolated staging database configuration');
 return spec.role;
}
// Query validation is intentionally independent of network initialization.
export function assertFreshStagingQuery(kind,statement,values){
 const spec=Object.hasOwn(ports,kind)?ports[kind]:null;
 const match=spec?.queries.find(([sql])=>sql===statement);
 if(!match||!Array.isArray(values)||values.length!==match[1]||
 values.some((v,i)=>(kind==='media'&&match[1]===8&&i===7)||(kind==='brochure'&&match[1]===5&&i===4)?!(Buffer.isBuffer(v)&&v.byteLength>=(kind==='brochure'?5:8)&&v.byteLength<=20*1024*1024):v!==null&&typeof v!=='boolean'&&!(typeof v==='string'&&Buffer.byteLength(v)<=65536)&&!(typeof v==='number'&&Number.isSafeInteger(v))))throw Error('Unsupported staging operation');
}
/** Bound a transient Supavisor credential-cache retry to the connection proof.
 * Never retry a database command or an uncertain transaction result. */
export async function reserveFreshVerified(reserve,verify,delay=ms=>new Promise(r=>setTimeout(r,ms))){
 for(let attempt=0;attempt<2;attempt++){
  let conn;
  try{conn=await reserve();await verify(conn);return conn;}
  catch(error){
   if(conn)conn.release();
   if(attempt!==0||!['28P01','ECHECKOUTFAILED'].includes(error?.code))throw error;
   await delay(2000);
  }
 }
 throw Error('Unreachable connection retry');
}
/** Transaction-mode poolers can change physical backends between transactions.
 * Prove role and database inside the same transaction as the allowed command.
 * Do not replay a dispatched command, even when commit outcome is uncertain. */
export async function freshVerifiedTransaction(begin,verify,execute){
 return await begin(async conn=>{
  await conn.unsafe("set local statement_timeout = '5s'");
  await verify(conn);
  return await execute(conn);
 });
}
export function createFreshStagingDb(kind,cfg){
 const role=validateFreshStagingDb(kind,cfg);
 const database=cfg.database,transactional=cfg.transport==='transaction-pooler';
 const sql=postgres({host:cfg.host,port:cfg.port,database:cfg.database,username:cfg.user,password:cfg.password,ssl:{rejectUnauthorized:true,ca:cfg.ca,servername:cfg.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:transactional?{application_name:'bito-connect-fresh-'+kind}:{statement_timeout:5000,application_name:'bito-connect-fresh-'+kind},debug:false});
 async function verifyIdentity(conn){
  const roles=await conn`select current_user::text as current_role,session_user::text as login_role,current_database() as db`;
  if(roles.length!==1||roles[0].current_role!==role||roles[0].login_role!==role||roles[0].db!==database)throw Error('Unexpected staging connection');
 }
 return {async query(statement,values){
  assertFreshStagingQuery(kind,statement,values);
  if(transactional)return await freshVerifiedTransaction(fn=>sql.begin(fn),verifyIdentity,async conn=>({rows:await conn.unsafe(statement,values,{prepare:false})}));
  // Only reservation/identity proof can retry. A dispatched command never does.
  const conn=await reserveFreshVerified(()=>sql.reserve(),verifyIdentity);
  try{return {rows:await conn.unsafe(statement,values,{prepare:false})};}
  finally{conn.release();}
 },async probeConnection(){
  if(transactional){await freshVerifiedTransaction(fn=>sql.begin(fn),verifyIdentity,async()=>true);return;}
  const conn=await reserveFreshVerified(()=>sql.reserve(),verifyIdentity);
  conn.release();
 },async close(){await sql.end({timeout:5});}};
}

/** Validate the complete server configuration before constructing any client.
 * No cloud connection is opened here; postgres clients connect lazily.
 * The caller still needs approved actual targets, secrets and ingress.
 */
export const FRESH_HTTP_DB_KINDS=Object.freeze(['status','live','session','budget','offer','action','terms','onboarding','receipt','history','account','legal','mandate','seller','publication','followup','preferences']);
export const FRESH_WORKER_DB_KINDS=Object.freeze(['media','brochure','mandateTasks','accountNotifications','mailPreview']);
export const FRESH_ALL_DB_KINDS=Object.freeze([...FRESH_HTTP_DB_KINDS,...FRESH_WORKER_DB_KINDS]);
function validateDbBatch(configs,kinds){
 if(!configs||Object.keys(configs).length!==kinds.length||kinds.some(k=>!Object.hasOwn(configs,k)))throw Error('Incomplete fresh HTTP database configuration');
 const first=configs.status;
 for(const k of kinds){
  const cfg=configs[k];
  validateFreshStagingDb(k,cfg);
  if(cfg.projectRef!==first.projectRef||cfg.externalProjectRef!==first.externalProjectRef||cfg.transport!==first.transport||
  (k!=='session'&&cfg.host!==first.host)||
  JSON.stringify([...cfg.approvedStagingProjectRefs].sort())!==JSON.stringify([...first.approvedStagingProjectRefs].sort())||
  JSON.stringify([...cfg.reservedProjectRefs].sort())!==JSON.stringify([...first.reservedProjectRefs].sort()))throw Error('Inconsistent fresh HTTP targets');
 }
 if(new Set(kinds.map(k=>configs[k].password)).size!==kinds.length)throw Error('Shared fresh HTTP credentials');
}
export function validateFreshHttpDbConfigs(configs){validateDbBatch(configs,FRESH_HTTP_DB_KINDS);}
export function validateFreshAllDbConfigs(configs){validateDbBatch(configs,FRESH_ALL_DB_KINDS);}
export function createFreshHttpDbs(configs){
 validateFreshHttpDbConfigs(configs);
 const dbs=Object.freeze(Object.fromEntries(FRESH_HTTP_DB_KINDS.map(k=>[k,createFreshStagingDb(k,configs[k])])));
 return {dbs,async close(){await Promise.allSettled(Object.values(dbs).map(db=>db.close()));}};
}
