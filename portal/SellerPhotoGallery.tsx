import {useEffect,useState,type ReactNode} from 'react';
import type {SellerPhoto} from './sellerDashboardContract';
export type SellerPhotoLoader=(releaseId:string,photo:SellerPhoto,signal:AbortSignal)=>Promise<Blob>;
/** A separate keyed gallery is mounted for each current session and dossier. */
export default function SellerPhotoGallery({releaseId,photos,load,coverOnly=false,fallback}:{releaseId:string;photos:SellerPhoto[];load:SellerPhotoLoader;coverOnly?:boolean;fallback:ReactNode}){
 const [selected,setSelected]=useState<string|null>(null),[result,setResult]=useState<{key:string;url:string;source:SellerPhotoLoader}|null>(null),[failed,setFailed]=useState<string|null>(null);
 const photo=(!coverOnly&&photos.find(p=>p.id===selected))||photos.find(p=>p.hoofdfoto)||photos[0],key=photo?releaseId+':'+photo.id+':'+photo.bytes+':'+photo.mime:'';
 useEffect(()=>{if(!photo)return;const ctrl=new AbortController();let url:string|undefined;setResult(null);setFailed(null);
  void Promise.resolve().then(()=>load(releaseId,photo,ctrl.signal)).then(blob=>{if(ctrl.signal.aborted)return;if(blob.type!==photo.mime||blob.size!==photo.bytes)throw Error('Foto gewijzigd');url=URL.createObjectURL(blob);setResult({key,url,source:load})}).catch(()=>{if(!ctrl.signal.aborted)setFailed(key)});
  return()=>{ctrl.abort();if(url)URL.revokeObjectURL(url)};
 },[key,load,releaseId,photo]);
 if(!photo||failed===key)return <>{fallback}</>;
 const n=photos.indexOf(photo),current=result?.key===key&&result.source===load?result.url:null;
 return <section className={'sd-photo-gallery'+(coverOnly?' sd-cover':'')} aria-label={coverOnly?'Hoofdfoto':'Objectfoto’s'}>
  {current?<img src={current} alt={photo.titel} onError={()=>setFailed(key)}/>:<div className="sd-photo-loading" role="status">Objectfoto laden…</div>}
  {!coverOnly&&photos.length>1&&<div className="sd-photo-controls"><button type="button" disabled={n===0} onClick={()=>setSelected(photos[n-1].id)} aria-label="Vorige objectfoto">‹</button><span>{n+1} / {photos.length} · {photo.titel}</span><button type="button" disabled={n===photos.length-1} onClick={()=>setSelected(photos[n+1].id)} aria-label="Volgende objectfoto">›</button></div>}
 </section>
}
