import {renderToBuffer} from '@react-pdf/renderer';
import ConnectPublicationPDF,{type ReleasedImage} from '../../../components/pdf/ConnectPublicationPDF';
import {maakDocumentModel} from '../../../../portal/documentModel';
import type {ConnectPropositie} from '../../../../portal/presentatie';

type Input={propositie:ConnectPropositie;fingerprint:string;datum:string};
export interface BrochureGenerationStore{
 /** Trusted internal generation role only. Reads current released snapshot, not raw dossier. */
 load(id:string,revision:number):Promise<Input|null>;
 readImage(id:string,revision:number,mediaId:string,fingerprint:string):Promise<Uint8Array|null>;
 /** Atomic compare-and-store; recheck current publication, consent, media and fingerprint.
  * Never overwrite an existing revision; return false on a stale or duplicate job. */
 save(id:string,revision:number,fingerprint:string,bytes:Uint8Array,lease?:string):Promise<boolean>;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=/^[0-9a-f]{64}$/i;
const max=20*1024*1024;
const budget=40*1024*1024;
/** Server worker only; not exported through the public HTTP router.
 * Format and mode cannot be chosen by callers. */
export function maakBrochureGenerator(store:BrochureGenerationStore){
 return async(id:string,revision:number,lease?:string):Promise<'opgeslagen'|'niet_beschikbaar'|'verouderd'|'mislukt'>=>{
  try{
   if((lease!==undefined&&!uuid.test(lease))||!uuid.test(id)||!Number.isSafeInteger(revision)||revision<1||revision>2147483647)return 'niet_beschikbaar';
   const input=await store.load(id,revision);
   if(!input||input.propositie.id!==id||input.propositie.revision!==revision||!hash.test(input.fingerprint))return 'niet_beschikbaar';
   const model=maakDocumentModel(input.propositie,{variant:'brochure',mode:'vrijgegeven',datum:input.datum});
   const photos=model.media.filter(m=>m.type==='foto').sort((a,b)=>Number(Boolean(b.hoofdfoto))-Number(Boolean(a.hoofdfoto))).slice(0,3);
   const requested=[...photos,...model.media.filter(m=>m.type==='plattegrond')].filter(m=>m.mime==='image/jpeg'||m.mime==='image/png');
   if(requested.reduce((sum,m)=>sum+m.bytes,0)>budget)return 'mislukt';
   const images:ReleasedImage[]=[];
   for(const media of requested){
    const data=await store.readImage(id,revision,media.id,input.fingerprint);
    if(!data||data.byteLength!==media.bytes)return 'verouderd';
    // Ingestion must already have decoded, bounded and sanitized these files.
    const jpeg=media.mime==='image/jpeg'&&data[0]===255&&data[1]===216&&data[2]===255;
    const png=media.mime==='image/png'&&[137,80,78,71,13,10,26,10].every((n,i)=>data[i]===n);
    if(!jpeg&&!png)return 'mislukt';
    images.push({id:media.id,data});
   }
   const bytes=await renderToBuffer(<ConnectPublicationPDF model={model} images={images}/>);
   if(bytes.byteLength>max||bytes.subarray(0,5).toString()!=='%PDF-')return 'mislukt';
   return await store.save(id,revision,input.fingerprint,Uint8Array.from(bytes),lease)?'opgeslagen':'verouderd';
  }catch{return 'mislukt';}
 };
}
