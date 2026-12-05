import { describe, expect, it } from 'vitest';
import { beoordeelPortalAccount, type BeoordelingsAccount } from './accountBeoordeling';
const account: BeoordelingsAccount = { id: 'account-a', status: 'in_beoordeling', revision: 3, relatieId: null, contactpersoonId: null };
const input: Parameters<typeof beoordeelPortalAccount>[0] = {
  actor: { id: 'admin-a', rollen: ['admin'] },
  account, expectedRevision: 3,
  actie: { type: 'goedkeuren', relatieId: 'r-a', contactpersoonId: 'c-a' },
  emailGeverifieerd: true, contact: { id: 'c-a', relatieId: 'r-a', actief: true },
};
describe('portalaccount beoordelen', () => {
  it('requires an internal administrator', () => {
    for (const actor of [null, { id: 'x', rollen: ['investeerder'] }, { id: 'x', rollen: ['medewerker'] }]) {
      expect(beoordeelPortalAccount({ ...input, actor })).toEqual({ ok: false, reden: 'geen_bevoegdheid' });
    }
  });
  it('approves an explicitly selected, valid contact and emits audit intent', () => {
    const result = beoordeelPortalAccount(input);
    expect(result).toEqual({ ok: true, account: { ...account, status: 'goedgekeurd', revision: 4, relatieId: 'r-a', contactpersoonId: 'c-a' },
      audit: { accountId: 'account-a', actorId: 'admin-a', actie: 'goedkeuren', vorigeStatus: 'in_beoordeling', nieuweStatus: 'goedgekeurd', revision: 4 } });
    expect(account.status).toBe('in_beoordeling');
  });
  it('denies invalid email, mismatched contact, inactive contact, missing contact', () => {
    expect(beoordeelPortalAccount({ ...input, emailGeverifieerd: false })).toEqual({ ok: false, reden: 'email_niet_geverifieerd' });
    for (const contact of [null, { id: 'c-b', relatieId: 'r-a', actief: true }, { id: 'c-a', relatieId: 'r-b', actief: true }, { id: 'c-a', relatieId: 'r-a', actief: false }]) {
      expect(beoordeelPortalAccount({ ...input, contact })).toEqual({ ok: false, reden: 'ongeldige_koppeling' });
    }
  });
  it('rejects stale revisions and repeated approval', () => {
    expect(beoordeelPortalAccount({ ...input, expectedRevision: 2 })).toEqual({ ok: false, reden: 'versieconflict' });
    expect(beoordeelPortalAccount({ ...input, account: { ...account, status: 'goedgekeurd' } })).toEqual({ ok: false, reden: 'ongeldige_overgang' });
  });
  it('supports suspension, review and withdrawal without reopening revoked accounts', () => {
    const approved = { ...account, status: 'goedgekeurd' as const, relatieId: 'r-a', contactpersoonId: 'c-a' };
    const suspended = beoordeelPortalAccount({ ...input, account: approved, actie: { type: 'opschorten' } });
    expect(suspended.ok && suspended.account.status).toBe('opgeschort');
    const reviewing = beoordeelPortalAccount({ ...input, account: { ...approved, status: 'opgeschort' }, actie: { type: 'herbeoordelen' } });
    expect(reviewing.ok && reviewing.account.status).toBe('in_beoordeling');
    const revoked = beoordeelPortalAccount({ ...input, account: approved, actie: { type: 'intrekken' } });
    expect(revoked.ok && revoked.account.status).toBe('ingetrokken');
    for (const actie of [{ type: 'herbeoordelen' } as const, input.actie]) {
      expect(beoordeelPortalAccount({ ...input, account: { ...approved, status: 'ingetrokken' }, actie })).toEqual({ ok: false, reden: 'ongeldige_overgang' });
    }
  });
});
