import postgres from 'postgres';
import {createFreshStagingDb} from './fresh-staging-db.mjs';
const ROLE='bito_portal_brochure_generator',CI_ROLE='portal_ci_brochure_generator';
const INPUT='select bito_portal_private.runtime_brochure_input($1::uuid,$2::integer) as payload';
const IMAGE='select data from bito_portal_private.runtime_brochure_image($1::uuid,$2::integer,$3::uuid,$4::text)';
// The four-argument store exists only in the older disposable fixture.
const LEGACY_FIXTURE_STORE='select bito_portal_private.runtime_store_brochure($1::uuid,$2::integer,$3::text,$4::bytea) as saved';
const STORE='select bito_portal_private.runtime_store_brochure($1::uuid,$2::integer,$3::uuid,$4::text,$5::bytea) as saved';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=/^[0-9a-f]{64}$/;
const max=20*1024*1024;
const valid=(id,revision)=>typeof id==='string'&&uuid.test(id)&&Number.isInteger(revision)&&revision>0&&revision<=2147483647;
/** Server-only generation adapter, separate credentials from offer-reader.
 * Three fixed statements. No arbitrary SQL, generic storage or external route. */
export function createBrochureGenerationDb(config){
 const {host,port,database,user,password,ca,ciFixture=false}=config;
 const expected=ciFixture?CI_ROLE:ROLE;
 if(typeof host!=='string'||!host||!Number.isInteger(port)||port<1||port>65535||typeof database!=='string'||!database||user!==expected||typeof password!=='string'||!password)throw new Error('Invalid generation DB configuration');
 if(ciFixture){
  if(host!=='127.0.0.1'||database!=='portal_ci'||password!=='fixture_brochure_generator_only')throw new Error('Invalid CI fixture');
 }
 const fresh=ciFixture?null:createFreshStagingDb('brochure',config);
 const sql=ciFixture?postgres({host,port,database,username:user,password,ssl:ciFixture?false:{rejectUnauthorized:true,ca},max:1,prepare:false,connect_timeout:8,idle_timeout:15,max_lifetime:300,connection:{statement_timeout:5000,application_name:'bito-connect-brochure-generation'},debug:false}):null;
 async function run(query,args){
  if(fresh)return (await fresh.query(query,args)).rows;
  const conn=await sql.reserve();
  try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==expected||roles[0].login_role!==expected)throw new Error('Unexpected database role');
   return await conn.unsafe(query,args,{prepare:false});
  }finally{conn.release();}
 }
 return {
  async load(id,revision){
   if(!valid(id,revision))return null;
   const rows=await run(INPUT,[id,revision]);
   if(rows.length!==1)throw new Error('Invalid generation input');
   const v=rows[0].payload;
   if(v===null)return null;
   if(!v||typeof v!=='object'||v.propositie?.id!==id||v.propositie?.revision!==revision||typeof v.fingerprint!=='string'||!hash.test(v.fingerprint)||typeof v.datum!=='string')throw new Error('Invalid generation payload');
   return {propositie:v.propositie,fingerprint:v.fingerprint,datum:v.datum};
  },
  async readImage(id,revision,mediaId,fingerprint){
   if(!valid(id,revision)||typeof mediaId!=='string'||!uuid.test(mediaId)||typeof fingerprint!=='string'||!hash.test(fingerprint))return null;
   const rows=await run(IMAGE,[id,revision,mediaId,fingerprint]);
   if(!rows.length)return null;
   if(rows.length!==1||!(rows[0].data instanceof Uint8Array)||rows[0].data.byteLength>max)throw new Error('Invalid image');
   return Uint8Array.from(rows[0].data);
  },
  async save(id,revision,fingerprint,bytes,lease){
   if(!ciFixture&&(typeof lease!=='string'||!uuid.test(lease)))return false;
   if(!valid(id,revision)||typeof fingerprint!=='string'||!hash.test(fingerprint)||!(bytes instanceof Uint8Array)||bytes.byteLength>max||Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')return false;
   const rows=await run(ciFixture?LEGACY_FIXTURE_STORE:STORE,ciFixture?[id,revision,fingerprint,Buffer.from(bytes)]:[id,revision,lease,fingerprint,Buffer.from(bytes)]);
   if(rows.length!==1||typeof rows[0].saved!=='boolean')throw new Error('Invalid generation result');
   return rows[0].saved;
  },
  async claim(){
   const rows=await run('select id,revision,lease from bito_portal_private.runtime_claim_brochure_job()',[]);
   if(!rows.length)return null;
   const row=rows[0];if(rows.length!==1||!valid(row.id,row.revision)||!uuid.test(row.lease))throw Error('Invalid job');return row;
  },
  async finish(job){
   if(!job||!valid(job.id,job.revision)||!uuid.test(job.lease))throw Error('Invalid job');
   const rows=await run('select bito_portal_private.runtime_finish_brochure_job($1::uuid,$2::integer,$3::uuid) as status',[job.id,job.revision,job.lease]);
   if(rows.length!==1||!['gereed','wachtrij','mislukt','vervallen','verouderd'].includes(rows[0].status))throw Error('Invalid job outcome');return rows[0].status;
  },
  async close(){if(fresh)await fresh.close();else await sql.end({timeout:5});}
 };
}
