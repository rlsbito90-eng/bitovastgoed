// Review-only renderer: not wired into any HTTP route or database transport.
// Only an authorized server-side historical query may supply these inputs.
import {createHash} from 'node:crypto';
import {Document,Page,Text,View,StyleSheet,renderToBuffer} from '@react-pdf/renderer';
import {pilotLegalDocuments,pilotOnboardingResponse} from '../../../../portal/pilotLegalContract';
const styles=StyleSheet.create({
 page:{padding:42,paddingBottom:60,fontFamily:'Helvetica',fontSize:10,lineHeight:1.5,color:'#072438'},
 heading:{fontSize:17,fontWeight:700,marginBottom:12},
 brand:{fontSize:11,color:'#86633f',letterSpacing:1.2,marginBottom:12},
 meta:{fontSize:9,marginBottom:4}, body:{marginTop:12,fontSize:10},
 footer:{position:'absolute',bottom:28,left:42,right:42,fontSize:8,color:'#52616c'}
});
function hash(text:string){return createHash('sha256').update(text,'utf8').digest('hex');}
export function checkPilotRegistrationProof(raw:unknown,historicalDocuments:unknown){
 const proof=pilotOnboardingResponse.parse(raw);
 const docs=pilotLegalDocuments.parse(historicalDocuments);
 const {nda,legal}=proof;
 if(nda.status!=='registratieakkoord'||!legal||legal.ndaBewijs!==nda.bewijs||legal.bewijs===nda.bewijs)throw Error('Historical registration proof required');
 if(legal.terms.releaseId!==docs.terms.releaseId||legal.terms.hash!==docs.terms.hash||
    legal.privacy.releaseId!==docs.privacy.releaseId||legal.privacy.hash!==docs.privacy.hash||
    hash(nda.tekst)!==nda.hash||hash(docs.terms.text)!==docs.terms.hash||hash(docs.privacy.text)!==docs.privacy.hash)
  throw Error('Historical document mismatch');
 if(Date.parse(legal.datum)<Date.parse(nda.datum))throw Error('Historical proof chronology mismatch');
 return {nda,legal,docs};
}
function Sheet({heading,metadata,text}:{heading:string;metadata:string[];text:string}){
 return <Page size="A4" style={styles.page} wrap>
  <Text fixed style={styles.brand}>BITO CONNECT | VERTROUWELIJK</Text>
  <Text style={styles.heading}>{heading}</Text>
  <View>{metadata.map((line,i)=><Text key={i} style={styles.meta}>{line}</Text>)}</View>
  <Text style={styles.body}>{text}</Text>
  <Text fixed style={styles.footer} render={({pageNumber,totalPages})=>'Historisch registratiebewijs - geen toegangsrecht | '+pageNumber+' / '+totalPages}/>
 </Page>;
}
/** Rendering does NOT establish ownership or approval. A future narrow SQL
 * port must verify issuer, subject, session, account/revision and both linked
 * historical evidence rows before passing immutable snapshots to this function.
 * Never use browser-supplied documents, current-release env or mutable CRM labels. */
export async function renderPilotRegistrationProof(raw:unknown,historicalDocuments:unknown){
 if(typeof window!=='undefined')throw Error('Server only');
 const {nda,legal,docs}=checkPilotRegistrationProof(raw,historicalDocuments);
 const p=nda.partij;
 const bytes=await renderToBuffer(<Document title="Juridisch registratiebewijs" author="Bito Vastgoed" subject="Historisch bewijs">
  <Sheet heading="Registratie en geheimhouding" metadata={[
   'Registratiebewijs: '+nda.bewijs,'Juridisch bewijs: '+legal.bewijs,'Accountrevisie: '+nda.accountRevision,
   'Partij: '+p.naam,'Vertegenwoordiger: '+p.vertegenwoordiger,'Adres: '+p.adres,'Land: '+p.land,
   'Registratienummer: '+p.registratienummer,'NDA akkoord op: '+nda.datum,
   'NDA versie: '+nda.nummer,'NDA versie-ID: '+nda.versie,'SHA-256 tekst: '+nda.hash,
   'Registratie is geen accountgoedkeuring of toegang tot vastgoedaanbod.'
  ]} text={nda.tekst}/>
  <Sheet heading="Gebruiksvoorwaarden - akkoord" metadata={[
   'Juridisch bewijs: '+legal.bewijs,'Akkoord op: '+legal.datum,'Titel: '+docs.terms.title,
   'Versie: '+docs.terms.version,'Release-ID: '+docs.terms.releaseId,'SHA-256 tekst: '+docs.terms.hash
  ]} text={docs.terms.text}/>
  <Sheet heading="Privacyverklaring - informatie" metadata={[
   'Juridisch bewijs: '+legal.bewijs,'Vastgelegd bij registratie op: '+legal.datum,'Titel: '+docs.privacy.title,
   'Versie: '+docs.privacy.version,'Release-ID: '+docs.privacy.releaseId,'SHA-256 tekst: '+docs.privacy.hash,
   'De privacyverklaring is informatie, geen toestemming voor marketing.'
  ]} text={docs.privacy.text}/>
 </Document>);
 if(bytes.length>5*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid PDF');
 return Uint8Array.from(bytes);
}
