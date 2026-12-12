// Preview-only real transport candidate. No secrets read until explicit
// preview approval, no credentials for postgres/service_role or arbitrary DSN.
import { X509Certificate } from 'node:crypto';
const previewHost=/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/;
const project='vyjocdlwfxrblusfngfq';
const poolHost='aws-1-eu-north-1.pooler.supabase.com';
const caFingerprint='80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA';
const denied=()=>new Error('Matching runtime configuration invalid');
export function matchingPreviewMode(env){
 const host=env.VERCEL_URL;
 if(env.VERCEL_ENV!=='preview'||typeof host!=='string'||!previewHost.test(host))return {mode:'closed'};
 if(env.BITO_MATCHING_V2_READ_RUNTIME===undefined||env.BITO_MATCHING_V2_READ_RUNTIME==='closed')return {mode:'legacy_read'};
 if(env.BITO_MATCHING_V2_READ_RUNTIME!=='explicitly-approved'||env.BITO_MATCHING_V2_PREVIEW_ORIGIN!=='https://'+host)return {mode:'closed'};
 return {mode:'transaction_read',origin:'https://'+host};
}
export function matchingRuntimeConfig(env,at=Date.now()){
 const mode=matchingPreviewMode(env);
 if(mode.mode!=='transaction_read')throw denied();
 const password=env.BITO_MATCHING_V2_DB_PASSWORD,ca=env.BITO_MATCHING_V2_DB_CA_PEM,key=env.BITO_MATCHING_V2_TICKET_KEY,publishableKey=env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(typeof password!=='string'||password.length<32||password.length>256||/\s|\0/.test(password)||typeof ca!=='string'||ca.length>65536||!/^-----BEGIN CERTIFICATE-----\r?\n(?:[A-Za-z0-9+/=]+\r?\n)+-----END CERTIFICATE-----\s*$/.test(ca)||typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key)||typeof publishableKey!=='string'||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))throw denied();
 const cert=new X509Certificate(ca);
 if(!cert.ca||cert.fingerprint256!==caFingerprint||!cert.checkIssued(cert)||!cert.verify(cert.publicKey)||!Number.isFinite(at)||at<Date.parse(cert.validFrom)||at>=Date.parse(cert.validTo))throw denied();
 const bytes=Buffer.from(key,'base64url');
 if(bytes.length!==32||bytes.toString('base64url')!==key||new Set(bytes).size<2)throw denied();
 return {origin:mode.origin,publishableKey,directorySecret:new Uint8Array(bytes),options:{host:poolHost,port:6543,database:'postgres',user:'bito_matching_login.'+project,password,ssl:{rejectUnauthorized:true,ca,servername:poolHost},max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:5000,application_name:'bito-matching-v2-preview',statement_timeout:12000,query_timeout:16000}};
}
export function wrapMatchingPool(pool){
 return Object.freeze({async connect(){
  const connection=await pool.connect();let released=false,inFlight=false,failed=false;
  return {async query(sql,params=[]){
   if(released||inFlight||typeof sql!=='string'||!Array.isArray(params))throw denied();
   if(failed&&sql!=='ROLLBACK')throw denied();
   inFlight=true;
   try{const r=await connection.query(sql,[...params]);return {rows:r.rows};}catch(e){failed=true;throw e;}finally{inFlight=false;}
  },release(destroy=false){if(released)return;released=true;connection.release(destroy||failed||inFlight);}};
 }});
}
export async function createPreviewMatchingRuntime(env){
 const config=matchingRuntimeConfig(env);
 const {Pool}=await import('pg');
 const transaction=new Pool(config.options),session=new Pool(config.options);
 // No SQL, raw error messages, user identities or connection strings in logs.
 transaction.on('error',()=>{});session.on('error',()=>{});
 return {transactionPool:wrapMatchingPool(transaction),sessionPool:wrapMatchingPool(session),publishableKey:config.publishableKey,directorySecret:config.directorySecret};
}
