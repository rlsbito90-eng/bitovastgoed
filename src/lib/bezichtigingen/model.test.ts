import { describe, expect, it } from 'vitest';
import { checklistVoor, magOvergaan, voorbereidingVoortgang, valideerVervolg, TYPES } from './model';
describe('Bezichtigingsbegeleiding V1',()=>{
  it('heeft unieke checklist-sleutels en commerciële basisvragen per type',()=>{
    for(const type of TYPES){
      const items=checklistVoor(type);
      expect(new Set(items.map(x=>x.key)).size).toBe(items.length);
      expect(items.map(x=>x.key)).toEqual(expect.arrayContaining(['prijs','fee','vervolg']));
    }
  });
  it('past de voorbereiding aan per vastgoedtype',()=>{
    expect(checklistVoor('transformatie').map(x=>x.key)).toContain('gdv');
    expect(checklistVoor('commercieel').map(x=>x.key)).not.toContain('gdv');
  });
  it('geeft onafhankelijke checklist-instanties',()=>{
    checklistVoor('transformatie')[0].label='gewijzigd';
    expect(checklistVoor('transformatie')[0].label).not.toBe('gewijzigd');
  });
  it('maakt direct afronden mogelijk, maar opent geen historische afspraak opnieuw',()=>{
    expect(magOvergaan('gepland','afgerond')).toBe(true);
    expect(magOvergaan('afgerond','gepland')).toBe(false);
    expect(magOvergaan('geannuleerd','afgerond')).toBe(false);
  });
  it('telt alleen behandelde of niet-toepasselijke vragen',()=>{
    const items=checklistVoor('transformatie');
    expect(voorbereidingVoortgang(items,{doel:'besproken',fee:'niet_van_toepassing',prijs:'open'})).toEqual({verwerkt:2,totaal:items.length});
  });
  it('staat afronden zonder extra opvolgactie toe en weigert onvolledige of ongeldige datum',()=>{
    expect(valideerVervolg()).toBeNull();
    expect(valideerVervolg('Bellen','2026-12-07')).toBeNull();
    expect(valideerVervolg('Bellen')).not.toBeNull();
    expect(valideerVervolg('Bellen','2026-02-30')).not.toBeNull();
    expect(valideerVervolg(' ','2026-12-07')).not.toBeNull();
  });
});
