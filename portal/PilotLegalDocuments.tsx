import type {PilotLegalDocuments as Documents} from './pilotLegalContract';
export default function PilotLegalDocuments({documents,accepted,onAccept,disabled=false}:{documents:Documents;accepted?:boolean;onAccept?:(value:boolean)=>void;disabled?:boolean}){
 return <section className="connect-legal-documents" aria-label="Gebruiksvoorwaarden en privacy">
  <h3>Gebruiksvoorwaarden en privacy</h3>
  <p>Lees hoe het besloten platform werkt en hoe wij persoonsgegevens verwerken. De privacyverklaring is informatie over verwerking, geen algemene toestemming voor verwerking of marketing.</p>
  {([['terms','Gebruiksvoorwaarden'],['privacy','Privacyverklaring']] as const).map(([key,label])=><details key={documents[key].releaseId} className="connect-legal-document"><summary>{label} · versie {documents[key].version}</summary><article tabIndex={0} aria-label={label}>{documents[key].text}</article></details>)}
  {onAccept&&<label className="connect-legal-check"><input type="checkbox" checked={accepted===true} disabled={disabled} onChange={e=>onAccept(e.target.checked)}/>Ik heb de gebruiksvoorwaarden gelezen en ga daarmee akkoord.</label>}
 </section>;
}
