import postgres from 'postgres';

// The only supported target is the already provisioned disposable CI database.
// Each worker has its own short-lived generated password and fixed query set.
const roles=Object.freeze({
 offer:{user:'portal_ci_v1_offer_reader',env:'PORTAL_CI_OFFER_PASSWORD',queries:new Map([
 ['select item from bito_portal_private.runtime_v1_offer_page($1::text,$2::text,$3::text,$4::uuid,$5::integer)',5],
 ['select bito_portal_private.runtime_v1_offer_detail($1::text,$2::text,$3::text,$4::uuid) as item',4],
 ['select mime,data from bito_portal_private.runtime_v1_media($1::text,$2::text,$3::text,$4::uuid,$5::integer,$6::uuid)',6],
 ['select data from bito_portal_private.runtime_v1_brochure($1::text,$2::text,$3::text,$4::uuid,$5::integer)',5]])},
 action:{user:'portal_ci_v1_action_worker',env:'PORTAL_CI_ACTION_PASSWORD',queries:new Map([
 ['select bito_portal_private.runtime_v1_action($1::text,$2::text,$3::text,$4::text::jsonb) as result',4]])},
 contact:{user:'portal_ci_contact_control_worker',env:'PORTAL_CI_CONTACT_PASSWORD',queries:new Map([
 ['select bito_portal_private.runtime_contact_control_read($1::uuid,$2::uuid,$3::uuid) as result',3],
 ['select bito_portal_private.runtime_contact_control($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::boolean,$6::text) as result',6]])},
 session:{user:'portal_ci_session_worker',env:'PORTAL_CI_SESSION_PASSWORD',queries:new Map([
 ['select bito_connect_auth.session_exists($1::uuid,$2::uuid) as allowed',2]])}
});
export function createV1FixtureDb(kind){
 const role=Object.hasOwn(roles,kind)?roles[kind]:null;
 const port=Number(process.env.PGPORT);
 if(!role||process.env.BITO_PORTAL_GENERATION_CI!=='1'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='portal_ci'||process.env.PGUSER!=='postgres'||process.env.PGPASSWORD!=='disposable_ci_only'||!Number.isInteger(port)||port<1||port>65535||['PGSERVICE','PGSERVICEFILE','PGHOSTADDR','PGOPTIONS'].some(k=>process.env[k]))throw Error('Invalid V1 disposable fixture');
 const password=process.env[role.env];
 if(!/^[a-f0-9]{64}$/.test(password??''))throw Error('Missing generated fixture password');
 const sql=postgres({host:'127.0.0.1',port,database:'portal_ci',username:role.user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-v1-fixture'},debug:false});
 return {async query(statement,values){
  if(!role.queries.has(statement)||!Array.isArray(values)||role.queries.get(statement)!==values.length||values.some(v=>v!==null&&typeof v!=='string'&&typeof v!=='boolean'&&!(typeof v==='number'&&Number.isSafeInteger(v))))throw Error('Unexpected V1 fixture query');
  const conn=await sql.reserve();
  try{
   const rows=await conn`select current_user::text as current_role,session_user::text as login_role,current_database() as db`;
   if(rows.length!==1||rows[0].current_role!==role.user||rows[0].login_role!==role.user||rows[0].db!=='portal_ci')throw Error('Unexpected V1 fixture connection');
   return {rows:await conn.unsafe(statement,values,{prepare:false})};
  }finally{conn.release();}
 },async close(){await sql.end({timeout:5});}};
}
