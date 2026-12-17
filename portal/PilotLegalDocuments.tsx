import {useId,useRef,useState} from 'react';
import type {PilotLegalDocuments as Documents} from './pilotLegalContract';

const labels={terms:'Gebruiksvoorwaarden',privacy:'Privacyverklaring'} as const;

/** Read-only, compact legal access on sign-in and request-link screens.
 * Explicit agreement remains a separate authenticated registration step. */
function CompactLegalLinks({documents}:{documents:Documents}){
 const dialog=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 const [selected,setSelected]=useState<keyof typeof labels>('terms');
 function open(key:keyof typeof labels){setSelected(key);dialog.current?.showModal();}
 return <div className="connect-legal-links">
  <nav aria-label="Juridische documenten"><button type="button" onClick={()=>open('terms')}>{labels.terms}</button><span aria-hidden="true">·</span><button type="button" onClick={()=>open('privacy')}>{labels.privacy}</button></nav>
  <dialog ref={dialog} className="connect-legal-dialog" aria-labelledby={titleId}>
   <div className="connect-legal-dialog-header"><h2 id={titleId}>{labels[selected]}</h2><button type="button" onClick={()=>dialog.current?.close()}>Sluiten</button></div>
   <article tabIndex={0} aria-label={labels[selected]}>{documents[selected].text}</article>
  </dialog>
 </div>;
}

export default function PilotLegalDocuments({documents,accepted,onAccept,disabled=false}:{documents:Documents;accepted?:boolean;onAccept?:(value:boolean)=>void;disabled?:boolean}){
 if(!onAccept)return <CompactLegalLinks documents={documents}/>;
 return <section className="connect-legal-documents" aria-label="Gebruiksvoorwaarden en privacy">
  <h3>Gebruiksvoorwaarden en privacy</h3>
  <p>Lees hoe het besloten platform werkt en hoe wij persoonsgegevens verwerken. De privacyverklaring is informatie over verwerking, geen algemene toestemming voor verwerking of marketing.</p>
  {(['terms','privacy'] as const).map(key=><details key={documents[key].releaseId} className="connect-legal-document"><summary>{labels[key]}</summary><article tabIndex={0} aria-label={labels[key]}>{documents[key].text}</article></details>)}
  <label className="connect-legal-check"><input type="checkbox" checked={accepted===true} disabled={disabled} onChange={e=>onAccept(e.target.checked)}/>Ik heb de gebruiksvoorwaarden gelezen en ga daarmee akkoord.</label>
 </section>;
}
