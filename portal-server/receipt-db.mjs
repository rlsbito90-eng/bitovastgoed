import postgres from 'postgres';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createReceiptFixtureDb({host,port,database,user,password}){
 if(host!=='127.0.0.1'||database!=='portal_ci'||user!=='portal_ci_receipt_internal_worker'||password!=='fixture_receipts_only'||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid disposable fixture');
 const sql=postgres({host,port,database,username:user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-receipt-fixture'},debug:false});
 return {async receipts(actor,relationId,cursor,proof=null){
  if(!uuid.test(actor)||!uuid.test(relationId)||(cursor!==null&&!uuid.test(cursor))||(proof!==null&&!uuid.test(proof)))throw Error('Invalid receipt scope');
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected role');
   const rows=await conn.unsafe('select bito_portal_private.runtime_relation_receipts($1::uuid,$2::uuid,$3::uuid,$4::uuid) as result',[actor,relationId,cursor,proof],{prepare:false});
   if(rows.length!==1||!Array.isArray(rows[0].result))throw Error('Invalid receipt history');return rows[0].result;
  }finally{conn.release();}
 },async close(){await sql.end({timeout:5});}};
}
