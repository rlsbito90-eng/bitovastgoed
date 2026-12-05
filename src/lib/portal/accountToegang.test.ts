import { describe, expect, it } from 'vitest';
import { beslisPortalToegang, type PortalAccountRecord, type VerifiedPortalIdentity, type PortalIdentityConfig } from './accountToegang';
const config: PortalIdentityConfig = { portalIssuer: 'https://portal.example.invalid/auth/v1', crmIssuer: 'https://crm.example.invalid/auth/v1', enabled: true };
const identity: VerifiedPortalIdentity = { issuer: config.portalIssuer, subject: 'external-a', emailVerified: true };
const account: PortalAccountRecord = { issuer: identity.issuer, subject: identity.subject, status: 'goedgekeurd', relatieId: 'relatie-a', contactpersoonId: 'contact-a' };

describe('externe identiteit en actuele accountstatus', () => {
  it('staat alleen geverifieerde, gekoppelde en goedgekeurde identiteit toe', () => {
    expect(beslisPortalToegang(identity, account, config)).toEqual({ allowed: true, relatieId: 'relatie-a', contactpersoonId: 'contact-a' });
  });
  it('weigert iedere login wanneer de portal uitstaat', () => {
    expect(beslisPortalToegang(identity, account, { ...config, enabled: false })).toEqual({ allowed: false, reason: 'disabled' });
  });
  it('weigert interne issuer, onbekende issuer en onveilige configuratie', () => {
    for (const issuer of [config.crmIssuer, 'https://unknown.example.invalid']) {
      expect(beslisPortalToegang({ ...identity, issuer }, account, config).allowed).toBe(false);
    }
    expect(beslisPortalToegang(identity, account, { ...config, crmIssuer: config.portalIssuer }).allowed).toBe(false);
    expect(beslisPortalToegang(identity, account, { ...config, crmIssuer: '' }).allowed).toBe(false);
    expect(beslisPortalToegang(null, account, config).allowed).toBe(false);
  });
  it('weigert andere subject of issuer, en ontbrekende verificatie', () => {
    expect(beslisPortalToegang({ ...identity, subject: 'external-b' }, account, config).allowed).toBe(false);
    expect(beslisPortalToegang(identity, { ...account, issuer: config.crmIssuer }, config).allowed).toBe(false);
    expect(beslisPortalToegang({ ...identity, emailVerified: false }, account, config).allowed).toBe(false);
    expect(beslisPortalToegang(identity, null, config).allowed).toBe(false);
  });
  it('weigert alle niet-actieve statussen en onvolledige koppelingen', () => {
    for (const status of ['in_beoordeling', 'afgewezen', 'opgeschort', 'ingetrokken'] as const) {
      expect(beslisPortalToegang(identity, { ...account, status }, config).allowed).toBe(false);
    }
    expect(beslisPortalToegang(identity, { ...account, relatieId: null }, config).allowed).toBe(false);
    expect(beslisPortalToegang(identity, { ...account, contactpersoonId: null }, config).allowed).toBe(false);
  });
});
