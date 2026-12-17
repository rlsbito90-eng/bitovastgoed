import {sellerDashboard,sellerPhoto,type SellerPhoto,type SellerDashboardData} from './sellerDashboardContract';
/** No seller/object identifier from the browser. The server derives access from the session. */
export function maakSellerDashboardClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(signal?:AbortSignal):Promise<SellerDashboardData>=>{
  const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');
  const r=await send('/api/verkoper/dashboard',{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error',signal});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Verkoopdossiers niet beschikbaar');
  return sellerDashboard.parse(await r.json());
 };
}

/** Explicit seller request, separate from investor registration and mandate links. */
export function maakSellerAccessRequestClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){return async(signal?:AbortSignal)=>{const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');const r=await send('/api/verkoper/toegang-aanvragen',{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error',signal});if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Aanvraag niet beschikbaar');const v:unknown=await r.json();if(!v||typeof v!=='object'||!('ok' in v)||v.ok!==true||Object.keys(v).length!==1)throw Error('Aanvraag niet bevestigd');return true;};}

/** Same-origin, current session, strict photo type and exact length. No remote URLs or persistent cache. */
export function maakSellerPhotoClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(releaseId:string,raw:SellerPhoto,signal:AbortSignal)=>{
  const photo=sellerPhoto.parse(raw),t=await token();
  if(!t||signal.aborted||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(releaseId))throw Error('Geen actuele sessie');
  const q=new URLSearchParams({releaseId,mediaId:photo.id});
  const r=await send('/api/verkoper/foto?'+q,{method:'POST',headers:{Authorization:'Bearer '+t,Accept:photo.mime},cache:'no-store',credentials:'same-origin',redirect:'error',signal});
  if(!r.ok||!r.body||r.headers.get('Content-Type')?.split(';')[0]!==photo.mime)throw Error('Foto niet beschikbaar');
  const reader=r.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>photo.bytes)throw Error('Foto gewijzigd');chunks.push(value)}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  if(total!==photo.bytes||signal.aborted)throw Error('Foto gewijzigd');
  const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}
  return new Blob([bytes],{type:photo.mime});
 };
}
