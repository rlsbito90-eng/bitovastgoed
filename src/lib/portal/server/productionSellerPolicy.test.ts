// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readProductionSellerPolicy} from './productionSellerPolicy';
import {readProductionPilotPolicy} from './productionPilotPolicy';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1';
const seller='de000000-0000-4000-8000-000000000001',investor='de000000-0000-4000-8000-000000000002',publication='de000000-0000-4000-8000-000000000003';
const now=Date.parse('2026-12-16T12:00:00.000Z');
const env={BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'true',BITO_CONNECT_PRODUCTION_SELLER_SUBJECTS:JSON.stringify([seller]),BITO_CONNECT_PRODUCTION_PILOT_ENABLED:'true',BITO_CONNECT_PRODUCTION_PILOT_STARTS_AT:'2026-12-16T00:00:00.000Z',BITO_CONNECT_PRODUCTION_PILOT_EXPIRES_AT:'2026-12-20T00:00:00.000Z',BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:JSON.stringify([investor]),BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_ID:publication,BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:'1'};
const identity=(subject:string)=>({subject,issuer,emailVerified:true});
describe('independent verified seller authorization',()=>{
 it('permits only the separate seller identity and never extends investor pilot access',()=>{
  const sellers=readProductionSellerPolicy(env,issuer)!;
  const investors=readProductionPilotPolicy(env,issuer,now)!;
  expect(sellers.allows(identity(seller))).toBe(true);
  expect(sellers.allows(identity(investor))).toBe(false);
  expect(investors.allows(identity(seller),now)).toBe(false);
  expect(investors.allows(identity(investor),now)).toBe(true);
  expect(sellers.allows({...identity(seller),emailVerified:false})).toBe(false);
  expect(sellers.allows({...identity(seller),issuer:'https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1'})).toBe(false);
 });
 it('fails closed without explicit scope or with malformed configuration',()=>{
  for(const subjects of ['', '[]', '{}', '["not-uuid"]',JSON.stringify([seller,seller])]){
   expect(readProductionSellerPolicy({...env,BITO_CONNECT_PRODUCTION_SELLER_SUBJECTS:subjects},issuer)).toBeNull();
  }
  expect(readProductionSellerPolicy({...env,BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED:'false'},issuer)).toBeNull();
  expect(readProductionSellerPolicy(env,'invalid')).toBeNull();
 });
});
