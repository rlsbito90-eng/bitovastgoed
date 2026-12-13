import {sellerDashboard,type SellerDashboardData} from './sellerDashboardContract';
/** No seller/object identifier from the browser. The server derives access from the session. */
export function maakSellerDashboardClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(signal?:AbortSignal):Promise<SellerDashboardData>=>{
  const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');
  const r=await send('/api/verkoper/dashboard',{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'omit',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Verkoopdossiers niet beschikbaar');
  return sellerDashboard.parse(await r.json());
 };
}

/** Explicit seller request, separate from investor registration and mandate links. */
export function maakSellerAccessRequestClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){return async(signal?:AbortSignal)=>{const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');const r=await send('/api/verkoper/toegang-aanvragen',{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'omit',redirect:'error',signal});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Aanvraag niet beschikbaar');const v:unknown=await r.json();if(!v||typeof v!=='object'||!('ok' in v)||v.ok!==true||Object.keys(v).length!==1)throw Error('Aanvraag niet bevestigd');return true;};}
