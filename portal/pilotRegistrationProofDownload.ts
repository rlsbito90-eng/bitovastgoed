import {z} from 'zod';
import {ownReceiptDownload,relationReceiptDownload,downloadAgreementPdf} from './receiptContract';
export const ownRegistrationProofDownload=ownReceiptDownload.extend({soort:z.literal('juridische_registratie')}).strict();
export const relationRegistrationProofDownload=relationReceiptDownload.extend({soort:z.literal('juridische_registratie')}).strict();
export async function downloadOwnRegistrationProof(token:string,bewijs:string,send:typeof fetch=fetch){
 const cmd=ownRegistrationProofDownload.parse({bewijs,soort:'juridische_registratie'});
 return downloadAgreementPdf(token,'/api/portal/akkoorden/bewijs-pdf',cmd,'registratiebewijs-'+cmd.bewijs+'.pdf',send);
}
export async function downloadRelationRegistrationProof(token:string,relatieId:string,bewijs:string,send:typeof fetch=fetch){
 const cmd=relationRegistrationProofDownload.parse({relatieId,bewijs,soort:'juridische_registratie'});
 return downloadAgreementPdf(token,'/api/internal/connect/relatieakkoord-pdf',cmd,'registratiebewijs-'+cmd.bewijs+'.pdf',send);
}
