import {createHash} from 'node:crypto';
import {Document,Page,View,Text,StyleSheet,renderToBuffer} from '@react-pdf/renderer';
import {receiptRow,receiptTitles,type ReceiptRow} from '../../../../portal/receiptContract';
import {documentHistorySchema,type DocumentHistory} from '../agreementTemplateClient';
const styles=StyleSheet.create({
 page:{padding:42,paddingBottom:62,fontFamily:'Helvetica',fontSize:10,color:'#072438',lineHeight:1.5},
 header:{borderBottomWidth:1,borderBottomColor:'#C89C69',paddingBottom:10,marginBottom:15},
 brand:{fontSize:11,fontWeight:700,letterSpacing:1.5,color:'#86633f'},
 title:{fontSize:19,fontWeight:700,marginBottom:8},sub:{fontSize:10,color:'#52616c',marginBottom:8},
 row:{marginBottom:4,fontSize:9},body:{fontSize:10,lineHeight:1.55,marginBottom:6},
 footer:{position:'absolute',bottom:30,left:42,right:42,fontSize:8,color:'#52616c',borderTopWidth:.5,borderTopColor:'#ded5c9',paddingTop:5}
});
function checked(text:string,hash:string){if(createHash('sha256').update(text,'utf8').digest('hex')!==hash)throw Error('Document hash mismatch');}
function Pdf({title,classification,metadata,text}:{title:string;classification:string;metadata:string[];text:string}){
 return <Document title={title} author="Bito Vastgoed" subject={classification}><Page size="A4" style={styles.page} wrap>
  <View fixed style={styles.header}><Text style={styles.brand}>BITO CONNECT</Text><Text style={styles.sub}>{classification}</Text></View>
  <Text style={styles.title}>{title}</Text>{metadata.map((v,i)=><Text key={i} style={styles.row}>{v}</Text>)}
  <Text style={styles.body}>{text}</Text>
  <Text fixed style={styles.footer} render={({pageNumber,totalPages})=>classification+' | '+pageNumber+' / '+totalPages}/>
 </Page></Document>;
}
async function render(element:Parameters<typeof renderToBuffer>[0]){const b=await renderToBuffer(element);if(b.length>5*1024*1024||b.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid document');return Uint8Array.from(b);}
/** Only call after server scope authorization. Never accept a PDF body or
 * identity labels from a browser. No claim of qualified electronic signature. */
export async function renderAgreementReceipt(raw:ReceiptRow){
 const e=receiptRow.parse(raw);checked(e.tekst,e.hash);
 if(!e.partij||!e.contact)throw Error('Historical party snapshot unavailable');
 return render(<Pdf title={receiptTitles[e.soort]} classification="DIGITAAL AKKOORDBEWIJS - VERTROUWELIJK" text={e.tekst} metadata={[
  'Ontvanger: '+e.partij,'Vertegenwoordiger: '+e.contact,
  ...(e.registratie?['Vestigingsadres: '+e.registratie.partij.adres,'Land van registratie: '+e.registratie.partij.land,'Registratienummer: '+e.registratie.partij.registratienummer,'Oorspronkelijk registratiebewijs: '+e.registratie.bewijs,'Partij en bevoegdheid intern gecontroleerd op: '+new Date(e.registratie.gecontroleerdOp).toISOString()]:['Volledige juridische partijgegevens niet in dit bewijs vastgelegd.']),
  'Bevoegdheid verklaard: ja','Akkoord op: '+new Date(e.datum).toISOString(),
  'Voorwaardenversie: '+e.versie,'Bewijsnummer: '+e.bewijs,
  ...(e.bewijsrevisie?['Persoonlijke bewijsrevisie: '+e.bewijsrevisie,...(e.vervangt?['Vervangt bewijs: '+e.vervangt]:[]),...(e.vervangenDoor?['Vervangen door bewijs: '+e.vervangenDoor]:[])]:[]),'Voorwaarden-ID: '+e.voorwaardenId,
  ...(e.objectId?['Objectreferentie: '+e.objectId]:[]),
  ...(e.propositie?['Propositie bij akkoord: '+e.propositie.titel,'Regio bij akkoord: '+e.propositie.regio,'Publicatie-ID: '+e.propositie.publicatieId,'Publicatieversie bij akkoord: '+e.propositie.revision]:[]),
  ...(e.percentageBp!==undefined?['Koperfee bij akkoord: '+(e.percentageBp/100).toLocaleString('nl-NL',{maximumFractionDigits:2})+'% excl. btw (grondslag conform overeenkomst)']:[]),'Status bewijs: '+(e.vervangenDoor?'technisch vervangen (historisch akkoord blijft bewaard)':e.ingetrokken?'ingetrokken':'geregistreerd (historisch bewijs, geen toegangsrecht)'),
  'SHA-256 tekst: '+e.hash
 ]}/>);
}
export async function renderAgreementDocument(raw:DocumentHistory['items'][number]){
 const s=documentHistorySchema.parse({key:'pdf_document',items:[raw]}).items[0];checked(s.tekst,s.hash);
 if(!s.releaseId||s.versie===null||!s.vrijgegevenOp)throw Error('Official release required');
 return render(<Pdf title={s.titel} classification="OFFICIEEL DOCUMENT - GEEN PERSOONLIJK AKKOORDBEWIJS" text={s.tekst} metadata={[
  'Versie: '+s.versie,'Vrijgegeven op: '+new Date(s.vrijgegevenOp).toISOString(),'Document-ID: '+s.releaseId,'SHA-256 tekst: '+s.hash
 ]}/>);
}

export function agreementPdfResponse(bytes:Uint8Array,filename:string){
 if(!/^[a-z0-9-]+\.pdf$/.test(filename)||bytes.length>5*1024*1024||Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')throw Error('Invalid PDF');
 return new Response(Uint8Array.from(bytes).buffer,{status:200,headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+filename+'"','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
}

/** Authorized current platform text, not an acceptance or signed document. */
export async function renderPlatformNdaPreview(raw:import('../../../../portal/versionedTermsContract').PlatformTermsResponse){
 if(!raw.nummer)throw Error('Official terms number unavailable');checked(raw.tekst,raw.hash);
 return render(<Pdf title="Algemene geheimhoudingsovereenkomst" classification="GEHEIMHOUDINGSOVEREENKOMST - GEEN AKKOORDBEWIJS" text={raw.tekst} metadata={['Versie: '+raw.nummer,'Voorwaarden-ID: '+raw.versie,'SHA-256 tekst: '+raw.hash]}/>);
}
