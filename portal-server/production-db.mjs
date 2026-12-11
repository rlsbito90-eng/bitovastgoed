// Separate production DB adapter. Does not change staging's target validation.
// No login is created, no database connection is made by importing this file.
import postgres from 'postgres';
import {isOwnProofQuery,assertOwnProofQuery} from './production-legal-proof-queries.mjs';
import {X509Certificate} from 'node:crypto';
import {freshStagingPortInventory,assertFreshStagingQuery,freshVerifiedTransaction} from './fresh-staging-db.mjs';
import {APPROVED_PRODUCTION_TARGETS,validateProductionRelease} from './production-boundary.mjs';
const catalog=freshStagingPortInventory();
export const PRODUCTION_EXTERNAL_PORTS=Object.freeze(['status','live','session','budget','offer','action','terms','onboarding','receipt','seller','preferences']);
export const PRODUCTION_DB_PORTS=Object.freeze(['activation',...PRODUCTION_EXTERNAL_PORTS]);
export const PILOT_ONBOARDING_SQL='select bito_portal_private.runtime_pilot_onboarding($1::text,$2::text,$3::text::jsonb) as result';
export const ACTIVATION_SQL='select bito_portal_private.runtime_production_activation($1::text) as allowed';
const pooler=/^aws-[0-9]+-[a-z]{2}-[a-z]+-[0-9]+\.pooler\.supabase\.com$/;
const roleOf=k=>k==='activation'?'bito_portal_production_gate':catalog[k]?.role;
const deny=()=>{throw Error('Invalid production transport configuration');};
const exactKeys=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...ks].sort().join(',');
// Exact public root checked against both previous project configurations
// and verified with OpenSSL on 7 December 2026. A future CA rotation
// requires reviewed source and environment changes, not trust expansion.
export const PRODUCTION_CA_FINGERPRINT='80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA';
export function isApprovedProductionCA(value,at=Date.now()){
 if(typeof value!=='string'||value.length>65536||!Number.isFinite(at)||!/^-----BEGIN CERTIFICATE-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n)+-----END CERTIFICATE-----\s*$/.test(value))return false;
 try{
  const c=new X509Certificate(value);
  return c.ca&&c.fingerprint256===PRODUCTION_CA_FINGERPRINT&&c.checkIssued(c)&&c.verify(c.publicKey)&&at>=Date.parse(c.validFrom)&&at<Date.parse(c.validTo);
 }catch{return false;}
}
const password=v=>typeof v==='string'&&v.length>=32&&v.length<=256&&!/\s/.test(v);
// Pure review helper. Runtime factories below require the source-approved targets.
export function validateProductionDbConfigs(release,configs){
 if(!release||!/^[a-z0-9]{20}$/.test(release.crmProjectRef)||!/^[a-z0-9]{20}$/.test(release.externalProjectRef)||release.crmProjectRef===release.externalProjectRef||!pooler.test(release.crmPoolerHost)||!pooler.test(release.externalPoolerHost)||!exactKeys(configs,PRODUCTION_DB_PORTS))deny();
 const result={};
 for(const k of PRODUCTION_DB_PORTS){
  const c=configs[k],ref=k==='session'?release.externalProjectRef:release.crmProjectRef;
  if(!exactKeys(c,['host','port','database','user','password','ca'])||c.host!==(k==='session'?release.externalPoolerHost:release.crmPoolerHost)||c.port!==6543||c.database!=='postgres'||c.user!==roleOf(k)+'.'+ref||!password(c.password)||!isApprovedProductionCA(c.ca))deny();
  result[k]=Object.freeze({...c});
 }
 if(new Set(PRODUCTION_DB_PORTS.map(k=>result[k].password)).size!==PRODUCTION_DB_PORTS.length)deny();
 return Object.freeze(result);
}
export function assertProductionQuery(kind,statement,values,externalProjectRef){
 if(!PRODUCTION_DB_PORTS.includes(kind))deny();
 if(kind==='activation'){
  if(statement!==ACTIVATION_SQL||!Array.isArray(values)||values.length!==1||values[0]!=='https://'+externalProjectRef+'.supabase.co/auth/v1')deny();
 }else if(kind==='onboarding'&&statement===PILOT_ONBOARDING_SQL){
  if(!Array.isArray(values)||values.length!==3||values[0]!=='https://'+externalProjectRef+'.supabase.co/auth/v1'||typeof values[1]!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(values[1])||typeof values[2]!=='string'||Buffer.byteLength(values[2])>8192)deny();
 }else if(isOwnProofQuery(statement)){assertOwnProofQuery(kind,statement,values,externalProjectRef);}
 else assertFreshStagingQuery(kind,statement,values);
}
// Same transaction verifies effective and login roles before a fixed command.
// No generic query, no retries after command dispatch, no cross-role fallback.
export function runProductionCommand({kind,externalProjectRef,statement,values,begin}){
 assertProductionQuery(kind,statement,values,externalProjectRef);
 const role=roleOf(kind);
 return freshVerifiedTransaction(begin,async conn=>{
  const rows=await conn.unsafe('select current_user::text as current_role,session_user::text as login_role,current_database() as db');
  if(rows.length!==1||rows[0].current_role!==role||rows[0].login_role!==role||rows[0].db!=='postgres')deny();
 },async conn=>({rows:await conn.unsafe(statement,values,{prepare:false})}));
}
function createDb(kind,cfg,release){
 const sql=postgres({host:cfg.host,port:cfg.port,database:cfg.database,username:cfg.user,password:cfg.password,ssl:{rejectUnauthorized:true,ca:cfg.ca,servername:cfg.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{application_name:'bito-connect-production-'+kind},debug:false});
 return Object.freeze({query:(statement,values)=>runProductionCommand({kind,externalProjectRef:release.externalProjectRef,statement,values,begin:fn=>sql.begin(fn)}),close:()=>sql.end({timeout:5})});
}
// All twelve credentials validated before creating even the activation client.
// Transaction pooler over TLS. Exact pooler addresses are source-reviewed and
// pinned independently in the environment. No arbitrary host or DSN override.
export function createProductionDbFactories(env){
 let batch;
 function verified(release){
  const approved=validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS);
  if(!release||Object.keys(approved).some(k=>release[k]!==approved[k]))deny();
  const identity=JSON.stringify(approved);
  if(batch){if(batch.identity!==identity)deny();return batch;}
  let passwords;
  try{passwords=JSON.parse(env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS??'');}catch{deny();}
  if(!exactKeys(passwords,PRODUCTION_DB_PORTS))deny();
  const configs=Object.fromEntries(PRODUCTION_DB_PORTS.map(k=>[k,{host:k==='session'?approved.externalPoolerHost:approved.crmPoolerHost,port:6543,database:'postgres',user:roleOf(k)+'.'+(k==='session'?approved.externalProjectRef:approved.crmProjectRef),password:passwords[k],ca:k==='session'?env.BITO_CONNECT_PRODUCTION_EXTERNAL_CA:env.BITO_CONNECT_PRODUCTION_CRM_CA}]));
  batch={identity,approved,configs:validateProductionDbConfigs(approved,configs)};
  return batch;
 }
 let gate,external;
 return Object.freeze({
  createActivationDb(release){const b=verified(release);return gate??=(createDb('activation',b.configs.activation,b.approved));},
  createDbs(release){const b=verified(release);return external??=Object.freeze(Object.fromEntries(PRODUCTION_EXTERNAL_PORTS.map(k=>[k,createDb(k,b.configs[k],b.approved)])));},
  async close(){await Promise.allSettled([...(gate?[gate]:[]),...Object.values(external??{})].map(db=>db.close()));}
 });
}
