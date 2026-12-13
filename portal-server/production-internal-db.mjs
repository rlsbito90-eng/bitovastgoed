// Internal CRM transport, distinct from external production and staging.
import postgres from 'postgres';
import {isCrmProofQuery,assertCrmProofQuery} from './production-legal-proof-queries.mjs';
import {isOperatorProfileQuery,assertOperatorProfileQuery} from './production-operator-profile-queries.mjs';
import {TYPED_RUNTIME_PRODUCTION_APPROVED,PILOT_DOCUMENT_REVIEW_APPROVED,TYPED_RUNTIME_SQL,typedRuntimeReleaseEnabled,isTypedRuntimeQuery,assertTypedRuntimeQuery} from './production-typed-runtime-queries.mjs';
import {freshStagingPortInventory,assertFreshStagingQuery,freshVerifiedTransaction} from './fresh-staging-db.mjs';
import {isApprovedProductionCA} from './production-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from './production-boundary.mjs';
export const INTERNAL_DB_PORTS=Object.freeze(['account','legal','mandate','publication','history','followup','internalBudget']);
export const INTERNAL_BUDGET_SQL='select bito_portal_private.consume_internal_request_budget($1::text) as allowed';
const catalog=freshStagingPortInventory();
const deny=()=>{throw Error('Invalid internal production transport');};
export const DURABLE_INTERNAL_ROLES=Object.freeze({
 account:'bito_portal_v2_account',legal:'bito_portal_v2_legal',mandate:'bito_portal_v2_mandate',
 publication:'bito_portal_v2_publication',history:'bito_portal_v2_history',
 followup:'bito_portal_v2_followup',internalBudget:'bito_portal_v2_budget'
});
export function internalTransportSlot(env){
 const slot=env.BITO_CONNECT_INTERNAL_TRANSPORT_SLOT;
 if(slot===undefined)return 'legacy';
 if(slot!=='durable-v2')deny();
 return slot;
}
function roleOf(k,slot='legacy'){
 if(!INTERNAL_DB_PORTS.includes(k))deny();
 if(slot==='durable-v2')return DURABLE_INTERNAL_ROLES[k];
 if(slot!=='legacy')deny();
 return k==='internalBudget'?'bito_portal_internal_budget':catalog[k]?.role;
}
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...ks].sort().join(',');
const identity=APPROVED_PRODUCTION_IDENTITY;
// Internal release approval is separate from the external portal gate.
// Reviewed internal-only release candidate. Production credentials and the
// separately authorized activation flag must still be provisioned by the owner.
export const INTERNAL_RELEASE_BRANCH='integration/connect-crm-20261208';
export const APPROVED_INTERNAL_TARGET=Object.freeze({
 projectId:'prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh',
 crmOrigin:identity.crmOrigin,crmProjectRef:identity.crmProjectRef,
 crmPoolerHost:identity.crmPoolerHost,externalProjectRef:identity.externalProjectRef
});
export function validateInternalDbConfigs(configs,slot='legacy'){
 if(!exact(configs,INTERNAL_DB_PORTS))deny();
 const result={};
 for(const k of INTERNAL_DB_PORTS){
  const c=configs[k];
  if(!exact(c,['host','port','database','user','password','ca'])||c.host!==identity.crmPoolerHost||c.port!==6543||c.database!=='postgres'||c.user!==roleOf(k,slot)+'.'+identity.crmProjectRef||typeof c.password!=='string'||c.password.length<32||c.password.length>256||/\s/.test(c.password)||!isApprovedProductionCA(c.ca))deny();
  result[k]=Object.freeze({...c});
 }
 if(new Set(INTERNAL_DB_PORTS.map(k=>result[k].password)).size!==INTERNAL_DB_PORTS.length)deny();
 return Object.freeze(result);
}
export function assertInternalProductionQuery(kind,statement,values,slot='legacy',typedRelease=false){
 if(!INTERNAL_DB_PORTS.includes(kind))deny();
 if(kind==='internalBudget'){
  if(statement!==INTERNAL_BUDGET_SQL||!Array.isArray(values)||values.length!==1||typeof values[0]!=='string'||!/^[a-f0-9]{64}$/.test(values[0]))deny();
 }else if(isCrmProofQuery(statement)){assertCrmProofQuery(kind,statement,values,slot);}
 else if(isOperatorProfileQuery(statement)){assertOperatorProfileQuery(kind,statement,values,slot);}
 else if(isTypedRuntimeQuery(statement)){if(!TYPED_RUNTIME_PRODUCTION_APPROVED||typedRelease!==true||(statement===TYPED_RUNTIME_SQL.documentReview&&!PILOT_DOCUMENT_REVIEW_APPROVED))deny();assertTypedRuntimeQuery(kind,statement,values,slot);}
 else{
  assertFreshStagingQuery(kind,statement,values);
  // Separate approval is required even if a future HTTP caller is miswired.
  if(statement.includes('runtime_activate_platform_document('))deny();
  if(kind==='mandate'){
   let cmd;try{cmd=JSON.parse(values[1]);}catch{deny();}
   if(!cmd||typeof cmd!=='object'||Array.isArray(cmd)||cmd.actie==='uitnodigen'||values[2]!==null)deny();
  }
 }
}
export function runInternalProductionCommand({kind,statement,values,begin,slot='legacy',typedRelease=false}){
 assertInternalProductionQuery(kind,statement,values,slot,typedRelease);
 const role=roleOf(kind,slot);
 return freshVerifiedTransaction(begin,async conn=>{
  const rows=await conn.unsafe('select current_user::text as current_role,session_user::text as login_role,current_database() as db');
  if(rows.length!==1||rows[0].current_role!==role||rows[0].login_role!==role||rows[0].db!=='postgres')deny();
 },async conn=>({rows:await conn.unsafe(statement,values,{prepare:false})}));
}
export function validateInternalRelease(env,record){
 if(!exact(record,['projectId','crmOrigin','crmProjectRef','crmPoolerHost','externalProjectRef'])||
 record.projectId!=='prj_oU7EipRl3D0tgO8RN1Wowv2rHhbh'||record.crmOrigin!==identity.crmOrigin||record.crmProjectRef!==identity.crmProjectRef||record.crmPoolerHost!==identity.crmPoolerHost||record.externalProjectRef!==identity.externalProjectRef)deny();
 const commit=env.BITO_CONNECT_INTERNAL_EXPECTED_COMMIT;
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||env.VERCEL_PROJECT_ID!==record.projectId||env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||env.VERCEL_GIT_COMMIT_REF!==INTERNAL_RELEASE_BRANCH||!/^[a-f0-9]{40}$/.test(commit??'')||env.VERCEL_GIT_COMMIT_SHA!==commit||env.BITO_CONNECT_INTERNAL_ENABLED!=='true'||env.BITO_CONNECT_INTERNAL_CRM_REF!==record.crmProjectRef||env.BITO_CONNECT_INTERNAL_CRM_POOLER_HOST!==record.crmPoolerHost||env.BITO_CONNECT_INTERNAL_EXTERNAL_REF!==record.externalProjectRef||env.BITO_CONNECT_INTERNAL_ORIGIN!==record.crmOrigin||Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_')&&(/ACCEPTANCE|PREVIEW|CONNECTION_PROBE|UX_REVIEW|PRODUCTION_PROOF|INTERNAL_PROOF/.test(k))&&env[k]!==undefined))deny();
 return Object.freeze({...record,commit,slot:internalTransportSlot(env)});
}
export function createInternalProductionDbFactories(env){
 let dbs;
 return Object.freeze({
  createDbs(){
   const release=validateInternalRelease(env,APPROVED_INTERNAL_TARGET),{slot}=release;
   const typedRelease=typedRuntimeReleaseEnabled(env,release);
   if(dbs)return dbs;
   // A deployment may use exactly one credential generation; never silently
   // fall back to the old password bundle if the new one is unavailable.
   const bundle=slot==='durable-v2'?'BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2':'BITO_CONNECT_INTERNAL_PORT_PASSWORDS';
   const other=slot==='durable-v2'?'BITO_CONNECT_INTERNAL_PORT_PASSWORDS':'BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2';
   if(env[other]!==undefined)deny();
   let passwords;try{passwords=JSON.parse(env[bundle]??'');}catch{deny();}
   if(!exact(passwords,INTERNAL_DB_PORTS))deny();
   // Reject accidental co-location of the external transport credential bundle.
   if(env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PORT_PASSWORDS!==undefined)deny();
   const configs=validateInternalDbConfigs(Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,{host:identity.crmPoolerHost,port:6543,database:'postgres',user:roleOf(k,slot)+'.'+identity.crmProjectRef,password:passwords[k],ca:env.BITO_CONNECT_INTERNAL_CRM_CA}])),slot);
   dbs=Object.freeze(Object.fromEntries(INTERNAL_DB_PORTS.map(k=>{
    const c=configs[k],sql=postgres({host:c.host,port:c.port,database:c.database,username:c.user,password:c.password,ssl:{rejectUnauthorized:true,ca:c.ca,servername:c.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{application_name:'bito-connect-internal-'+k},debug:false});
    return [k,Object.freeze({query:(statement,values)=>runInternalProductionCommand({kind:k,statement,values,slot,typedRelease,begin:fn=>sql.begin(fn)}),close:()=>sql.end({timeout:5})})];
   })));
   return dbs;
  },
  async close(){await Promise.allSettled(Object.values(dbs??{}).map(db=>db.close()));}
 });
}
