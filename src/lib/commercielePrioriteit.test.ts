import { describe, expect, it } from 'vitest';
import { effectieveCommercielePrioriteit as effectief, vergelijkCommercielePrioriteit as vergelijk } from './commercielePrioriteit';
import { groepeerOndernemingsMatches, ondernemingenVoorPersoon, maakEenduidigePersoonIndex, vindDubbelePersoonSelecties } from './relaties/ondernemingsKoppelingen';
describe('commerciële prioriteit', () => {
  it('defaults to normal and inherits object priority', () => {
    expect(effectief()).toBe('normaal');
    expect(effectief(null, 'hoog')).toBe('hoog');
    expect(effectief(null, 'laag')).toBe('laag');
  });
  it('allows explicit overrides, including normal', () => {
    expect(effectief('normaal', 'hoog')).toBe('normaal');
    expect(effectief('hoog', 'laag')).toBe('hoog');
  });
  it('sorts high first and missing as normal', () => {
    expect(vergelijk('hoog', 'normaal')).toBeLessThan(0);
    expect(vergelijk(undefined, 'laag')).toBeLessThan(0);
    expect(vergelijk(null, 'normaal')).toBe(0);
  });
});
describe('ondernemingen per contactpersoon', () => {
  it('groups explicit identity without losing profiles or company records', () => {
    const matches = [{relatieId:'a',zoekprofielId:'1'}, {relatieId:'b',zoekprofielId:'2'}, {relatieId:'c',zoekprofielId:'3'}];
    const groups = groepeerOndernemingsMatches(matches, m => m.relatieId === 'c' ? null : 'p');
    expect(groups).toEqual([
      {sleutel:'persoon:p',persoonId:'p',matches:matches.slice(0,2)},
      {sleutel:'relatie:c',persoonId:null,matches:matches.slice(2)},
    ]);
  });
  it('does not merge unlinked companies', () => {
    expect(groepeerOndernemingsMatches([{relatieId:'a'}, {relatieId:'b'}], () => null)).toHaveLength(2);
  });
  it('supports multiple people per company and companies per person', () => {
    const koppelingen = [
      {persoonId:'p',relatieId:'a',contactpersoonId:'1'},
      {persoonId:'p',relatieId:'b',contactpersoonId:'2'},
      {persoonId:'q',relatieId:'a',contactpersoonId:'3'},
    ];
    expect(ondernemingenVoorPersoon('p',koppelingen)).toEqual(['a','b']);
    expect(ondernemingenVoorPersoon('q',koppelingen)).toEqual(['a']);
  });
});

describe('eenduidige identiteit bij matching',()=>{
  const contacten=[
    {id:'c1',relatieId:'a',persoonId:'p'},
    {id:'c2',relatieId:'b',persoonId:'p'},
    {id:'c3',relatieId:'c',persoonId:'p'},
    {id:'c4',relatieId:'c',persoonId:'q'},
    {id:'c5',relatieId:'d'},
  ];
  it('never assigns a person to a company with multiple possible contacts',()=>{
    expect([...maakEenduidigePersoonIndex(contacten)]).toEqual([['a','p'],['b','p']]);
  });
  it('warns only when a selection crosses explicit company boundaries',()=>{
    const index=maakEenduidigePersoonIndex(contacten);
    expect(vindDubbelePersoonSelecties(['a'],['b'],index)).toEqual([['a','b']]);
    expect(vindDubbelePersoonSelecties(['a','b'],[],index)).toEqual([['a','b']]);
    expect(vindDubbelePersoonSelecties(['a'],['a'],index)).toEqual([]);
    expect(vindDubbelePersoonSelecties(['a'],['c','d'],index)).toEqual([]);
  });
});
