// Server only. No secret/service-role key, token caching or token logging.
// The Auth server verifies the exact JWT before any decoded claim is trusted.
import {uuid} from './matchingSourceAdapter';
import type {RuntimeAuth,RuntimePool,VerifiedSession} from './matchingRuntimeDatabase';
const base='https://vyjocdlwfxrblusfngfq.supabase.co';
const issuer=base+'/auth/v1';
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function claims(token:string):VerifiedSession|null{
 if(token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
 try{
  const c:unknown=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
  if(!obj(c)||c.iss!==issuer||c.aud!=='authenticated'||c.role!=='authenticated'||c.is_anonymous!==false||
     !uuid(c.sub)||!uuid(c.session_id)||typeof c.exp!=='number'||!Number.isSafeInteger(c.exp)||
     c.exp*1000<=Date.now()||(c.aal!=='aal1'&&c.aal!=='aal2'))return null;
  return {actorId:c.sub,sessionId:c.session_id,expiresAt:c.exp*1000,aal:c.aal};
 }catch{return null;}
}
export function createRuntimeAuth(config:{publishableKey:string;sessionPool:RuntimePool;fetcher?:typeof fetch}):RuntimeAuth{
 // The same restricted login may be used, but reserve a separate connection
 // for fresh verification while a SERIALIZABLE transaction is checked out.
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey))throw Error('publishable key required');
 return {async verify(bearer){
  const c=claims(bearer);if(!c)return null;
  try{
   const r=await (config.fetcher??fetch)(issuer+'/user',{method:'GET',headers:{apikey:config.publishableKey,Authorization:'Bearer '+bearer,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
   if(!r.ok||!r.body)return null;
   const reader=r.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
   const user:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(!obj(user)||user.id!==c.actorId||user.is_anonymous!==false||c.expiresAt<=Date.now())return null;
   const db=await config.sessionPool.connect();let open=false,destroy=false;
   try{
    await db.query('BEGIN READ ONLY');open=true;
    const who=await db.query('SELECT session_user::text AS login,current_user::text AS role');
    if(who.rows.length!==1||who.rows[0].login!=='bito_matching_login'||who.rows[0].role!=='bito_matching_login')throw Error('restricted login required');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true),set_config('statement_timeout','5000',true)",[c.actorId,JSON.stringify({sub:c.actorId,role:'authenticated',session_id:c.sessionId,aal:c.aal,is_anonymous:false})]);
    await db.query('SET LOCAL ROLE bito_matching_runtime');
    const active=await db.query('SELECT bito_matching_private.session_is_current($1::uuid,$2::uuid,$3) AS active',[c.actorId,c.sessionId,c.aal]);
    await db.query('COMMIT');open=false;
    return active.rows.length===1&&active.rows[0].active===true&&c.expiresAt>Date.now()?c:null;
   }catch{destroy=true;if(open)try{await db.query('ROLLBACK')}catch{}return null;}
   finally{db.release(destroy)}
  }catch{return null;}
 }};
}
