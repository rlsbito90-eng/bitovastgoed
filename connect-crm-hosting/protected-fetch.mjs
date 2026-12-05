/** Keep the hosting authentication cookie on the explicit local rehearsal calls only. */
const allowed=new Set(['/api/internal/connect/accounts','/api/internal/connect/publicatie','/api/internal/connect/onboarding-review','/api/internal/connect/templates','/api/internal/connect/documenten','/api/internal/connect/platform-activering','/api/internal/connect/mandaatlink','/api/internal/connect/objectvoorwaarden','/api/internal/connect/interesse']);
export function makeProtectedCrmFetch(origin,send){
 const base=new URL(origin);
 if(base.protocol!=='https:'||base.origin!==origin||!base.hostname.endsWith('.vercel.app')||typeof send!=='function')throw Error('Invalid rehearsal origin');
 return async(path,init)=>{
  if(typeof path!=='string'||!allowed.has(path)||init?.method!=='POST'||
     !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(new Headers(init.headers).get('Authorization')??''))
   throw Error('Unsupported rehearsal request');
  // The page uses no-referrer; a same-origin POST would otherwise serialize Origin as null.
  // Share only the origin, not a document path, with this same-origin endpoint.
  const response=await send(path,{...init,credentials:'same-origin',mode:'same-origin',referrerPolicy:'strict-origin',cache:'no-store',redirect:'error'});
  if(!response.ok)throw Error('Acceptatie HTTP '+response.status);
  return response;
 };
}
