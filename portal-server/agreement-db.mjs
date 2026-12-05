import postgres from 'postgres';
export function createAgreementDb({host,port,database,user,password,ca,ciFixture=false}){
 const expected=ciFixture?'portal_ci_agreement_user':'bito_portal_agreement_user';
 if(typeof host!=='string'||!host||!Number.isInteger(port)||port<1||port>65535||typeof database!=='string'||!database||user!==expected||!password)throw Error('Invalid DB configuration');
 if(ciFixture){if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_agreement_only')throw Error('Invalid fixture');}
 else if(host==='127.0.0.1'||host==='localhost'||typeof ca!=='string'||!ca.includes('BEGIN CERTIFICATE'))throw Error('TLS required');
 const sql=postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-agreement'},debug:false});
 return {async execute(identity,cmd){
  if(!identity?.issuer||!identity?.subject||identity.emailVerified!==true)throw Error('Invalid identity');
  const json=JSON.stringify(cmd);if(Buffer.byteLength(json)>8192)throw Error('Invalid command');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw Error('Unexpected role');
   const query=cmd.actie==='activiteiten'?'select bito_portal_private.runtime_activities($1::text,$2::text,$3::text::jsonb) as result':['bod','bod_status'].includes(cmd.actie)?'select bito_portal_private.runtime_bid_api($1::text,$2::text,$3::text::jsonb) as result':['interesse','interesse_status','bezichtiging','bezichtiging_status'].includes(cmd.actie)?'select bito_portal_private.runtime_interest_api($1::text,$2::text,$3::text::jsonb) as result':'select bito_portal_private.runtime_agreement_api($1::text,$2::text,$3::text::jsonb) as result';
   const rows=await conn.unsafe(query,[identity.issuer,identity.subject,json],{prepare:false});
   if(rows.length!==1||!rows[0].result)throw Error('Invalid response');return rows[0].result;
  }finally{conn.release();}
 },async close(){await sql.end({timeout:5});}};
}
