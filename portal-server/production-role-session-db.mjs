// Source-only candidate; separate approval is required before real connectivity.
import postgres from 'postgres';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
import {APPROVED_INTERNAL_TARGET,validateInternalRelease,INTERNAL_DB_PORTS} from './production-internal-db.mjs';
import {validateBrokerageProductionConfigs} from './production-brokerage-db.mjs';
import {isApprovedProductionCA} from './production-db.mjs';
import {freshVerifiedTransaction} from './fresh-staging-db.mjs';
import {ROLE_SESSION_ROLES,assertRoleSessionQuery} from './production-role-session-queries.mjs';
export const ROLE_SESSION_PRODUCTION_APPROVED=false;
const deny=()=>{throw Error('Role concept production transport not approved');};
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...ks].sort().join(',');
const password=p=>typeof p==='string'&&p.length>=32&&p.length<=256&&!/\s/.test(p);
const prefix='BITO_CONNECT_INTERNAL_ROLE_SESSION_';
const keys=['ENABLED','EXPECTED_COMMIT','MODE','READ_PASSWORD','WRITE_PASSWORD'].map(k=>prefix+k);
export function validateRoleSessionProductionConfigs(env){
 const release=validateInternalRelease(env,APPROVED_INTERNAL_TARGET);
 if(release.slot!=='durable-v2'||env[prefix+'ENABLED']!=='true'||env[prefix+'EXPECTED_COMMIT']!==release.commit||!isApprovedProductionCA(env.BITO_CONNECT_INTERNAL_CRM_CA)||Object.keys(env).some(k=>k.startsWith(prefix)&&!keys.includes(k)&&env[k]!==undefined))deny();
 const mode=env[prefix+'MODE'];
 if(!['read-only','draft-write'].includes(mode))deny();
 const kinds=mode==='read-only'?['read']:['read','write'];
 const read=env[prefix+'READ_PASSWORD'],write=env[prefix+'WRITE_PASSWORD'];
 if(!password(read)||(mode==='read-only'?write!==undefined:!password(write)))deny();
 let existing;try{existing=JSON.parse(env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2??'');}catch{deny();}
 const brokerage=validateBrokerageProductionConfigs(env);
 if(!exact(existing,INTERNAL_DB_PORTS))deny();
 const passwords=[...Object.values(existing),...Object.values(brokerage).map(c=>c.password),read,...(mode==='draft-write'?[write]:[])];
 if(!passwords.every(password)||new Set(passwords).size!==passwords.length)deny();
 return Object.freeze(Object.fromEntries(kinds.map(k=>[k,Object.freeze({host:identity.crmPoolerHost,port:6543,database:'postgres',user:ROLE_SESSION_ROLES[k]+'.'+identity.crmProjectRef,password:k==='read'?read:write,ca:env.BITO_CONNECT_INTERNAL_CRM_CA})])));
}
export async function runRoleSessionProductionCommand({kind,statement,values,begin}){
 assertRoleSessionQuery(kind,statement,values);
 const role=ROLE_SESSION_ROLES[kind];
 return freshVerifiedTransaction(begin,async conn=>{
  const rows=await conn.unsafe('select current_user::text as current_role,session_user::text as login_role,current_database() as db');
  if(rows.length!==1||rows[0].current_role!==role||rows[0].login_role!==role||rows[0].db!=='postgres')deny();
 },async conn=>({rows:await conn.unsafe(statement,values,{prepare:false})}));
}
export function createRoleSessionProductionDbFactories(env){
 if(!Object.keys(env).some(k=>k.startsWith(prefix)&&env[k]!==undefined))return null;
 // Even perfectly formed production credentials cannot activate the source-only candidate.
 if(!ROLE_SESSION_PRODUCTION_APPROVED)deny();
 const configs=validateRoleSessionProductionConfigs(env);
 let dbs;
 return Object.freeze({
  createDbs(){
   if(dbs)return dbs;
   dbs=Object.freeze(Object.fromEntries(Object.keys(configs).map(k=>{
    const c=configs[k];
    const sql=postgres({host:c.host,port:c.port,database:c.database,username:c.user,password:c.password,ssl:{rejectUnauthorized:true,ca:c.ca,servername:c.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{application_name:'bito-connect-role-session-'+k},debug:false});
    return [k,Object.freeze({query:(statement,values)=>runRoleSessionProductionCommand({kind:k,statement,values,begin:fn=>sql.begin(fn)}),close:()=>sql.end({timeout:5})})];
   })));
   return dbs;
  },
  async close(){await Promise.allSettled(Object.values(dbs??{}).map(d=>d.close()));}
 });
}
