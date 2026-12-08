// Temporary read-only proof library; never import into the ordinary CRM runtime.
import postgres from 'postgres';
import {INTERNAL_DB_PORTS,validateInternalDbConfigs} from './production-internal-db.mjs';
import {freshStagingPortInventory} from './fresh-staging-db.mjs';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
const catalog=freshStagingPortInventory();
const role=k=>k==='internalBudget'?'bito_portal_internal_budget':catalog[k]?.role;
const deny=()=>{throw Error('Internal proof rejected');};
const nil='00000000-0000-0000-0000-000000000000';
const accountSession='select bito_portal_private.runtime_internal_session_exists($1::uuid,$2::uuid) as allowed';
const sqlIdentity='select current_user::text as current_role,session_user::text as login_role,current_database() as db';
// Existing separately protected Vercel project. Preview only, no domain promotion.
// This proves Vercel-to-CRM pooler connectivity, not the live CRM edge.
const project='prj_QMx7ArR38iYAz1WApdqKYqWBOzkn';
export function readInternalProofConfig(env,kind,now=Date.now()){
 if(!INTERNAL_DB_PORTS.includes(kind)||!Number.isFinite(now)||
 env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_TARGET_ENV!=='preview'||env.VERCEL_PROJECT_ID!==project||
 env.VERCEL_GIT_PROVIDER!=='github'||env.VERCEL_GIT_REPO_OWNER!=='rlsbito90-eng'||env.VERCEL_GIT_REPO_SLUG!=='bitovastgoed'||
 env.VERCEL_GIT_COMMIT_REF!=='integration/connect-crm-20261208'||!(/^[a-f0-9]{40}$/).test(env.BITO_CONNECT_INTERNAL_PROOF_COMMIT??'')||env.VERCEL_GIT_COMMIT_SHA!==env.BITO_CONNECT_INTERNAL_PROOF_COMMIT||
 env.BITO_CONNECT_INTERNAL_ENABLED!=='false'||env.BITO_CONNECT_PRODUCTION_ENABLED!=='false'||env.BITO_CONNECT_INTERNAL_PROOF_ENABLED!=='true'||
 env.BITO_CONNECT_INTERNAL_CRM_REF!==identity.crmProjectRef||env.BITO_CONNECT_INTERNAL_CRM_POOLER_HOST!==identity.crmPoolerHost||
 env.BITO_CONNECT_INTERNAL_EXTERNAL_REF!==identity.externalProjectRef||env.BITO_CONNECT_INTERNAL_ORIGIN!==identity.crmOrigin||
 env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_INTERNAL_DIRECTORY_SECRET!==undefined||
 Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_')&&(/ACCEPTANCE|PREVIEW|CONNECTION_PROBE|UX_REVIEW|PRODUCTION_PROOF/.test(k))&&env[k]!==undefined))deny();
 const expires=Number(env.BITO_CONNECT_INTERNAL_PROOF_EXPIRES_MS);
 if(!Number.isSafeInteger(expires)||expires<=now||expires-now>15*60*1000)deny();
 let passwords;try{passwords=JSON.parse(env.BITO_CONNECT_INTERNAL_PROOF_PASSWORDS??'');}catch{deny();}
 if(!passwords||Object.keys(passwords).sort().join(',')!==[...INTERNAL_DB_PORTS].sort().join(','))deny();
 const all=Object.fromEntries(INTERNAL_DB_PORTS.map(k=>[k,{host:identity.crmPoolerHost,port:6543,database:'postgres',user:role(k)+'.'+identity.crmProjectRef,password:passwords[k],ca:env.BITO_CONNECT_INTERNAL_CRM_CA}]));
 return validateInternalDbConfigs(all)[kind];
}
function open(c,k){return postgres({host:c.host,port:c.port,database:c.database,username:c.user,password:c.password,ssl:{rejectUnauthorized:true,ca:c.ca,servername:c.host},max:1,prepare:false,connect_timeout:8,idle_timeout:5,max_lifetime:30,connection:{application_name:'bito-connect-internal-proof-'+k},debug:false});}
export async function proveInternalConnection(env,kind,{connect=open,now=Date.now()}={}){
 let client;
 try{
  const c=readInternalProofConfig(env,kind,now);
  client=connect(c,kind);
  await client.begin(async tx=>{
   await tx.unsafe('set transaction read only');
   await tx.unsafe("set local statement_timeout = '5s'");
   const rows=await tx.unsafe(sqlIdentity);
   if(rows.length!==1||rows[0].current_role!==role(kind)||rows[0].login_role!==role(kind)||rows[0].db!=='postgres')deny();
   if(kind==='account'){
    const rows=await tx.unsafe(accountSession,[nil,nil],{prepare:false});
    if(rows.length!==1||rows[0].allowed!==false)deny();
   }
   // The budget facade writes counters: deliberately not called by this
   // read-only connection proof. Its behavior was tested transactionally.
  });
  await client.end({timeout:5});client=undefined;
  return {ok:true,kind,readOnly:true,identityVerified:true,negativeSessionVerified:kind==='account'};
 }catch{return {ok:false};}
 finally{if(client)try{await client.end({timeout:5});}catch{}}
}
