import postgres from 'postgres';
const ROLE='bito_portal_offer_reader',CI_ROLE='portal_ci_offer_reader';
const QUERY='select data from bito_portal_private.runtime_brochure($1::text,$2::text,$3::uuid,$4::integer)';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const MAX=20*1024*1024;
/** Dedicated server transport. No general SQL or user-controlled storage key. */
export function createBrochureDb({host,port,database,user,password,ca,externalIssuer,ciFixture=false}){
 const expected=ciFixture?CI_ROLE:ROLE;
 if(typeof host!=='string'||!host||!Number.isInteger(port)||port<1||port>65535||
 typeof database!=='string'||!database||user!==expected||typeof password!=='string'||!password||!issuer.test(externalIssuer))throw new Error('Invalid brochure DB configuration');
 if(ciFixture){
  if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_offer_reader_only')throw new Error('Invalid CI fixture');
 }else if(host==='127.0.0.1'||host==='localhost'||typeof ca!=='string'||!ca.includes('BEGIN CERTIFICATE'))throw new Error('Verified TLS required');
 const sql=postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},max:2,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{statement_timeout:5000,application_name:'bito-connect-brochure'},debug:false});
 return {
  async readBrochure(identity,id,revision){
   if(!identity||identity.issuer!==externalIssuer||identity.emailVerified!==true||typeof identity.subject!=='string'||!identity.subject||identity.subject.length>500||(!ciFixture&&!uuid.test(identity.subject))||!uuid.test(id)||!Number.isInteger(revision)||revision<1||revision>2147483647)return null;
   const conn=await sql.reserve();
   try{
    const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
    if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw new Error('Unexpected database role');
    const rows=await conn.unsafe(QUERY,[identity.issuer,identity.subject,id,revision],{prepare:false});
    if(!rows.length)return null;
    if(rows.length!==1||!(rows[0].data instanceof Uint8Array)||rows[0].data.byteLength>MAX)throw new Error('Invalid artifact');
    return Uint8Array.from(rows[0].data);
   }finally{conn.release();}
  },
  async close(){await sql.end({timeout:5});}
 };
}
