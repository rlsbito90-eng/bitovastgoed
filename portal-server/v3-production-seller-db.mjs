// Production-only V3 transport. Existing production release checks and the
// authoritative database runtime gate must both pass. No login, grant or
// runtime activation is installed here. Each host receives only its own role.
import postgres from 'postgres';
import {APPROVED_PRODUCTION_IDENTITY,APPROVED_PRODUCTION_TARGETS,PRODUCTION_DOCUMENT_UPLOAD_APPROVED,validateProductionRelease} from './production-boundary.mjs';
import {APPROVED_INTERNAL_TARGET,validateInternalRelease} from './production-internal-db.mjs';
import {isApprovedProductionCA} from './production-db.mjs';
import {assertV3Query} from './v3-staging-ports.mjs';
import {freshVerifiedTransaction} from './fresh-staging-db.mjs';
const identity=APPROVED_PRODUCTION_IDENTITY;
const issuer='https://'+identity.externalProjectRef+'.supabase.co/auth/v1';
const deny=()=>{throw Error('Connect seller production transport closed');};
const flag={seller:'BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED',admin:'BITO_CONNECT_INTERNAL_SELLER_WORKSPACE_ENABLED'};
const passwordKey={seller:'BITO_CONNECT_PRODUCTION_SELLER_DB_PASSWORD',admin:'BITO_CONNECT_INTERNAL_SELLER_DB_PASSWORD'};
const caKey={seller:'BITO_CONNECT_PRODUCTION_CRM_CA',admin:'BITO_CONNECT_INTERNAL_CRM_CA'};
const identitySql='select current_user::text as current_role, session_user::text as login_role, current_database() as db';
const sellerLegalSql='select seller_v3_review.seller_legal_registration($1::text,$2::uuid,$3::text,$4::text::jsonb) as result';
const sellerLegalGate='select seller_v3_review.seller_legal_current($1::text,$2::uuid,$3::text) as allowed';
const dashboardDrillSql='select seller_v3_review.connect_dashboard_drilldown($1::uuid,$2::uuid,$3::text,$4::text) as result';
const dashboardMetrics=new Set(['objects','objectsDraft','objectsPublished','objectsPaused','objectsArchived','interest','viewings','bids','legal']);
const dashboardSql='select seller_v3_review.connect_dashboard_summary($1::uuid,$2::uuid) as result';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const gateSql='select seller_v3_review.runtime_connection_check($1::text,$2::text) as allowed';
function exactlyAllowed(rows){return rows.length===1&&Object.keys(rows[0]).length===1&&rows[0].allowed===true;}
function verifyRole(rows,current,login){if(rows.length!==1||rows[0].current_role!==current||rows[0].login_role!==login||rows[0].db!=='postgres')deny();}
export function validateSellerProductionTransport(kind,env){
 if(kind!=='seller'&&kind!=='admin')deny();
 if(env[flag[kind]]!=='true')deny();
 const release=kind==='seller'?validateProductionRelease(env,APPROVED_PRODUCTION_TARGETS):validateInternalRelease(env,APPROVED_INTERNAL_TARGET);
 if(kind==='admin'&&release.slot!=='durable-v2')deny();
 const other=kind==='seller'?'admin':'seller';
 if(env[passwordKey[other]]!==undefined||env[flag[other]]==='true')deny();
 const password=env[passwordKey[kind]],ca=env[caKey[kind]];
 if(typeof password!=='string'||password.length<32||password.length>256||/\s/.test(password)||!isApprovedProductionCA(ca))deny();
 return Object.freeze({host:identity.crmPoolerHost,port:6543,database:'postgres',username:'bito_v3_'+kind+'_login.'+identity.crmProjectRef,password,ca});
}
export function runSellerProductionCommand(kind,statement,values,begin){
 if(kind!=='seller'&&kind!=='admin')deny();
 if(kind==='seller'&&!PRODUCTION_DOCUMENT_UPLOAD_APPROVED&&typeof statement==='string'&&/\.(?:upload_intake_file|own_intake_files)\(/.test(statement))deny();
 return runV3ProductionCommand(kind,statement,values,begin);
}
export function runDocumentProductionCommand(kind,statement,values,begin){
 if(kind!=='scan'&&kind!=='transfer')deny();
 return runV3ProductionCommand(kind,statement,values,begin);
}
function runV3ProductionCommand(kind,statement,values,begin){
 if(kind==='admin'&&statement===dashboardSql){if(!Array.isArray(values)||values.length!==2||values.some(v=>typeof v!=='string'||!uuid.test(v)))deny();}
 else if(kind==='admin'&&statement===dashboardDrillSql){if(!Array.isArray(values)||values.length!==4||values.slice(0,2).some(v=>typeof v!=='string'||!uuid.test(v))||!dashboardMetrics.has(values[2])||!(values[3]===null||typeof values[3]==='string'&&(values[2]==='legal'?/^[a-z][a-z0-9_]{0,79}$/.test(values[3]):uuid.test(values[3]))))deny();}
 else assertV3Query(kind,statement,values);
 if(kind==='seller'&&values[0]!==issuer)deny();
 if(kind==='admin'&&statement.includes('.approve_application(')&&values[1]!==issuer)deny();
 const params=values.map(v=>v instanceof Uint8Array?Buffer.from(v):v);
 const login='bito_v3_'+kind+'_login',role='bito_v3_'+kind+'_exec';
 return freshVerifiedTransaction(begin,async conn=>{
  verifyRole(await conn.unsafe(identitySql),login,login);
  await conn.unsafe('set local role '+role);
  verifyRole(await conn.unsafe(identitySql),role,login);
  if(!exactlyAllowed(await conn.unsafe(gateSql,[identity.crmProjectRef,kind],{prepare:false})))deny();
 },async conn=>{
  if(kind==='seller'&&statement!==sellerLegalSql&&!exactlyAllowed(await conn.unsafe(sellerLegalGate,params.slice(0,3),{prepare:false})))deny();
  return {rows:await conn.unsafe(statement,params,{prepare:false})};
 });
}
export function createSellerProductionDb(kind,env){
 const cfg=validateSellerProductionTransport(kind,env);
 const sql=postgres({host:cfg.host,port:cfg.port,database:cfg.database,username:cfg.username,password:cfg.password,ssl:{rejectUnauthorized:true,ca:cfg.ca,servername:cfg.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,debug:false,connection:{application_name:'bito-connect-v3-production-'+kind}});
 return Object.freeze({query:(statement,values)=>runSellerProductionCommand(kind,statement,values,fn=>sql.begin(fn)),close:()=>sql.end({timeout:5})});
}

// Separate worker host only: no web ingress or shared seller/admin credentials.
// Its protected deployment pins the same reviewed production release identity.
export function createDocumentProductionDb(kind,env){
 if(kind!=='scan'&&kind!=='transfer')deny();
 if(!PRODUCTION_DOCUMENT_UPLOAD_APPROVED)deny();
 if(!APPROVED_PRODUCTION_TARGETS||Object.entries(identity).some(([k,v])=>APPROVED_PRODUCTION_TARGETS[k]!==v)||
 env.BITO_CONNECT_DOCUMENT_WORKER_ENABLED!=='true'||env.BITO_CONNECT_DOCUMENT_WORKER_CRM_REF!==identity.crmProjectRef||
 env.BITO_CONNECT_DOCUMENT_WORKER_EXTERNAL_REF!==identity.externalProjectRef||
 env.BITO_CONNECT_DOCUMENT_WORKER_POOLER_HOST!==identity.crmPoolerHost||
 !/^[a-f0-9]{40}$/.test(env.BITO_CONNECT_DOCUMENT_WORKER_EXPECTED_COMMIT??'')||
 env.BITO_CONNECT_DOCUMENT_WORKER_COMMIT!==env.BITO_CONNECT_DOCUMENT_WORKER_EXPECTED_COMMIT||
 env.VERCEL!==undefined||env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||
 env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2!==undefined||
 env[passwordKey.seller]!==undefined||env[passwordKey.admin]!==undefined)deny();
 const password=env['BITO_CONNECT_DOCUMENT_WORKER_'+kind.toUpperCase()+'_PASSWORD'];
 const ca=env.BITO_CONNECT_DOCUMENT_WORKER_CRM_CA;
 if(typeof password!=='string'||password.length<32||password.length>256||/\s/.test(password)||!isApprovedProductionCA(ca)||
 env.BITO_CONNECT_DOCUMENT_WORKER_SCAN_PASSWORD===env.BITO_CONNECT_DOCUMENT_WORKER_TRANSFER_PASSWORD)deny();
 const sql=postgres({host:identity.crmPoolerHost,port:6543,database:'postgres',username:'bito_v3_'+kind+'_login.'+identity.crmProjectRef,password,ssl:{rejectUnauthorized:true,ca,servername:identity.crmPoolerHost},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,debug:false,connection:{application_name:'bito-connect-v3-document-'+kind}});
 return Object.freeze({query:(statement,values)=>runDocumentProductionCommand(kind,statement,values,fn=>sql.begin(fn)),close:()=>sql.end({timeout:5})});
}
