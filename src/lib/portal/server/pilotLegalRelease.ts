import {createHash} from 'node:crypto';
import {pilotLegalDocuments,type PilotLegalDocuments} from '../../../../portal/pilotLegalContract';
// Review only. Do not remove this source-controlled hold until an isolated
// SQL rehearsal, exact grants, durable evidence, access enforcement and
// owner-reviewed official document versions have been accepted.
export const PILOT_LEGAL_STORAGE_APPROVED=false;
export function readPilotLegalRelease(raw:string|undefined):PilotLegalDocuments|null{
 try{
  const d=pilotLegalDocuments.parse(JSON.parse(raw??''));
  if(Object.values(d).some(x=>createHash('sha256').update(x.text,'utf8').digest('hex')!==x.hash))return null;
  return d;
 }catch{return null;}
}
