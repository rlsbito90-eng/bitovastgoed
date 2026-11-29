import {useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {maakDocumentModel,type DocumentVariant} from '../../../portal/documentModel';
import type {Presentatie} from '../../../portal/presentatie';
import type {PublicatieConcept} from '@/lib/portal/publicatieSnapshot';

/** Internal draft export only; a released export must be authorized server-side. */
export default function ConnectDocumentDownload({concept,presentatie}:{concept:PublicatieConcept;presentatie?:Presentatie}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const running=useRef(false);
 async function download(variant:DocumentVariant){
  if(running.current)return;running.current=true;setBusy(true);setError(false);
  try{
   const model=maakDocumentModel({id:concept.id,revision:concept.revision,...concept.inhoud,presentatie},{variant,mode:'concept',datum:new Date().toISOString().slice(0,10)});
   const [{pdf},{default:Template}]=await Promise.all([import('@react-pdf/renderer'),import('@/components/pdf/ConnectPublicationPDF')]);
   const blob=await pdf(<Template model={model}/>).toBlob();
   const url=URL.createObjectURL(blob);
   try{const a=document.createElement('a');a.href=url;a.download='Bito-Connect-'+variant+'-CONCEPT-v'+concept.revision+'.pdf';document.body.appendChild(a);a.click();a.remove();}
   finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
  }catch{setError(true);}
  finally{running.current=false;setBusy(false);}
 }
 return <section className="border rounded-md p-3 space-y-2" aria-label="Conceptdocumenten"><h3 className="text-sm font-semibold">IM en brochure</h3><p className="text-xs text-muted-foreground">Het IM is uitsluitend intern. De brochure is een concept van de externe presentatie. Geen externe vrijgave; beeldmateriaal volgt na koppeling.</p>
  <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void download('im')}>Intern IM downloaden</Button><Button variant="outline" disabled={busy} onClick={()=>void download('brochure')}>Brochureconcept downloaden</Button></div>
  {error&&<p role="alert" className="text-sm">Document niet gegenereerd. Controleer of titel, regio, vastgoedtype en omschrijving zijn ingevuld.</p>}
 </section>;
}
