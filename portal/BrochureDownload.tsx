import {useEffect,useRef,useState} from 'react';
export default function BrochureDownload({id,revision,load}:{id:string;revision:number;load:(id:string,revision:number,signal:AbortSignal)=>Promise<Blob>}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 async function download(){
  if(active.current)return;
  const ctrl=new AbortController();active.current=ctrl;setBusy(true);setError(false);
  try{
   const blob=await load(id,revision,ctrl.signal);
   if(ctrl.signal.aborted)return;
   if(blob.type!=='application/pdf')throw new Error('Ongeldig bestand');
   const url=URL.createObjectURL(blob);
   try{const a=document.createElement('a');a.href=url;a.download='Bito-Connect-Brochure-v'+revision+'.pdf';document.body.appendChild(a);a.click();a.remove();}
   finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
  }catch{if(!ctrl.signal.aborted)setError(true);}
  finally{if(active.current===ctrl){active.current=null;if(!ctrl.signal.aborted)setBusy(false);}}
 }
 return <div><button type="button" className="primary" disabled={busy} onClick={()=>void download()}>{busy?'Brochure controleren…':'Brochure downloaden (PDF)'}</button>{error&&<p role="alert">De brochure is niet beschikbaar. Controleer de actuele propositie.</p>}</div>;
}
