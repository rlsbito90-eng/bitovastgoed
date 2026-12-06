import {describe,expect,it} from 'vitest';
import {receiptRow,type ReceiptRow} from '../../../portal/receiptContract';
import {groupReceipts} from '../../../portal/MyAgreements';

const objectId='00000000-0000-4000-8000-000000000001';
const otherObject='00000000-0000-4000-8000-000000000002';
const publicationId='00000000-0000-4000-8000-000000000003';
const makeId=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const receipt=(n:number,changes:Partial<ReceiptRow>={}):ReceiptRow=>receiptRow.parse({
 bewijs:makeId(n),soort:'object_nda',objectId,voorwaardenId:makeId(90),versie:1,
 hash:'a'.repeat(64),tekst:'Fictieve voorwaarden',partij:'Test BV',contact:'Testpersoon',
 datum:'2026-12-01T10:00:00Z',bevoegd:true,ingetrokken:false,...changes
});
const historical={titel:'Fictieve bedrijfsruimte',regio:'Randstad',publicatieId:publicationId,revision:1};

describe('proposition-grouped receipt presentation',()=>{
 it('groups by immutable object id, not display title, with general agreements first',()=>{
  const nda=receipt(10,{propositie:historical});
  const fee=receipt(11,{soort:'buyer_fee',percentageBp:150,propositie:{...historical,titel:'Later vrijgegeven titel',revision:2},datum:'2026-12-02T10:00:00Z'});
  const general=receipt(12,{objectId:null,soort:'platform_nda'});
  const distinct=receipt(13,{objectId:otherObject,propositie:{...historical,publicatieId:makeId(88)}});
  const groups=groupReceipts([nda,fee,general,distinct],'','all');
  expect(groups[0]).toEqual([null,[general]]);
  expect(groups.find(([id])=>id===objectId)?.[1]).toEqual([fee,nda]);
  expect(groups.find(([id])=>id===otherObject)?.[1]).toEqual([distinct]);
 });
 it('filters only loaded evidence, by historical title, region, type and object reference',()=>{
  const nda=receipt(10,{propositie:historical});
  const fee=receipt(11,{soort:'buyer_fee',percentageBp:150,propositie:historical});
  expect(groupReceipts([nda,fee],'  RANDSTAD ','buyer_fee')).toEqual([[objectId,[fee]]]);
  expect(groupReceipts([nda,fee],'bedrijfsruimte','object_nda')).toEqual([[objectId,[nda]]]);
  expect(groupReceipts([nda],objectId,'all')).toEqual([[objectId,[nda]]]);
  expect(groupReceipts([nda],'onbekend','all')).toEqual([]);
 });
 it('retains legacy evidence without making up a title or a fee',()=>{
  const old=receipt(10,{soort:'buyer_fee'});
  expect(old.propositie).toBeUndefined();
  expect(old.percentageBp).toBeUndefined();
  expect(groupReceipts([old],'','all')).toEqual([[objectId,[old]]]);
  expect(groupReceipts([old],'Randstad','all')).toEqual([]);
 });
 it('rejects proposition data on a general receipt and fee data on NDA receipts',()=>{
  const platform=receipt(10,{soort:'platform_nda',objectId:null});
  const nda=receipt(11);
  expect(receiptRow.safeParse({...platform,propositie:historical}).success).toBe(false);
  expect(receiptRow.safeParse({...nda,percentageBp:150}).success).toBe(false);
  expect(receiptRow.safeParse({...nda,soort:'buyer_fee',percentageBp:0}).success).toBe(false);
  expect(receiptRow.safeParse({...nda,propositie:{...historical,revision:0}}).success).toBe(false);
 });
});
