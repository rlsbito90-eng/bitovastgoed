import postgres from 'postgres';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Disposable fixture adapter only. A real identity-provider lookup must be
 * independently implemented and verified before any deployment. */
export function createOnboardingReviewFixtureDb({host,port,database,user,password,verifyApplicant,requireLegalSource=false}){
 if(host!=='127.0.0.1'||database!=='portal_ci'||user!=='portal_ci_onboarding_review_worker'||password!=='fixture_onboarding_review_only'||!Number.isInteger(port)||port<1||port>65535||typeof verifyApplicant!=='function')throw Error('Invalid disposable fixture');
 const sql=postgres({host,port,database,username:user,password,ssl:false,max:2,prepare:false,connect_timeout:8,idle_timeout:15,connection:{statement_timeout:5000,application_name:'bito-onboarding-review-fixture'},debug:false});
 async function query(statement,args){
  const conn=await sql.reserve();try{
   const roles=await conn`select current_user::text as current_role,session_user::text as login_role`;
   if(roles.length!==1||roles[0].current_role!==user||roles[0].login_role!==user)throw Error('Unexpected database role');
   const rows=await conn.unsafe(statement,args,{prepare:false});if(rows.length!==1||!rows[0].result)throw Error('Invalid review response');return rows[0].result;
  }finally{conn.release();}
 }
 return {async review(actor,cmd){
  if(!uuid.test(actor)||!cmd||!uuid.test(cmd.accountId))throw Error('Invalid scope');
  if(cmd.actie==='heractivatie_lezen')return query('select bito_portal_private.runtime_reactivation_read($1::uuid,$2::uuid) as result',[actor,cmd.accountId]);
  if(cmd.actie==='lezen')return query('select bito_portal_private.runtime_onboarding_review_read($1::uuid,$2::uuid) as result',[actor,cmd.accountId]);
  if(cmd.actie==='correctie'){const {actie,...correction}=cmd;const json=JSON.stringify(correction);if(Buffer.byteLength(json)>4096)throw Error('Invalid correction size');return query('select bito_portal_private.runtime_request_onboarding_correction($1::uuid,$2::text::jsonb) as result',[actor,json]);}
  if((cmd.actie!=='goedkeuren'&&cmd.actie!=='heractiveren')||!Number.isInteger(cmd.expectedRevision)||cmd.expectedRevision<0)throw Error('Invalid review');
  const {actie,...approval}=cmd;
  const json=JSON.stringify(approval);if(Buffer.byteLength(json)>8192)throw Error('Invalid review size');
  const identity=await query(actie==='heractiveren'?'select bito_portal_private.runtime_reactivation_identity($1::uuid,$2::uuid,$3::integer) as result':'select bito_portal_private.runtime_onboarding_review_identity($1::uuid,$2::uuid,$3::integer) as result',[actor,cmd.accountId,cmd.expectedRevision]);
  const verified=await verifyApplicant(identity.issuer,identity.subject);
  const matches=verified?.issuer===identity.issuer&&verified?.subject===identity.subject&&verified?.emailVerified===true;
  if(requireLegalSource){
   const email=matches&&typeof verified.email==='string'?verified.email.trim().toLowerCase():null;
   return query(actie==='heractiveren'?'select bito_portal_private.runtime_reactivate_verified_source($1::uuid,$2::text::jsonb,$3::text) as result':'select bito_portal_private.runtime_approve_verified_source($1::uuid,$2::text::jsonb,$3::text) as result',[actor,json,email]);
  }
  return query(actie==='heractiveren'?'select bito_portal_private.runtime_reactivate_onboarding($1::uuid,$2::text::jsonb,$3::boolean) as result':'select bito_portal_private.runtime_approve_onboarding($1::uuid,$2::text::jsonb,$3::boolean) as result',[actor,json,matches]);
 },async close(){await sql.end({timeout:5});}};
}
