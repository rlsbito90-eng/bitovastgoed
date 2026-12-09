// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {readPilotLegalRelease,PILOT_LEGAL_STORAGE_APPROVED} from './pilotLegalRelease';
const doc=(n:number,text:string)=>({releaseId:'20000000-0000-4000-8000-'+String(n).padStart(12,'0'),version:1,hash:createHash('sha256').update(text,'utf8').digest('hex'),title:'Fictief',text});
describe('pilot legal release hash and explicit hold',()=>{
 it('validates exact UTF-8 snapshot and rejects changed or missing text',()=>{const d={terms:doc(1,'Fictieve voorwaarden'),privacy:doc(2,'Fictieve privacy-informatie')};expect(readPilotLegalRelease(JSON.stringify(d))).toEqual(d);expect(readPilotLegalRelease(JSON.stringify({...d,terms:{...d.terms,text:'changed'}}))).toBeNull();expect(readPilotLegalRelease(undefined)).toBeNull()});
 it('leaves source-controlled production storage approval closed',()=>expect(PILOT_LEGAL_STORAGE_APPROVED).toBe(false));
});
