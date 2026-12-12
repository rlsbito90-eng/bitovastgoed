import {describe,it,expect} from 'vitest';
import {roleSellerChoices} from './brokerageRoleSellerChoices';
const id=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const objectId=id(1),seller=id(2),owner=id(3),other=id(4);
const row={id:objectId,verkoper_relatie_id:seller,eigenaar_relatie_id:owner,is_archived:false,soft_deleted_at:null};
const relations=[{id:seller,label:'Seller'},{id:owner,label:'Owner'},{id:other,label:'Other'}];
describe('current object seller choices',()=>{
 it('returns only active directory choices linked as current seller or owner',()=>{
  expect(roleSellerChoices([row],objectId,relations)).toEqual({archived:false,sellers:relations.slice(0,2)});
  expect(roleSellerChoices([{...row,eigenaar_relatie_id:seller}],objectId,relations).sellers).toEqual(relations.slice(0,1));
  expect(roleSellerChoices([row],objectId,relations.slice(1)).sellers).toEqual([relations[1]]);
  expect(roleSellerChoices([{...row,is_archived:true}],objectId,relations).archived).toBe(true);
 });
 it('rejects missing, duplicate, deleted, wrong scope and unexpected data',()=>{
  for(const rows of [[],[row,row],[{...row,id:other}],[{...row,soft_deleted_at:'2026-01-01'}],[{...row,private:'x'}],[{...row,verkoper_relatie_id:'invalid'}]])expect(()=>roleSellerChoices(rows,objectId,relations)).toThrow();
 });
});
