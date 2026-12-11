// Server-side only. Reference loaders are injected only after separate SQL
// authorization review. Never trust a browser-supplied reference or fallback
// to the NDA receipt ID as a combined legal proof ID.
import {receiptRow,type ReceiptPage} from '../../../../portal/receiptContract';
import {registrationProofRefs} from '../../../../portal/pilotRegistrationProofRefs';
export async function addRegistrationProofRefs(page:ReceiptPage,load:(registration:string)=>Promise<unknown>):Promise<ReceiptPage>{
 const items=[];
 for(const raw of page.items){
  const row=receiptRow.parse(raw);
  if(row.juridischeBewijzen!==undefined)throw Error('Unexpected unverified legal proof references');
  if(row.soort!=='platform_nda'||!row.registratie){items.push(row);continue;}
  const refs=registrationProofRefs.parse(await load(row.registratie.bewijs));
  items.push(receiptRow.parse({...row,juridischeBewijzen:refs}));
 }
 return {...page,items};
}
