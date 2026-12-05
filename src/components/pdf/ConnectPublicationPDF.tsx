import {Document,Page,View,Text,Image,StyleSheet} from '@react-pdf/renderer';
import type {DocumentModel,DocumentRow} from '../../../portal/documentModel';

const navy='#072438',gold='#C89C69',muted='#52616c',border='#ded5c9';
const styles=StyleSheet.create({
 page:{padding:40,paddingBottom:68,fontFamily:'Helvetica',fontSize:10,color:navy,lineHeight:1.5},
 cover:{backgroundColor:navy,color:'#ffffff',padding:40,justifyContent:'space-between',fontFamily:'Helvetica'},
 brand:{fontSize:11,fontWeight:700,letterSpacing:2,color:gold},title:{fontSize:32,fontWeight:700,lineHeight:1.15,marginVertical:14},
 coverMeta:{fontSize:13,color:'#e8dfd4',lineHeight:1.5},
 hero:{width:'100%',height:270,objectFit:'cover',marginTop:22},
 coverCaption:{fontSize:8,color:'#e8dfd4',marginTop:5},coverRule:{width:48,height:2,backgroundColor:gold,marginTop:22},
 coverFacts:{flexDirection:'row',flexWrap:'wrap',gap:18,marginTop:24},coverFact:{width:'44%',borderTopWidth:.5,borderTopColor:gold,paddingTop:7},coverFactLabel:{fontSize:8,color:gold},coverFactValue:{fontSize:13,fontWeight:700,color:'#ffffff',marginTop:3},
 header:{borderBottomWidth:1,borderBottomColor:gold,paddingBottom:10,marginBottom:16},
 section:{marginTop:18,marginBottom:5,fontSize:15,fontWeight:700},body:{fontSize:10,lineHeight:1.6,marginBottom:6},
 row:{flexDirection:'row',paddingVertical:7,borderBottomWidth:.5,borderBottomColor:border},
 label:{width:'40%',color:muted},value:{width:'60%',fontWeight:700},
 footerRule:{position:'absolute',top:785,left:40,right:40,borderTopWidth:.5,borderTopColor:border},
 footerText:{position:'absolute',top:793,left:40,right:40,fontSize:8,color:muted},
 note:{fontSize:8,color:muted,marginTop:12},media:{width:'100%',height:250,objectFit:'contain',marginTop:10},
 plan:{width:'100%',height:600,objectFit:'contain',marginTop:12},caption:{fontSize:9,color:muted,marginTop:5},
});
// Only sanitized image bytes supplied by the trusted caller. No remote URLs.
export type ReleasedImage={id:string;data:Uint8Array};
function source(media:DocumentModel['media'][number],images:readonly ReleasedImage[]){
 const img=images.find(x=>x.id===media.id);
 if(!img||img.data.byteLength!==media.bytes||img.data.byteLength>20*1024*1024)return null;
 const d=img.data;
 const jpeg=media.mime==='image/jpeg'&&d[0]===255&&d[1]===216&&d[2]===255;
 const png=media.mime==='image/png'&&[137,80,78,71,13,10,26,10].every((n,i)=>d[i]===n);
 if(!jpeg&&!png)return null;
 return {data:Buffer.from(d),format:jpeg?'jpg' as const:'png' as const};
}
function Rows({rows}:{rows:DocumentRow[]}){return <>{rows.map(r=><View key={r.label} style={styles.row} wrap={false}><Text style={styles.label}>{r.label}</Text><Text style={styles.value}>{r.waarde}</Text></View>)}</>;}
export default function ConnectPublicationPDF({model,images=[]}:{model:DocumentModel;images?:readonly ReleasedImage[]}){
 const name=model.variant==='im'?'Informatiememorandum':'Vastgoedbrochure';
 if(model.variant==='im'&&model.mode!=='concept')throw new Error('IM uitsluitend intern');
 const brand=model.variant==='im'?'BITO VASTGOED':'BITO CONNECT';
 const classification=model.variant==='im'?'INTERN - NIET VOOR VERSPREIDING':model.mode==='concept'?'CONCEPT - NIET VRIJGEGEVEN':'VERTROUWELIJK';
 const photo=model.media.filter(m=>m.type==='foto').flatMap(m=>{const src=source(m,images);return src?[{m,src}]:[];});
 const plans=model.media.filter(m=>m.type==='plattegrond').flatMap(m=>{const src=source(m,images);return src?[{m,src}]:[];});
 const orderedPhotos=[...photo].sort((a,b)=>Number(Boolean(b.m.hoofdfoto))-Number(Boolean(a.m.hoofdfoto)));
 const includedPhotos=model.variant==='im'?orderedPhotos:orderedPhotos.slice(0,3);
 const embedded=new Set([...includedPhotos,...plans].map(x=>x.m.id));
 const unembedded=model.media.filter(m=>!embedded.has(m.id));
 const footerLine=classification+' | Versie '+model.revision+(model.watermerk?' | '+model.watermerk:'');
 return <Document title={name+' - '+model.titel} author="Bito Vastgoed" subject={classification}>
  <Page size="A4" style={styles.cover}>
   <View><Text style={styles.brand}>{brand}</Text><Text style={{color:gold,fontSize:10,marginTop:12}}>{name.toUpperCase()}</Text>
    <View style={styles.coverRule}/><Text style={styles.title}>{model.titel}</Text><Text style={styles.coverMeta}>{model.vastgoedtype} | {model.regio}</Text>
    {includedPhotos[0]&&<><Image style={styles.hero} src={includedPhotos[0].src}/><Text style={styles.coverCaption}>{includedPhotos[0].m.titel}</Text></>}
    <View style={styles.coverFacts}>{model.kerncijfers.filter(r=>r.label==='Vraagprijs'||r.label==='Oppervlakte').map(r=><View key={r.label} style={styles.coverFact}><Text style={styles.coverFactLabel}>{r.label}</Text><Text style={styles.coverFactValue}>{r.waarde}</Text></View>)}</View>
   </View>
   <View><Text style={styles.brand}>{classification}</Text><Text style={styles.coverMeta}>Versie {model.revision} | {model.datum.split('-').reverse().join('-')}</Text>{model.watermerk&&<Text style={styles.coverMeta}>{model.watermerk}</Text>}</View>
  </Page>
  <Page size="A4" style={styles.page} wrap>
   <View style={styles.header} fixed><Text style={styles.brand}>{brand}</Text><Text>{name} | {classification}</Text></View>
   {model.kerncijfers.length>0&&<><Text style={styles.section} minPresenceAhead={45}>Investeringssamenvatting</Text><Rows rows={model.kerncijfers}/></>}
   {model.peildatum&&<Text style={styles.note}>Gegevens per {model.peildatum.split('-').reverse().join('-')}</Text>}
   <Text style={styles.section} minPresenceAhead={30}>Objectomschrijving</Text><Text style={styles.body}>{model.samenvatting}</Text>
   <Text style={styles.section} minPresenceAhead={45}>Objectkenmerken</Text><Rows rows={model.kenmerken}/>
   {includedPhotos.length>1&&<><Text style={styles.section} minPresenceAhead={50}>Fotoreportage</Text>{includedPhotos.slice(1).map(({m,src})=><View key={m.id} wrap={false}><Image src={src} style={styles.media}/><Text style={styles.caption}>{m.titel}</Text></View>)}</>}
   {unembedded.length>0&&<><Text style={styles.section} minPresenceAhead={30}>Overige vrijgegeven bestanden</Text>{unembedded.map(m=><Text style={styles.body} key={m.id}>{m.titel} - afzonderlijk bestand, niet opgenomen in deze PDF</Text>)}</>}
   <Text style={styles.section} minPresenceAhead={30}>Contact en toelichting</Text><Text style={styles.body}>Bito Vastgoed | info@bitovastgoed.nl</Text>
   <Text style={styles.note}>Dit document geeft de geselecteerde informatie weer op de vermelde versie. Controleer de gegevens en documentatie bij je eigen beoordeling. Aan deze presentatie kunnen geen rechten worden ontleend.</Text>
   <View fixed style={styles.footerRule}/><Text fixed style={styles.footerText} render={({pageNumber,totalPages})=>footerLine+' | '+pageNumber+' / '+totalPages}/>
  </Page>
  {plans.map(({m,src})=><Page key={m.id} size="A4" style={styles.page}><Text style={styles.brand}>{brand} | PLATTEGROND</Text><Text style={styles.section}>{m.titel}</Text><Image src={src} style={styles.plan}/><View fixed style={styles.footerRule}/><Text fixed style={styles.footerText} render={({pageNumber,totalPages})=>footerLine+' | '+pageNumber+' / '+totalPages}/></Page>)}
 </Document>;
}
