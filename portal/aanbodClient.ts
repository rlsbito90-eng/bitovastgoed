import {projectPresentatie,MAX_MEDIA_BYTES,type ConnectPropositie as BeslotenPropositie,type MediaItem} from './presentatie';
import {maakAgreementClient,type AgreementClient} from './agreementContract';
import type {AanbodPage} from './AanbodOverzicht';

export interface AanbodClient{
 voorwaarden?:AgreementClient;
 lijst(cursor:string|null):Promise<AanbodPage>;
 detail(id:string):Promise<BeslotenPropositie|null>;
 brochure?(id:string,revision:number,signal:AbortSignal):Promise<Blob>;
 media?(id:string,revision:number,item:MediaItem,signal:AbortSignal):Promise<Blob>;
}
function record(v:unknown):v is Record<string,unknown>{return Boolean(v)&&typeof v==='object'&&!Array.isArray(v);}
const string=(v:unknown):v is string=>typeof v==='string';
const optionalString=(v:unknown):v is string|null=>v===null||string(v);
const number=(v:unknown):v is number|null=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0);
export function projectAanbodItem(v:unknown,detail=false):BeslotenPropositie{
 if(!record(v)||!string(v.id)||!v.id||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||
 !string(v.titel)||!string(v.regio)||!string(v.vastgoedtype)||!string(v.samenvatting)||
 !number(v.vraagprijs)||!number(v.jaarhuur)||!number(v.oppervlakte)||!optionalString(v.verhuursituatie)||!optionalString(v.strategie))throw new Error('Ongeldig aanbod');
 const p=projectPresentatie(v.presentatie);
 // List data intentionally excludes address, full media manifest and extra terms.
 const presentatie=detail?p:p?{oppervlakteType:p.oppervlakteType,huurgrondslag:p.huurgrondslag,prijsconditie:p.prijsconditie,peildatum:p.peildatum,rendementsbasisBevestigd:p.rendementsbasisBevestigd,adres:null,bouwjaar:null,energielabel:null,aantalEenheden:null,media:p.media.filter(m=>m.type==='foto'&&m.hoofdfoto)}:undefined;
 return {id:v.id,revision:v.revision,titel:v.titel,regio:v.regio,vastgoedtype:v.vastgoedtype,samenvatting:v.samenvatting,vraagprijs:v.vraagprijs,jaarhuur:v.jaarhuur,oppervlakte:v.oppervlakte,verhuursituatie:v.verhuursituatie,strategie:v.strategie,...(presentatie?{presentatie}:{}),...(detail?{brochureBeschikbaar:v.brochureBeschikbaar===true}:{})};
}
/** Same-origin endpoints, no persistent cache, token resolved for each request. */
export function maakAanbodClient(token:()=>Promise<string|null>):AanbodClient{
 async function post(path:string){
  const t=await token();if(!t)throw new Error('Geen sessie');
  return fetch(path,{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error'});
 }
 return {
  voorwaarden:maakAgreementClient(token),
  async lijst(cursor){
   const r=await post('/api/portal/aanbod'+(cursor?'?cursor='+encodeURIComponent(cursor):''));
   if(!r.ok)throw new Error('Aanbod niet beschikbaar');
   const v:unknown=await r.json();if(!record(v)||v.ok!==true||!Array.isArray(v.items)||v.items.length>24||
     !(v.nextCursor===null||(typeof v.nextCursor==='string'&&v.nextCursor.length<=512)))throw new Error('Ongeldig aanbod');
   return {items:v.items.map(item=>projectAanbodItem(item)),nextCursor:v.nextCursor as string|null};
  },
  async brochure(id,revision,signal){
   const t=await token();if(!t)throw new Error('Geen sessie');
   const params=new URLSearchParams({id,revision:String(revision)});
   const r=await fetch('/api/portal/aanbod/brochure?'+params,{method:'POST',headers:{Authorization:'Bearer '+t,Accept:'application/pdf'},cache:'no-store',credentials:'same-origin',redirect:'error',signal});
   if(!r.ok||r.headers.get('Content-Type')?.split(';')[0]!=='application/pdf'||!r.body)throw new Error('Brochure niet beschikbaar');
   const reader=r.body.getReader();const chunks:Uint8Array[]=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_MEDIA_BYTES)throw new Error('Brochure te groot');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
   if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw new Error('Ongeldige brochure');
   return new Blob([bytes],{type:'application/pdf'});
  },
  async media(id,revision,item,signal){
   const t=await token();if(!t)throw new Error('Geen sessie');
   const params=new URLSearchParams({id,revision:String(revision),mediaId:item.id});
   const r=await fetch('/api/portal/aanbod/media?'+params,{method:'POST',headers:{Authorization:'Bearer '+t,Accept:item.mime},cache:'no-store',credentials:'same-origin',redirect:'error',signal});
   if(!r.ok||r.headers.get('Content-Type')?.split(';')[0]!==item.mime||!r.body||item.bytes>MAX_MEDIA_BYTES)throw new Error('Bestand niet beschikbaar');
   const reader=r.body.getReader();const chunks:Uint8Array[]=[];let total=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>item.bytes||total>MAX_MEDIA_BYTES)throw new Error('Bestand te groot');chunks.push(value);}}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   if(total!==item.bytes)throw new Error('Bestand gewijzigd');
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
   return new Blob([bytes],{type:item.mime});
  },
  async detail(id){
   const r=await post('/api/portal/aanbod/detail?id='+encodeURIComponent(id));
   if(r.status===404)return null;
   if(!r.ok)throw new Error('Propositie niet beschikbaar');
   const v:unknown=await r.json();if(!record(v)||v.ok!==true)throw new Error('Ongeldig aanbod');
   const item=projectAanbodItem(v.item,true);if(item.id!==id)throw new Error('Ongeldige propositie');
   return item;
  },
 };
}
