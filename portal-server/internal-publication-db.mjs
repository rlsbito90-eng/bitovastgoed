import postgres from 'postgres';
const ROLE='bito_portal_internal_publication',CI_ROLE='portal_ci_internal_publication';
const QUERY='select bito_portal_private.runtime_internal_publication($1::uuid,$2::uuid,$3::text::jsonb) as workspace';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createInternalPublicationDb({host,port,database,user,password,ca,ciFixture=false}){
 const expected=ciFixture?CI_ROLE:ROLE;
 if(typeof host!=='string'||!host||!Number.isInteger(port)||port<1||port>65535||typeof database!=='string'||!database||user!==expected||typeof password!=='string'||!password)throw Error('Invalid internal DB configuration');
 if(ciFixture){if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_internal_publication_only')throw Error('Invalid CI fixture');}
 else if(host==='127.0.0.1'||host==='localhost'||typeof ca!=='string'||!ca.includes('BEGIN CERTIFICATE'))throw Error('Verified TLS required');
 const sql=postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},max:2,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{statement_timeout:5000,application_name:'bito-internal-publication'},debug:false});
 return {
  async execute(actor,command){
   if(typeof actor!=='string'||!uuid.test(actor)||!command||typeof command.objectId!=='string'||!uuid.test(command.objectId))throw Error('Invalid command');
   const json=JSON.stringify(command);if(Buffer.byteLength(json)>65536)throw Error('Invalid command size');
   const conn=await sql.reserve();
   try{
    const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
    const rows=await conn.unsafe(QUERY,[actor,command.objectId,json],{prepare:false});
    if(rows.length!==1||!rows[0].workspace)throw Error('Invalid workspace');
    return rows[0].workspace;
   }finally{conn.release();}
  },
  async objectConfig(actor,command){
   if(!ciFixture||typeof actor!=='string'||!uuid.test(actor)||!command||!uuid.test(command.objectId)||!uuid.test(command.publicationId))throw Error('Invalid fixture object configuration');
   const json=JSON.stringify(command);if(Buffer.byteLength(json)>65536)throw Error('Invalid command size');
   const conn=await sql.reserve();try{
    const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
    const rows=await conn.unsafe('select bito_portal_private.runtime_object_config($1::uuid,$2::text::jsonb) as workspace',[actor,json],{prepare:false});
    if(rows.length!==1||!rows[0].workspace)throw Error('Invalid configuration');return rows[0].workspace;
   }finally{conn.release();}
  },
  async history(actor,command){
   if(typeof actor!=='string'||!uuid.test(actor)||!command||!uuid.test(command.objectId))throw Error('Invalid history scope');
   const json=JSON.stringify(command);if(Buffer.byteLength(json)>4096)throw Error('Invalid history command');
   const conn=await sql.reserve();try{
    const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
    const rows=await conn.unsafe('select bito_portal_private.runtime_agreement_history($1::uuid,$2::text::jsonb) as workspace',[actor,json],{prepare:false});
    if(rows.length!==1||!rows[0].workspace)throw Error('Invalid history');return rows[0].workspace;
   }finally{conn.release();}
  },
  async followup(actor,command){
   if(typeof actor!=='string'||!uuid.test(actor)||!command||!uuid.test(command.objectId))throw Error('Invalid followup scope');
   const json=JSON.stringify(command);if(Buffer.byteLength(json)>4096)throw Error('Invalid followup command');
   const conn=await sql.reserve();try{
    const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
    const rows=await conn.unsafe('select bito_portal_private.runtime_interest_followups($1::uuid,$2::text::jsonb) as workspace',[actor,json],{prepare:false});
    if(rows.length!==1||!rows[0].workspace)throw Error('Invalid followup');return rows[0].workspace;
   }finally{conn.release();}
  },
  async invite(actor,command,hash){
   if(typeof actor!=='string'||!uuid.test(actor)||!command||!uuid.test(command.objectId)||(hash!==null&&!/^[0-9a-f]{64}$/.test(hash)))throw Error('Invalid invitation command');
   const json=JSON.stringify(command);if(Buffer.byteLength(json)>65536)throw Error('Invalid invitation size');
   const conn=await sql.reserve();try{const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
    const rows=await conn.unsafe('select bito_portal_private.runtime_mandate_invites($1::uuid,$2::text::jsonb,$3::text) as workspace',[actor,json,hash],{prepare:false});
    if(rows.length!==1||!rows[0].workspace)throw Error('Invalid invitation result');return rows[0].workspace;
   }finally{conn.release();}
  },
  async close(){await sql.end({timeout:5});}
 };
}
