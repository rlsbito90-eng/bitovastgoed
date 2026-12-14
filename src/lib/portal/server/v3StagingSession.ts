import {maakSupabaseIdentityVerifier,type LiveSessionCheck} from './identityVerifier';
export const V3_STAGING_ISSUER='https://omdxaxicsolspjzbsjfb.supabase.co/auth/v1';
export const V3_STAGING_SESSION_SQL=Object.freeze({
 seller:'select bito_v3_session_review.seller_session_exists($1::uuid,$2::uuid) as allowed',
 admin:'select bito_v3_session_review.admin_session_exists($1::uuid,$2::uuid) as allowed'
});
type Kind='seller'|'admin';
type Db={query:(sql:string,values:readonly unknown[])=>Promise<{rows:readonly unknown[]}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Staging-only role-specific session adapter. No production issuer, generic SQL
 * or browser-selected kind. The host must provide independently scoped session
 * ports and verify their actual TLS connection targets before using this.
 * No grants or route registration are supplied here. */
export function maakV3StagingSessionCheck(kind:Kind,db:Db):LiveSessionCheck{
 if(typeof window!=='undefined'||(kind!=='seller'&&kind!=='admin')||typeof db?.query!=='function')throw Error('Invalid V3 staging session port');
 return async(issuer,subject,sessionId)=>{
  if(issuer!==V3_STAGING_ISSUER||typeof subject!=='string'||!uuid.test(subject)||typeof sessionId!=='string'||!uuid.test(sessionId))return false;
  try{
   const {rows}=await db.query(V3_STAGING_SESSION_SQL[kind],[subject,sessionId]);
   const row=rows[0];
   return rows.length===1&&!!row&&typeof row==='object'&&Object.keys(row).length===1&&'allowed' in row&&row.allowed===true;
  }catch{return false;}
 };
}
/** A single staging Auth issuer is used only for synthetic identities; seller
 * and administrator authorization remains separate by immutable server port
 * and participant kind. Existing production transport issuer rules are unchanged.
 * This factory is not a complete hosted composition. */
export function maakV3StagingIdentityVerifiers(config:{projectRef:string;publishableKey:string;sessionDbs:{seller:Db;admin:Db}}){
 if(typeof window!=='undefined'||config.projectRef!=='omdxaxicsolspjzbsjfb'||!config.sessionDbs||config.sessionDbs.seller===config.sessionDbs.admin)throw Error('Invalid isolated V3 identity target');
 return Object.freeze({
  seller:maakSupabaseIdentityVerifier({issuer:V3_STAGING_ISSUER,publishableKey:config.publishableKey,includeSession:true,sessionActive:maakV3StagingSessionCheck('seller',config.sessionDbs.seller)}),
  admin:maakSupabaseIdentityVerifier({issuer:V3_STAGING_ISSUER,publishableKey:config.publishableKey,includeSession:true,sessionActive:maakV3StagingSessionCheck('admin',config.sessionDbs.admin)})
 });
}
