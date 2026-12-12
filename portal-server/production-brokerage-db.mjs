// Owner-authorized reader-only staging candidate. Exact deployment configuration still mandatory.
import postgres from 'postgres';
import {APPROVED_PRODUCTION_IDENTITY as identity} from './production-boundary.mjs';
import {APPROVED_INTERNAL_TARGET,validateInternalRelease,INTERNAL_DB_PORTS} from './production-internal-db.mjs';
import {isApprovedProductionCA} from './production-db.mjs';
import {freshVerifiedTransaction} from './fresh-staging-db.mjs';
import {BROKERAGE_ROLES,assertBrokerageProductionQuery} from './production-brokerage-queries.mjs';
export const BROKERAGE_PRODUCTION_APPROVED=true;
// Separate source approval: opening the reader must never enable the writer.
export const BROKERAGE_PRODUCTION_WRITE_APPROVED=false;
const deny=()=>{throw Error('Commercial register production connection not approved');};
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...ks].sort().join(',');
const password=p=>typeof p==='string'&&p.length>=32&&p.length<=256&&!/\s/.test(p);
export function validateBrokerageProductionConfigs(env){
 const release=validateInternalRelease(env,APPROVED_INTERNAL_TARGET);
 if(release.slot!=='durable-v2'||env.BITO_CONNECT_INTERNAL_BROKERAGE_ENABLED!=='true'||env.BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT!==release.commit||env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PRODUCTION_PORT_PASSWORDS!==undefined||env.BITO_CONNECT_PORT_PASSWORDS!==undefined||!isApprovedProductionCA(env.BITO_CONNECT_INTERNAL_CRM_CA))deny();
 const mode=env.BITO_CONNECT_INTERNAL_BROKERAGE_MODE;
 if(mode!=='read-only'&&mode!=='draft-write')deny();
 const kinds=mode==='read-only'?['read']:['read','write'];
 // Preserve the deployed reader bundle byte-for-byte. A future writer candidate
 // receives one independent server-only credential, never a replacement bundle.
 let reader,existing;try{reader=JSON.parse(env.BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS??'');existing=JSON.parse(env.BITO_CONNECT_INTERNAL_PORT_PASSWORDS_V2??'');}catch{deny();}
 const writer=env.BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD;
 if(!exact(reader,['read'])||(mode==='read-only'?writer!==undefined:!password(writer)))deny();
 const p=mode==='read-only'?reader:{read:reader.read,write:writer};
 if(!exact(p,kinds)||!exact(existing,INTERNAL_DB_PORTS)||![...Object.values(p),...Object.values(existing)].every(password)||new Set([...Object.values(p),...Object.values(existing)]).size!==INTERNAL_DB_PORTS.length+kinds.length)deny();
 return Object.freeze(Object.fromEntries(kinds.map(k=>[k,Object.freeze({host:identity.crmPoolerHost,port:6543,database:'postgres',user:BROKERAGE_ROLES[k]+'.'+identity.crmProjectRef,password:p[k],ca:env.BITO_CONNECT_INTERNAL_CRM_CA})])));
}
export async function runBrokerageProductionCommand({kind,statement,values,begin}){
 assertBrokerageProductionQuery(kind,statement,values);
 const role=BROKERAGE_ROLES[kind];
 return freshVerifiedTransaction(begin,async conn=>{
  const rows=await conn.unsafe('select current_user::text as current_role,session_user::text as login_role,current_database() as db');
  if(rows.length!==1||rows[0].current_role!==role||rows[0].login_role!==role||rows[0].db!=='postgres')deny();
 },async conn=>({rows:await conn.unsafe(statement,values,{prepare:false})}));
}
export function createBrokerageProductionDbFactories(env){
 // Separate opt-in: existing seven-role production transport remains unchanged.
 // Until source approval, even a mistakenly provisioned secret cannot connect.
 if(env.BITO_CONNECT_INTERNAL_BROKERAGE_ENABLED===undefined&&env.BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS===undefined&&env.BITO_CONNECT_INTERNAL_BROKERAGE_EXPECTED_COMMIT===undefined&&env.BITO_CONNECT_INTERNAL_BROKERAGE_MODE===undefined&&env.BITO_CONNECT_INTERNAL_BROKERAGE_WRITER_PASSWORD===undefined)return null;
 if(!BROKERAGE_PRODUCTION_APPROVED)deny();
 const configs=validateBrokerageProductionConfigs(env);
 if(configs.write&&!BROKERAGE_PRODUCTION_WRITE_APPROVED)deny();
 let dbs;
 return Object.freeze({
  createDbs(){
   if(dbs)return dbs;
   dbs=Object.freeze(Object.fromEntries(Object.keys(configs).map(k=>{
    const c=configs[k];
    const sql=postgres({host:c.host,port:c.port,database:c.database,username:c.user,password:c.password,ssl:{rejectUnauthorized:true,ca:c.ca,servername:c.host},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{application_name:'bito-connect-brokerage-'+k},debug:false});
    return [k,Object.freeze({query:(statement,values)=>runBrokerageProductionCommand({kind:k,statement,values,begin:fn=>sql.begin(fn)}),close:()=>sql.end({timeout:5})})];
   })));
   return dbs;
  },
  async close(){await Promise.allSettled(Object.values(dbs??{}).map(d=>d.close()));}
 });
}
