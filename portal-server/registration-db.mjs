import postgres from 'postgres';

const STATUS_SQL='select status,toegang from bito_portal_private.runtime_account_status($1::text,$2::text)';
const ROLE='bito_portal_registration';
const CI_ROLE='portal_ci_registration';

/** Server-only transport. No general query interface, no browser dependencies.
 * Dedicated role, verified TLS, bounded pool and fixed statement timeout.
 * ciFixture may only be used by the disposable local integration test.
 */
export function createRegistrationDb({host,port,database,user,password,ca,ciFixture=false}){
 const expected=ciFixture?CI_ROLE:ROLE;
 if(typeof host!=='string'||!host||!Number.isInteger(port)||port<1||port>65535||
    typeof database!=='string'||!database||user!==expected||typeof password!=='string'||!password)
  throw new Error('Invalid dedicated registration database configuration');
 if(ciFixture){
  if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_registration_only')throw new Error('Invalid CI fixture');
 }else{
  if(host==='127.0.0.1'||host==='localhost'||typeof ca!=='string'||!ca.includes('BEGIN CERTIFICATE'))throw new Error('Verified TLS required');
 }
 const sql=postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},
   max:2,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,
   connection:{statement_timeout:5000,application_name:'bito-portal-registration'},debug:false});
 return {
  async query(statement,values){
   if(statement!==STATUS_SQL||!Array.isArray(values)||values.length!==2||
     values.some(v=>typeof v!=='string'||!v||v.length>500))throw new Error('Unsupported registration operation');
   // Reserve a connection so role verification and query cannot use different sessions.
   const conn=await sql.reserve();
   try{
    const roles=await conn`select current_user::text as current_role, session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw new Error('Unexpected database role');
    const rows=await conn.unsafe(STATUS_SQL,values,{prepare:false});
    return {rows:Array.from(rows, r=>({status:r.status,toegang:r.toegang}))};
   }finally{conn.release();}
  },
  async close(){await sql.end({timeout:5});},
 };
}
