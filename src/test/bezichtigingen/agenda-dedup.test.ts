import {describe,it,expect} from 'vitest';
import {legacyCovered,type AgendaVisit} from '../../../supabase/functions/bito-ical-feed/viewing-dedup';
const p=[{id:'p',object_id:'o',relatie_id:'r'}];
const v:AgendaVisit={id:'v',object_pipeline_id:'p',gepland_op:'2026-07-04T08:30:00Z',status:'gepland'};
describe('Agenda deduplicatie',()=>{
 it('herkent dezelfde lokale afspraak inclusief zomertijd',()=>{
  expect(legacyCovered([v],p,'o','r','2026-07-04','10:30:00')).toBe(true);
  expect(legacyCovered([v],p,'o','r','2026-07-04')).toBe(true);
 });
 it('behoudt afzonderlijke afspraken van dezelfde kandidaat',()=>{
  expect(legacyCovered([v],p,'o','r','2026-07-05')).toBe(false);
  expect(legacyCovered([v],p,'o','r','2026-07-04','11:30')).toBe(false);
  expect(legacyCovered([v],p,'o','ander','2026-07-04')).toBe(false);
 });
 it('voorkomt dat een geannuleerde canonieke afspraak herleeft via exact hetzelfde legacyveld',()=>{
  expect(legacyCovered([{...v,status:'geannuleerd'}],p,'o','r','2026-07-04')).toBe(true);
  expect(legacyCovered([{...v,status:'geannuleerd'}],p,'o','r','2026-07-05')).toBe(false);
 });
});
