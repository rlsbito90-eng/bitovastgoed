import {describe,it,expect} from 'vitest';
import {verkoperConcept,internVerslag} from './verslag';
import type {Bezoek} from './planning';
describe('Bezichtigingsverslag',()=>{
 it('externe tekst vereist bewuste invoer',()=>{
  expect(verkoperConcept(' ')).toBe('');
  expect(verkoperConcept('De kandidaat onderzoekt de haalbaarheid.')).toContain('De kandidaat onderzoekt de haalbaarheid.');
 });
 it('houdt een prijsverwachting herkenbaar gescheiden van een bod',()=>{
  const v={gepland_op:'2026-12-05T09:00:00Z',status:'afgerond',vastgoedtype:'transformatie',checklist_snapshot:[],checklist_antwoorden:{},interesse:'serieus',prijsverwachting_eur:485000} as Bezoek;
  expect(internVerslag(v)).toContain('Prijsverwachting (geen bod)');
 });
});
