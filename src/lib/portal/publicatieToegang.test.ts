import { describe, expect, it } from 'vitest';
import { filterInterneRollen } from '../auth/interneRollen';
import { magOpenbareTeaserZien, magPropositieZien, type PortalAccount, type PublicatieToegang } from './publicatieToegang';

const account: PortalAccount = { id: 'account-a', relatieId: 'relatie-a', status: 'goedgekeurd', emailGeverifieerd: true };
const publicatie: PublicatieToegang = { status: 'gepubliceerd', niveau: 'besloten', publicatieToegestaan: true, objectBeschikbaar: true, relatieMachtigingen: [], accountMachtigingen: [] };

describe('CRM-rollen', () => {
  it('weigert externe en onbekende rollen', () => {
    expect(filterInterneRollen(['investeerder', 'verkoper', 'portal', null, 'ADMIN'])).toEqual([]);
  });
  it('behoudt alleen de bestaande interne rollen', () => {
    expect(filterInterneRollen(['medewerker', 'portal', 'admin', 'admin'])).toEqual(['medewerker', 'admin']);
  });
});
describe('portalpublicaties', () => {
  it('laat een openbaar teaser zien zonder volledige toegang', () => {
    const open = { ...publicatie, niveau: 'openbaar' as const };
    expect(magOpenbareTeaserZien(open)).toBe(true);
    expect(magPropositieZien(null, open)).toBe(false);
    expect(magOpenbareTeaserZien(publicatie)).toBe(false);
  });
  it('vereist een geverifieerd, goedgekeurd en gekoppeld account', () => {
    expect(magPropositieZien(account, publicatie)).toBe(true);
    expect(magPropositieZien({ ...account, status: 'in_beoordeling' }, publicatie)).toBe(false);
    expect(magPropositieZien({ ...account, status: 'opgeschort' }, publicatie)).toBe(false);
    expect(magPropositieZien({ ...account, status: 'ingetrokken' }, publicatie)).toBe(false);
    expect(magPropositieZien({ ...account, status: 'afgewezen' }, publicatie)).toBe(false);
    expect(magPropositieZien({ ...account, emailGeverifieerd: false }, publicatie)).toBe(false);
    expect(magPropositieZien({ ...account, relatieId: null }, publicatie)).toBe(false);
  });
  it('weigert niet-gepubliceerde of niet-toegestane objecten', () => {
    for (const status of ['concept', 'gepauzeerd', 'gearchiveerd'] as const) {
      expect(magPropositieZien(account, { ...publicatie, status })).toBe(false);
      expect(magOpenbareTeaserZien({ ...publicatie, niveau: 'openbaar', status })).toBe(false);
    }
    expect(magPropositieZien(account, { ...publicatie, publicatieToegestaan: false })).toBe(false);
    expect(magPropositieZien(account, { ...publicatie, objectBeschikbaar: false })).toBe(false);
  });
  it('scheidt relatie- en persoonlijke machtigingen', () => {
    const geselecteerd = { ...publicatie, niveau: 'geselecteerd' as const, relatieMachtigingen: ['relatie-a'] };
    expect(magPropositieZien(account, geselecteerd)).toBe(true);
    expect(magPropositieZien({ ...account, relatieId: 'relatie-b' }, geselecteerd)).toBe(false);
    const vertrouwelijk = { ...geselecteerd, niveau: 'vertrouwelijk' as const };
    expect(magPropositieZien(account, vertrouwelijk)).toBe(false);
    expect(magPropositieZien(account, { ...vertrouwelijk, accountMachtigingen: ['account-a'] })).toBe(true);
    expect(magPropositieZien({ ...account, id: 'account-b' }, { ...vertrouwelijk, accountMachtigingen: ['account-a'] })).toBe(false);
  });
});
