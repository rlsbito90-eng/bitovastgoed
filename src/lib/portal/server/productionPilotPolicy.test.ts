// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {readProductionPilotPolicy} from './productionPilotPolicy';
const subject='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',issuer='https://zyxwvutsrqponmlkjihg.supabase.co/auth/v1';
const start='2026-12-09T12:00:00.000Z',end='2026-12-12T12:00:00.000Z',now=Date.parse(start);
const env={BITO_CONNECT_PRODUCTION_PILOT_ENABLED:'true',BITO_CONNECT_PRODUCTION_PILOT_STARTS_AT:start,BITO_CONNECT_PRODUCTION_PILOT_EXPIRES_AT:end,BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:JSON.stringify([subject]),BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_ID:other,BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:'2'};
const identity={subject,issuer,emailVerified:true};
describe('time-bounded external production pilot',()=>{
 it('permits only verified invited identity within exact window',()=>{const p=readProductionPilotPolicy(env,issuer,now)!;expect(p.allows(identity,now)).toBe(true);expect(p.allows({...identity,subject:other},now)).toBe(false);expect(p.allows({...identity,emailVerified:false},now)).toBe(false);expect(p.allows({...identity,issuer:'https://abcdefghijklmnopqrst.supabase.co/auth/v1'},now)).toBe(false)});
 it('closes before start and at expiry even for cached policy',()=>{expect(readProductionPilotPolicy(env,issuer,now-1)).toBeNull();expect(readProductionPilotPolicy(env,issuer,Date.parse(end))).toBeNull();expect(readProductionPilotPolicy(env,issuer,now)!.allows(identity,Date.parse(end))).toBe(false)});
 it('never accepts absent flags, wildcard, duplicate or more than three subjects',()=>{for(const patch of [{BITO_CONNECT_PRODUCTION_PILOT_ENABLED:'false'},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:'[]'},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:'["*"]'},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:JSON.stringify([subject,subject])},{BITO_CONNECT_PRODUCTION_PILOT_SUBJECTS:JSON.stringify([subject,other,'33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444'])},{BITO_CONNECT_PRODUCTION_PILOT_EXPIRES_AT:'2027-01-01T12:00:00.000Z'},{BITO_CONNECT_PRODUCTION_PILOT_STARTS_AT:'2026-11-31T12:00:00.000Z'}])expect(readProductionPilotPolicy({...env,...patch},issuer,now)).toBeNull()});
});

it('requires exactly one explicit publication and positive release revision',()=>{
 const p=readProductionPilotPolicy(env,issuer,now)!;
 expect(p.allowsPublicationId(other,now)).toBe(true);
 expect(p.allowsPublicationId(subject,now)).toBe(false);
 expect(p.allowsPublicationId(other,Date.parse(end))).toBe(false);
 expect(p.allowsPublication(other,2,now)).toBe(true);
 expect(p.allowsPublication(subject,2,now)).toBe(false);
 expect(p.allowsPublication(other,3,now)).toBe(false);
 expect(p.allowsPublication(other,2,Date.parse(end))).toBe(false);
 for(const patch of [{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_ID:undefined},{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_ID:'*'},{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:undefined},{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:'02'},{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:'0'},{BITO_CONNECT_PRODUCTION_PILOT_PUBLICATION_REVISION:'2147483648'}])expect(readProductionPilotPolicy({...env,...patch},issuer,now)).toBeNull();
});
