import postgres from 'postgres';
// Deliberately fixture-only until a production role, auth verifier, route
// deployment and legal terms have been independently approved.
export function createVersionedTermsFixtureDb({host,port,database,user,password}){
 if(host!=='127.0.0.1'||database!=='portal_ci'||user!=='portal_ci_terms_worker'||password!=='fixture_terms_only'||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid disposable fixture');
 const sql=postgres({host,port,database,username:user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-versioned-terms-fixture'},debug:false});
 const platformQuery='select bito_portal_private.runtime_platform_nda($1::text,$2::text,$3::text::jsonb) as result';
 const onboardingQuery='select bito_portal_private.runtime_onboarding_nda($1::text,$2::text,$3::text::jsonb) as result';
 const objectQuery='select bito_portal_private.runtime_object_terms($1::text,$2::text,$3::text::jsonb) as result';
 async function execute(query,identity,cmd){
  if(!identity?.issuer||!identity?.subject||identity.emailVerified!==true)throw Error('Invalid identity');
  const json=JSON.stringify(cmd);if(Buffer.byteLength(json)>(query===onboardingQuery?8192:2048))throw Error('Invalid command');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected role');
   const rows=await conn.unsafe(query,[identity.issuer,identity.subject,json],{prepare:false});
   if(rows.length!==1||!rows[0].result)throw Error('Invalid response');
   return rows[0].result;
  }finally{conn.release();}
 }
 async function receipts(identity,cursor,proof=null){
  if(!identity?.issuer||!identity?.subject||identity.emailVerified!==true)throw Error('Invalid identity');
  const conn=await sql.reserve();try{const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected role');const rows=await conn.unsafe('select bito_portal_private.runtime_own_receipts($1::text,$2::text,$3::uuid,$4::uuid) as result',[identity.issuer,identity.subject,cursor,proof],{prepare:false});if(rows.length!==1||!Array.isArray(rows[0].result))throw Error('Invalid receipt history');return rows[0].result;}finally{conn.release();}
 }
 return {receipts,onboarding:(identity,cmd)=>execute(onboardingQuery,identity,cmd),platform:(identity,cmd)=>execute(platformQuery,identity,cmd),object:(identity,cmd)=>execute(objectQuery,identity,cmd),async close(){await sql.end({timeout:5});}};
}
