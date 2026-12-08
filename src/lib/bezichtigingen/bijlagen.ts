import {supabase} from '@/integrations/supabase/client';
export const MAX_BYTES=10*1024*1024;
const types:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif','application/pdf':'pdf'};
const bucket=()=>supabase.storage.from('bito-bezichtigingen');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function bijlagePad(visit:string,id:string,mime:string,bytes:number){
 if(!uuid.test(visit)||!uuid.test(id))throw new Error('Ongeldige registratie.');
 if(!Object.prototype.hasOwnProperty.call(types,mime))throw new Error('Kies een JPG, PNG, WebP, HEIC, HEIF of PDF.');
 if(!Number.isFinite(bytes)||bytes<=0||bytes>MAX_BYTES)throw new Error('Kies een bestand van maximaal 10 MB.');
 return visit+'/'+id+'.'+types[mime];
}
export async function uploadBijlage(visit:string,file:File){
 const path=bijlagePad(visit,crypto.randomUUID(),file.type,file.size);
 const {error}=await bucket().upload(path,file,{contentType:file.type,upsert:false,cacheControl:'0'});
 if(error)throw new Error('Bijlage kon niet worden opgeslagen. Controleer de registratie en probeer opnieuw.');
}
export async function leesBijlagen(visit:string){
 if(!uuid.test(visit))throw new Error('Ongeldige registratie.');
 const {data,error}=await bucket().list(visit,{limit:1000,sortBy:{column:'created_at',order:'desc'}});
 if(error)throw new Error('Bijlagen konden niet worden geladen.');
 return (data??[]).filter(f=>f.id&&/^[0-9a-f-]{36}[.](jpg|png|webp|heic|heif|pdf)$/.test(f.name));
}
function bestaandPad(visit:string,name:string){if(!uuid.test(visit)||!/^[0-9a-f-]{36}[.](jpg|png|webp|heic|heif|pdf)$/.test(name))throw new Error('Ongeldige bijlage.');return visit+'/'+name;}
export async function downloadBijlage(visit:string,name:string){
 const {data,error}=await bucket().download(bestaandPad(visit,name));
 if(error||!data)throw new Error('Bijlage kon niet worden opgehaald.');
 const url=URL.createObjectURL(data);const a=document.createElement('a');a.href=url;a.download='bezichtiging-'+name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function verwijderBijlage(visit:string,name:string){
 const {error}=await bucket().remove([bestaandPad(visit,name)]);
 if(error)throw new Error('Bijlage kon niet worden verwijderd.');
}
