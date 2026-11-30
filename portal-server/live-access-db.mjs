import postgres from 'postgres';
// Disposable integration adapter: no production connections, arbitrary queries or registration rights.
const statement='select bito_portal_private.runtime_live_access($1::text,$2::text,$3::text) as allowed';
export function createLiveAccessFixtureDb({host,port,database,user,password}){
 if(host!=='127.0.0.1'||database!=='portal_ci'||user!=='portal_ci_live_access_worker'||password!=='fixture_live_access_only'||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid disposable fixture');
 const sql=postgres({host,port,database,username:user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-live-access-fixture'},debug:false});
 return {async query(text,values){
  if(text!==statement||!Array.isArray(values)||values.length!==3||values.some(v=>typeof v!=='string'))throw Error('Unexpected access query');
  const conn=await sql.reserve();
  try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role,current_database() as db`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user||roles[0].db!==database)throw Error('Unexpected access connection');
   return {rows:await conn.unsafe(statement,values,{prepare:false})};
  }finally{conn.release();}
 },async close(){await sql.end({timeout:5});}};
}
