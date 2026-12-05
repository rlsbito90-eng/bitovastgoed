// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {renderAgreementDocument,renderAgreementReceipt} from './agreementPdf';
const id='20000000-0000-4000-8000-000000000001',id2='20000000-0000-4000-8000-000000000002',datum='2026-11-29T12:00:00Z';
const tekst='Artikel 1 - Vertrouwelijkheid.\nDe Ontvanger behandelt de informatie vertrouwelijk.';
const hash=createHash('sha256').update(tekst).digest('hex');
describe('agreement PDF integrity',()=>{
 it('renders an official released document and historical proof',async()=>{
  const doc={snapshotId:id,conceptRevisie:4,titel:'Algemene geheimhoudingsovereenkomst',tekst,hash,goedgekeurdOp:datum,reviewer:'Synthetic reviewer',reviewReference:'Synthetic ref',releaseId:id2,versie:1,vrijgegevenOp:datum};
  const proof={bewijs:id,soort:'platform_nda' as const,objectId:null,voorwaardenId:id2,versie:1,hash,tekst,partij:'Synthetic company',contact:'Synthetic contact',datum,bevoegd:true as const,ingetrokken:false};
  for(const pdf of [await renderAgreementDocument(doc),await renderAgreementReceipt(proof)]){expect(Buffer.from(pdf).subarray(0,5).toString()).toBe('%PDF-');expect(pdf.length).toBeGreaterThan(1000);}
  const full={...proof,registratie:{bewijs:id2,partij:{naam:'Synthetic company',vertegenwoordiger:'Synthetic contact',adres:'Synthetic address',land:'Nederland',registratienummer:'12345678'},gecontroleerdOp:datum}};
  expect(Buffer.from(await renderAgreementReceipt(full)).subarray(0,5).toString()).toBe('%PDF-');
  await expect(renderAgreementReceipt({...full,registratie:{...full.registratie,partij:{...full.registratie.partij,naam:'Other party'}}})).rejects.toThrow();
  await expect(renderAgreementReceipt({...full,registratie:{...full.registratie,gecontroleerdOp:'2026-11-28T12:00:00Z'}})).rejects.toThrow();
  const older={...full,ingetrokken:true,bewijsrevisie:1,vervangt:null,vervangenDoor:id2};
  const newer={...full,bewijs:id2,bewijsrevisie:2,vervangt:id,vervangenDoor:null};
  for(const item of [older,newer])expect(Buffer.from(await renderAgreementReceipt(item)).subarray(0,5).toString()).toBe('%PDF-');
  await expect(renderAgreementReceipt({...older,ingetrokken:false})).rejects.toThrow();
  await expect(renderAgreementReceipt({...newer,vervangt:null})).rejects.toThrow();
  await expect(renderAgreementDocument({...doc,releaseId:null,versie:null,vrijgegevenOp:null})).rejects.toThrow('Official release required');
  await expect(renderAgreementReceipt({...proof,tekst:'Changed'})).rejects.toThrow('hash mismatch');
  await expect(renderAgreementReceipt({...proof,partij:null})).rejects.toThrow('snapshot unavailable');
 });
});
