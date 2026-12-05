import { describe, expect, it } from 'vitest';
import { zoekKoppelSuggestie } from './relatieSuggestie';
const contact = { relatieId: 'r-a', contactpersoonId: 'c-a', email: 'Buyer@example.invalid', actief: true };
const relatie = { relatieId: 'r-a', email: 'buyer@example.invalid', actief: true };
const input = { email: ' Buyer@EXAMPLE.invalid ', emailGeverifieerd: true, contacten: [contact], relaties: [relatie] };
describe('portal relatiekoppeling: uitsluitend suggesties', () => {
  it('suggests one exact normalized contact even with matching organization email', () => {
    expect(zoekKoppelSuggestie(input)).toEqual({ status: 'uniek_contact', relatieId: 'r-a', contactpersoonId: 'c-a' });
  });
  it('requires verified email', () => {
    expect(zoekKoppelSuggestie({ ...input, emailGeverifieerd: false })).toEqual({ status: 'niet_geverifieerd' });
  });
  it('never matches only a domain or plus alias', () => {
    for (const email of ['other@example.invalid', 'buyer+alias@example.invalid']) {
      expect(zoekKoppelSuggestie({ ...input, email })).toEqual({ status: 'geen_match' });
    }
  });
  it('flags ambiguity across organizations or contacts', () => {
    expect(zoekKoppelSuggestie({ ...input, relaties: [relatie, { ...relatie, relatieId: 'r-b' }] })).toEqual({ status: 'meerdere_matches', relatieIds: ['r-a', 'r-b'] });
    expect(zoekKoppelSuggestie({ ...input, contacten: [contact, { ...contact, contactpersoonId: 'c-b' }] })).toEqual({ status: 'meerdere_matches', relatieIds: ['r-a'] });
  });
  it('organization-only matches require manual contact selection', () => {
    expect(zoekKoppelSuggestie({ ...input, contacten: [{ ...contact, actief: false }] })).toEqual({ status: 'alleen_relatie', relatieId: 'r-a' });
  });
  it('ignores inactive rows', () => {
    expect(zoekKoppelSuggestie({ ...input, contacten: [{ ...contact, actief: false }], relaties: [{ ...relatie, actief: false }] })).toEqual({ status: 'geen_match' });
  });
});
