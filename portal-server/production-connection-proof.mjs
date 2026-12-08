// Review-only connection diagnostic; not wired into any HTTP route or build.
import postgres from 'postgres';
import {APPROVED_PRODUCTION_IDENTITY} from './production-boundary.mjs';
import {PRODUCTION_DB_PORTS,validateProductionDbConfigs,ACTIVATION_SQL} from './production-db.mjs';
import {freshStagingPortInventory} from './fresh-staging-db.mjs';
const catalog=freshStagingPortInventory();
const identity=APPROVED_PRODUCTION_IDENTITY;
const roleOf=k=>k==='activation'?'bito_portal_production_gate':catalog[k]?.role;
const deny=()=>{throw Error('Closed production connection proof rejected');};
const SHA=/^[a-f0-9]{40}$/;
const probeKey='BITO_CONNECT_PRODUCTION_PROOF_';
const identitySQL='select current_user::text as current_role,session_user::text as login_role,current_database() as db';
const sessionSQL='select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed';
const nil='00000000-0000-0000-0000-000000000000';
// Explicit expiry and exact deployment identity; no application activation.
// A future host must additionally enforce Deployment Protection and be
// independently approved. No config value is returned to the caller.
export function readClosedProofConfig(env,kind,now=Date.now()){
 if(!PRODUCTION_DB_PORTS.includes(kind)||!Number.isFinite(now)||
 env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_TARGET_ENV!=='production'||
 env.VERCEL_PROJECT_ID!==identity.projectId||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
 env.VERCEL_GIT_COMMIT_REF!=='feat/connect-investor-ux-v1'||
 !SHA.test(env[probeKey+'COMMIT']??'')||env.VERCEL_GIT_COMMIT_SHA!==env[probeKey+'COMMIT']||
 env.BITO_CONNECT_PRODUCTION_ENABLED!=='false'||
 env[probeKey+'ENABLED']!=='true'||
 env.BITO_CONNECT_PRODUCTION_CRM_REF!==identity.crmProjectRef||
 env.BITO_CONNECT_PRODUCTION_EXTERNAL_REF!==identity.externalProjectRef||
 env.BITO_CONNECT_PRODUCTION_ORIGIN!==identity.portalOrigin||
 env.BITO_CONNECT_PRODUCTION_CRM_POOLER_HOST!==identity.crmPoolerHost||
 env.BITO_CONNECT_PRODUCTION_EXTERNAL_POOLER_HOST!==identity.externalPoolerHost||
 Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_')&&(/ACCEPTANCE|PREVIEW|CONNECTION_PROBE|UX_REVIEW/.test(k))&&env[k]!==undefined))deny();
 const expires=Number(env[probeKey+'EXPIRES_MS']);
 if(!Number.isSafeInteger(expires)||expires<=now||expires-now>15*60*1000)deny();
 let passwords;try{passwords=JSON.parse(env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS??'');}catch{deny();}
 if(!passwords||Object.keys(passwords).sort().join(',')!==[...PRODUCTION_DB_PORTS].sort().join(','))deny();
 const configs=Object.fromEntries(PRODUCTION_DB_PORTS.map(k=>[k,{
 host:k==='session'?identity.externalPoolerHost:identity.crmPoolerHost,port:6543,database:'postgres',
 user:roleOf(k)+'.'+(k==='session'?identity.externalProjectRef:identity.crmProjectRef),
 password:passwords[k],ca:k==='session'?env.BITO_CONNECT_PRODUCTION_EXTERNAL_CA:env.BITO_CONNECT_PRODUCTION_CRM_CA
 }]));
 return validateProductionDbConfigs(identity,configs)[kind];
}
function open(cfg,kind){
 return postgres({host:cfg.host,port:cfg.port,database:cfg.database,username:cfg.user,password:cfg.password,
 ssl:{rejectUnauthorized:true,ca:cfg.ca,servername:cfg.host},max:1,prepare:false,
 connect_timeout:8,idle_timeout:5,max_lifetime:30,connection:{application_name:'bito-connect-closed-proof-'+kind},debug:false});
}
export async function proveClosedProductionConnection(env,kind,{connect=open,now=Date.now()}={}){
 let client;
 try{
  const cfg=readClosedProofConfig(env,kind,now);
  client=connect(cfg,kind);
  await client.begin(async tx=>{
   await tx.unsafe('set transaction read only');
   await tx.unsafe("set local statement_timeout = '5s'");
   const rows=await tx.unsafe(identitySQL);
   if(rows.length!==1||rows[0].current_role!==roleOf(kind)||rows[0].login_role!==roleOf(kind)||rows[0].db!=='postgres')deny();
   if(kind==='activation'){
    const rows=await tx.unsafe(ACTIVATION_SQL,['https://'+identity.externalProjectRef+'.supabase.co/auth/v1'],{prepare:false});
    if(rows.length!==1||rows[0].allowed!==false)deny();
   }else if(kind==='session'){
    const rows=await tx.unsafe(sessionSQL,[nil,nil],{prepare:false});
    if(rows.length!==1||rows[0].allowed!==false)deny();
   }
  });
  await client.end({timeout:5});client=undefined;
  return {ok:true,kind,identityVerified:true,readOnly:true,closedGateVerified:kind==='activation',negativeSessionVerified:kind==='session'};
 }catch{return {ok:false};}
 finally{if(client)try{await client.end({timeout:5});}catch{}}
}
