// V3 staging-only Postgres connection bridge. Does not enable login or runtime.
// Server configuration only; never import into a browser bundle.
// Direct TLS target is pinned to the non-default Connect staging branch.
// A transaction pooler may be added after independent host verification.
import postgres from 'postgres';
import {isApprovedProductionCA} from './production-db.mjs';
import {createV3StagingPort} from './v3-staging-ports.mjs';
export const V3_REF='omdxaxicsolspjzbsjfb';
export const V3_HOST='db.'+V3_REF+'.supabase.co';
const kinds=['seller','admin','scan','transfer'];
const sessionSql=Object.freeze({
 seller:'select bito_v3_session_review.seller_session_exists($1::uuid,$2::uuid) as allowed',
 admin:'select bito_v3_session_review.admin_session_exists($1::uuid,$2::uuid) as allowed'
});
const identity='select current_user::text as current_role, session_user::text as login_role, current_database() as db';
const gate='select seller_v3_review.runtime_connection_check($1::text,$2::text) as allowed';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reject=()=>{throw Error('V3 staging connection rejected');};
const keys=(value,expected)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...expected].sort().join(',');
const login=k=>'bito_v3_'+k+'_login';
const exec=k=>'bito_v3_'+k+'_exec';
function verifyRole(rows,expected,loginRole){
 if(rows.length!==1||rows[0].current_role!==expected||rows[0].login_role!==loginRole||rows[0].db!=='postgres')reject();
}
function allowed(rows){
 if(rows.length!==1||!keys(rows[0],['allowed'])||typeof rows[0].allowed!=='boolean')reject();
 return rows[0].allowed;
}
export function validateV3ConnectionConfig(config){
 if(!keys(config,['environment','projectRef','host','port','database','ca','passwords'])||config.environment!=='staging'||config.projectRef!==V3_REF||config.host!==V3_HOST||config.port!==5432||config.database!=='postgres'||!isApprovedProductionCA(config.ca)||!keys(config.passwords,kinds))reject();
 const passwords=kinds.map(k=>config.passwords[k]);
 if(passwords.some(p=>typeof p!=='string'||p.length<32||p.length>256||/\s/.test(p))||new Set(passwords).size!==kinds.length)reject();
 return Object.freeze({...config,passwords:Object.freeze({...config.passwords})});
}
// Exposed for deterministic tests; caller must use an authenticated TLS
// transaction bound to the exact login role, never an arbitrary query proxy.
export function makeV3ConnectionPort(kind,begin){
 if(!kinds.includes(kind)||typeof begin!=='function')reject();
 const l=login(kind),e=exec(kind);
 const business=createV3StagingPort(kind,{environment:'staging',projectRef:V3_REF,loginRole:l},begin);
 const roleTransaction=work=>begin(async conn=>{
  await conn.unsafe("set local statement_timeout = '5s'");
  verifyRole(await conn.unsafe(identity),l,l);
  await conn.unsafe('set local role '+e);
  verifyRole(await conn.unsafe(identity),e,l);
  return work(conn);
 });
 return Object.freeze({
  async query(statement,values){
   // Authoritative session verification precedes business activation. The
   // role-specific DB wrapper and empty staging allowlist enforce its scope.
   // No generic query, no other role's session function, no raw auth access.
   if(Object.values(sessionSql).includes(statement)){
    if(statement!==sessionSql[kind]||!Array.isArray(values)||values.length!==2||values.some(v=>typeof v!=='string'||!uuid.test(v)))reject();
    return roleTransaction(async conn=>({rows:[{allowed:allowed(await conn.unsafe(statement,values,{prepare:false}))}]}));
   }
   return business.query(statement,values);
  },
  async probeConnection(){
   return roleTransaction(async conn=>({runtimeOpen:allowed(await conn.unsafe(gate,[V3_REF,kind],{prepare:false}))}));
  }
 });
}
export function createV3StagingConnections(config){
 const cfg=validateV3ConnectionConfig(config);
 const clients=new Map();
 try{
  for(const kind of kinds)clients.set(kind,postgres({
   host:V3_HOST,port:5432,database:'postgres',username:login(kind),password:cfg.passwords[kind],
   ssl:{rejectUnauthorized:true,ca:cfg.ca,servername:V3_HOST},max:1,prepare:false,
   connect_timeout:8,idle_timeout:15,max_lifetime:300,debug:false,
   connection:{application_name:'bito-connect-v3-'+kind}
  }));
 }catch(e){for(const sql of clients.values())void sql.end({timeout:5}).catch(()=>{});reject();}
 const dbs=Object.freeze(Object.fromEntries(kinds.map(kind=>{
  const sql=clients.get(kind);
  return [kind,makeV3ConnectionPort(kind,fn=>sql.begin(fn))];
 })));
 return Object.freeze({dbs,async close(){await Promise.allSettled([...clients.values()].map(sql=>sql.end({timeout:5})));}});
}
