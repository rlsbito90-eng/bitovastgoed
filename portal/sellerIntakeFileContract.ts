import {z} from 'zod';
const id=z.string().uuid();
export const maxIntakeFileBytes=3*1024*1024;
export const intakeFileCategories={huurovereenkomst:'Huurovereenkomst',huurlijst:'Huurderslijst / huurrol',plattegrond:'Plattegrond',foto:'Objectfoto',taxatie:'Taxatie / waardering',overig:'Overige objectinformatie'} as const;
export const intakeFileCategory=z.enum(['huurovereenkomst','huurlijst','plattegrond','foto','taxatie','overig']);
export const intakeFileMime=z.enum(['application/pdf','image/jpeg','image/png']);
export const intakeFileName=z.string().trim().min(1).max(160).refine(v=>!/[/\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v)&&!v.startsWith('.')&&!v.endsWith('.'));
export const intakeFileHeader=z.object({intakeId:id,requestId:id,naam:intakeFileName,categorie:intakeFileCategory,mime:intakeFileMime}).strict().refine(v=>v.mime==='application/pdf'?/\.pdf$/i.test(v.naam):v.mime==='image/jpeg'?/\.jpe?g$/i.test(v.naam):/\.png$/i.test(v.naam)).refine(v=>v.categorie!=='foto'||v.mime!=='application/pdf');
export const intakeFileItem=z.object({id,naam:intakeFileName,categorie:intakeFileCategory,mime:intakeFileMime,bytes:z.number().int().min(12).max(maxIntakeFileBytes),datum:z.string().datetime(),status:z.enum(['in_quarantaine','scan_geslaagd','geblokkeerd','controle_mislukt','overname_gepland','overgenomen'])}).strict();
export const intakeFileList=z.object({items:z.array(intakeFileItem).max(10)}).strict().refine(v=>new Set(v.items.map(f=>f.id)).size===v.items.length);
export const intakeFileReceipt=z.object({ok:z.literal(true),id}).strict();
export type IntakeFileHeader=z.infer<typeof intakeFileHeader>;
export type IntakeFileCategory=z.infer<typeof intakeFileCategory>;
export type IntakeFileList=z.infer<typeof intakeFileList>;
export type IntakeFileClient={upload:(meta:IntakeFileHeader,file:Blob,signal?:AbortSignal)=>Promise<unknown>;list:(intakeId:string,signal?:AbortSignal)=>Promise<unknown>};
export function intakeFileSignature(mime:string,b:Uint8Array){
 return b.length>=12&&b.length<=maxIntakeFileBytes&&(mime==='application/pdf'?String.fromCharCode(...b.slice(0,5))==='%PDF-':mime==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v):false);
}
export function maakSellerIntakeFileClient(token:()=>Promise<string|null>,send:typeof fetch=fetch):IntakeFileClient{
 const auth=async(signal?:AbortSignal)=>{const t=await token();if(!t||signal?.aborted)throw Error('Geen actuele sessie');return 'Bearer '+t};
 const response=async(r:Response)=>{if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Documentaanlevering niet beschikbaar');return r.json()};
 return {
  list:async(intakeId,signal)=>intakeFileList.parse(await response(await send('/api/verkoper/objectaanmelding/bestanden?intakeId='+id.parse(intakeId),{method:'POST',headers:{Authorization:await auth(signal),Accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error',signal}))),
  upload:async(meta,file,signal)=>{const m=intakeFileHeader.parse(meta);if(file.size<12||file.size>maxIntakeFileBytes||file.type!==m.mime)throw Error('Ongeldig bestand');
  return intakeFileReceipt.parse(await response(await send('/api/verkoper/objectaanmelding/bestanden?intakeId='+m.intakeId,{method:'POST',headers:{Authorization:await auth(signal),Accept:'application/json','Content-Type':m.mime,'X-Upload-Request':m.requestId,'X-Upload-Name':encodeURIComponent(m.naam),'X-Upload-Category':m.categorie},body:file,cache:'no-store',credentials:'same-origin',redirect:'error',signal})))}
 };
}
