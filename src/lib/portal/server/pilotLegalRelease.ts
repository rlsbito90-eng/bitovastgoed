import {createHash} from 'node:crypto';
import {pilotLegalDocuments,type PilotLegalDocuments} from '../../../../portal/pilotLegalContract';
// Closed SQL rehearsal and official v1 releases verified; the database
// still independently enforces the current exact references and active gate.
export const PILOT_LEGAL_STORAGE_APPROVED=true;
export function readPilotLegalRelease(raw:string|undefined):PilotLegalDocuments|null{
 try{
  const d=pilotLegalDocuments.parse(JSON.parse(raw??''));
  if(Object.values(d).some(x=>createHash('sha256').update(x.text,'utf8').digest('hex')!==x.hash))return null;
  return d;
 }catch{return null;}
}
