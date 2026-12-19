// Server-only Supabase Auth adapter. Not a deployed route and no credentials here.
// getUser(token) performs provider-side validation. Decoded claims are used only
// after Auth has accepted the SAME token and returned the matching user.
const PROJECTS=new Set(['tqucssmedyqkfuepyswa','vyjocdlwfxrblusfngfq']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId=v=>typeof v==='string'&&UUID.test(v);
function claims(token){
 const p=token.split('.');if(p.length!==3||p.some(x=>!x))return null;
 try{const value=JSON.parse(Buffer.from(p[1],'base64url').toString('utf8'));return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}catch{return null;}
}
function publishable(key){
 if(typeof key!=='string')return false;
 if(key.startsWith('sb_publishable_'))return key.length>20;
 // Legacy anonymous project key only; never accept a service-role or secret key.
 return claims(key)?.role==='anon';
}
export function createSupabaseSessionVerifier({projectRef,supabaseUrl,publishableKey,createClient,sessionPresent,fetchImpl=fetch}){
 const canonical='https://'+projectRef+'.supabase.co';
 if(!PROJECTS.has(projectRef)||supabaseUrl!==canonical||!publishable(publishableKey)||typeof createClient!=='function'||typeof sessionPresent!=='function')throw new Error('Invalid closed CRM identity configuration');
 return async token=>{
  if(typeof token!=='string'||token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
  // No cache, redirects, session storage or token refresh in server requests.
  const scopedFetch=(input,init={})=>fetchImpl(input,{...init,cache:'no-store',redirect:'error'});
  const client=createClient(canonical,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:'Bearer '+token},fetch:scopedFetch}});
  const {data,error}=await client.auth.getUser(token);
  if(error){
   if([400,401,403,422].includes(error.status))return null;
   throw new Error('CRM authentication unavailable');
  }
  const user=data?.user;
  if(!user||!isId(user.id)||user.is_anonymous===true)return null;
  const c=claims(token);
  if(!c||c.sub!==user.id||c.iss!==canonical+'/auth/v1'||c.role!=='authenticated'||!isId(c.session_id)||
   !(c.aud==='authenticated'||Array.isArray(c.aud)&&c.aud.includes('authenticated'))||c.is_anonymous===true||
   !Number.isSafeInteger(c.exp)||c.exp<=Math.floor(Date.now()/1000)||
   (c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>Math.floor(Date.now()/1000))))return null;
  // Check a live row as an extra sign-out/revocation barrier. The project session
  // lifetime/inactivity policy still needs independent acceptance before release.
  if(await sessionPresent(user.id,c.session_id)!==true)return null;
  // Use user-scoped RLS with the same verified token, never app/user metadata.
  const result=await client.from('user_roles').select('role').eq('user_id',user.id);
  if(result.error||!Array.isArray(result.data))throw new Error('CRM role verification unavailable');
  const roleSet=new Set(result.data.map(x=>x?.role));
  return {actorId:user.id,crmAccess:roleSet.has('admin')||roleSet.has('medewerker'),isAdmin:roleSet.has('admin')};
 };
}
