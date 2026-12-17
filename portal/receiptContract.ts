import {registrationProofRefs} from './pilotRegistrationProofRefs';
import {z} from 'zod';
import {onboardingParty} from './onboardingContract';
const id=z.string().uuid(),hash=z.string().regex(/^[0-9a-f]{64}$/),date=z.string().datetime({offset:true});
export const receiptRow=z.object({
 bewijs:id,soort:z.enum(['platform_nda','object_nda','buyer_fee']),objectId:id.nullable(),
 // Optional immutable context captured from the authorized release at acceptance.
 // Legacy evidence stays valid without it; never resolve live CRM object labels.
 propositie:z.object({titel:z.string().trim().min(1).max(160),regio:z.string().trim().min(1).max(160),publicatieId:id,revision:z.number().int().positive()}).strict().optional(),percentageBp:z.number().int().min(1).max(10000).optional(),voorwaardenId:id,versie:z.number().int().positive(),hash,tekst:z.string().min(1).max(12000),partij:z.string().min(1).max(250).nullable(),contact:z.string().min(1).max(250).nullable(),datum:date,bevoegd:z.literal(true),ingetrokken:z.boolean(),bewijsrevisie:z.number().int().positive().optional(),vervangt:id.nullable().optional(),vervangenDoor:id.nullable().optional(),registratie:z.object({bewijs:id,partij:onboardingParty,gecontroleerdOp:date}).strict().optional(),juridischeBewijzen:registrationProofRefs.optional()
}).strict().refine(x=>(x.soort==='platform_nda')===(x.objectId===null)).refine(x=>!x.propositie||x.objectId!==null).refine(x=>x.percentageBp===undefined||x.soort==='buyer_fee').refine(x=>x.bewijsrevisie===undefined?(x.vervangt===undefined&&x.vervangenDoor===undefined):(x.soort==='platform_nda'&&x.vervangt!==undefined&&x.vervangenDoor!==undefined&&(x.bewijsrevisie===1)===(x.vervangt===null)&&x.vervangt!==x.bewijs&&x.vervangenDoor!==x.bewijs&&(!x.vervangenDoor||x.ingetrokken))).refine(x=>!x.registratie||(x.soort==='platform_nda'&&x.partij===x.registratie.partij.naam&&x.contact===x.registratie.partij.vertegenwoordiger&&Date.parse(x.registratie.gecontroleerdOp)>=Date.parse(x.datum))).refine(x=>x.juridischeBewijzen===undefined||(x.soort==='platform_nda'&&!!x.registratie&&x.juridischeBewijzen.every(r=>r.ndaBewijs===x.registratie?.bewijs&&r.bewijs!==x.bewijs&&Date.parse(r.datum)>=Date.parse(x.datum))));
export const receiptRows=z.array(receiptRow).max(26);
export const receiptPage=z.object({items:z.array(receiptRow).max(25),nextCursor:id.nullable()}).strict();
export const ownReceiptCommand=z.object({cursor:id.nullable()}).strict();
export const relationReceiptCommand=ownReceiptCommand.extend({relatieId:id}).strict();
export const relationReceiptPage=receiptPage.extend({relatieId:id}).strict();
export type ReceiptRow=z.infer<typeof receiptRow>;
export type ReceiptPage=z.infer<typeof receiptPage>;
export function paginateReceipts(raw:unknown){const rows=receiptRows.parse(raw);return {items:rows.slice(0,25),nextCursor:rows.length===26?rows[24].bewijs:null};}
export const receiptTitles={platform_nda:'Algemene geheimhoudingsovereenkomst',object_nda:'Aanvullende geheimhoudingsovereenkomst',buyer_fee:'Koperfee-overeenkomst'} as const;
export function maakOwnReceiptClient(token:()=>Promise<string|null>,send:typeof fetch=fetch){
 return async(cursor:string|null)=>{
  const cmd=ownReceiptCommand.parse({cursor});const t=await token();if(!t)throw Error('Geen sessie');
  const r=await send('/api/portal/akkoorden/historie',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(cmd),credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error('Overeenkomsten niet beschikbaar');
  return receiptPage.parse(await r.json());
 };
}

export const ownReceiptDownload=z.object({bewijs:id}).strict();
export const relationReceiptDownload=ownReceiptDownload.extend({relatieId:id}).strict();
/** Download only bytes returned by the authenticated server; never construct a
 * purported signed receipt from mutable browser data. */
const externalPdfPaths=new Set(['/api/portal/akkoorden/registratie-pdf','/api/portal/akkoorden/platform-pdf','/api/portal/akkoorden/bewijs-pdf']);
export async function downloadAgreementPdf(token:string,path:string,command:unknown,filename:string,send:typeof fetch=fetch){
 const r=await send(path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/pdf'},body:JSON.stringify(command),credentials:externalPdfPaths.has(path)?'same-origin':'omit',cache:'no-store',redirect:'error'});
 if(!r.ok||r.headers.get('Content-Type')?.split(';')[0]!=='application/pdf')throw Error('PDF niet beschikbaar');
 const bytes=await r.arrayBuffer();if(bytes.byteLength<5||bytes.byteLength>5*1024*1024||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('Ongeldig PDF-document');
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 const link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
