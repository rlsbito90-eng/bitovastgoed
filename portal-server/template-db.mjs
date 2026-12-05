import postgres from 'postgres';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createTemplateFixtureDb({host,port,database,user,password}){
 if(host!=='127.0.0.1'||database!=='portal_ci'||user!=='portal_ci_template_writer'||password!=='fixture_template_only'||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid disposable fixture');
 const sql=postgres({host,port,database,username:user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-template-fixture'},debug:false});
 async function execute(actor,command){
  if(typeof actor!=='string'||!uuid.test(actor)||!command||typeof command!=='object')throw Error('Invalid template command');
  const json=JSON.stringify(command);if(Buffer.byteLength(json)>65536)throw Error('Invalid command size');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected database role');
   const rows=await conn.unsafe('select bito_portal_private.runtime_template_admin($1::uuid,$2::text::jsonb) as workspace',[actor,json],{prepare:false});
   if(rows.length!==1||!rows[0].workspace)throw Error('Invalid workspace');
   return rows[0].workspace;
  }finally{conn.release();}
 }
 async function documents(actor,cmd){
  if(typeof actor!=='string'||!uuid.test(actor)||!cmd||typeof cmd.key!=='string')throw Error('Invalid document command');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected database role');
   let rows;
   if(cmd.actie==='historie')rows=await conn.unsafe('select bito_portal_private.runtime_template_history($1::uuid,$2::text) as workspace',[actor,cmd.key],{prepare:false});
   else if(cmd.actie==='vrijgeven'&&cmd.bevestigd===true)rows=await conn.unsafe('select bito_portal_private.runtime_document_release($1::uuid,$2::text,$3::integer,$4::uuid,$5::uuid) as workspace',[actor,cmd.key,cmd.expectedRevision,cmd.snapshotId,cmd.expectedReleaseId],{prepare:false});
   else throw Error('Invalid document command');
   if(rows.length!==1||!rows[0].workspace)throw Error('Invalid workspace');return rows[0].workspace;
  }finally{conn.release();}
 }
 async function platformActivation(actor,cmd){
  if(typeof actor!=='string'||!uuid.test(actor)||!cmd)throw Error('Invalid activation command');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected database role');
   let rows;
   if(cmd.actie==='lezen')rows=await conn.unsafe('select bito_portal_private.runtime_platform_activation_status($1::uuid) as workspace',[actor],{prepare:false});
   else if(cmd.actie==='activeren'&&cmd.bevestigd===true)rows=await conn.unsafe('select bito_portal_private.runtime_activate_platform_document($1::uuid,$2::uuid,$3::uuid,$4::text) as workspace',[actor,cmd.releaseId,cmd.expectedTermsId,cmd.hash],{prepare:false});
   else throw Error('Invalid activation command');
   if(rows.length!==1||!rows[0].workspace)throw Error('Invalid activation response');return rows[0].workspace;
  }finally{conn.release();}
 }
 return {execute,documents,platformActivation,async close(){await sql.end({timeout:5});}};
}
