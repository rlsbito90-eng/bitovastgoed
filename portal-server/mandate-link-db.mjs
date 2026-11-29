import postgres from 'postgres';
export function createMandateLinkDb({host,port,database,user,password,ca,ciFixture=false}){
 const expected=ciFixture?'portal_ci_mandate_link_user':'bito_portal_mandate_link';
 if(!host||!Number.isInteger(port)||port<1||port>65535||!database||user!==expected||!password)throw Error('Invalid database configuration');
 if(ciFixture){if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_mandate_link_only')throw Error('Invalid CI fixture');}
 else if(host==='127.0.0.1'||host==='localhost'||typeof ca!=='string'||!ca.includes('BEGIN CERTIFICATE'))throw Error('Verified TLS required');
 const sql=postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},max:2,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{statement_timeout:5000,application_name:'bito-mandate-link'},debug:false});
 return {async execute(hash,command){const payload=JSON.stringify(command);if(!/^[0-9a-f]{64}$/.test(hash)||Buffer.byteLength(payload)>4096)throw Error('Invalid mandate request');const c=await sql.reserve();try{
 const roles=await c`select current_user::text as current_role,session_user::text as login_role`;if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected database role');
 const rows=await c.unsafe('select bito_portal_private.runtime_seller_mandate_link($1::text,$2::text::jsonb) as result',[hash,payload],{prepare:false});if(rows.length!==1||!rows[0].result)throw Error('Invalid response');return rows[0].result;
 }finally{c.release();}},async close(){await sql.end({timeout:5});}};
}
