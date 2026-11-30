import {describe,it,expect} from 'vitest';
import {compareCrmParty,normalizedEmail} from './crmPartyMatch';
const relation={bedrijfsnaam:'Synthetic B.V.',kvk_nummer:'12345678',vestigingsadres:'Example 1',vestigingspostcode:'1234 AB',vestigingsplaats:'Example',vestigingsland:'Nederland',soft_deleted_at:null};
const contact={naam:'Synthetic Contact',email:'buyer@example.invalid',relatie_id:'r'};
const party={naam:'Synthetic B.V.',registratienummer:'12345678',adres:'Example 1 1234 AB Example',land:'Nederland',vertegenwoordiger:'Synthetic Contact'};
describe('CRM legal source matching',()=>{
 it('uses complete existing fields and verified matching email without inferring authority',()=>{expect(compareCrmParty(party,relation,contact,'r','BUYER@example.invalid').eligible).toBe(true);expect(normalizedEmail('bad')).toBeNull();});
 it('blocks missing fields, wrong contact, deleted company and changed party',()=>{for(const r of [{...relation,vestigingspostcode:null},{...relation,soft_deleted_at:'2026-11-30'},{...relation,kvk_nummer:'12345679'}])expect(compareCrmParty(party,r,contact,'r','buyer@example.invalid').eligible).toBe(false);expect(compareCrmParty(party,relation,contact,'other','buyer@example.invalid').eligible).toBe(false);expect(compareCrmParty(party,relation,contact,'r','other@example.invalid').eligible).toBe(false);expect(compareCrmParty(party,relation,contact,'r',null).eligible).toBe(false);});
});
