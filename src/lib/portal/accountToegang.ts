/** Contract voor de toekomstige serverlaag. Geen JWT-verificatie in de browser.
 * VerifiedPortalIdentity mag alleen door een serveradapter worden gevuld na
 * cryptografische verificatie van handtekening, issuer, audience en geldigheid.
 * De CRM-issuer is nooit een toegestane portal-issuer.
 */
export type AccountStatus = 'in_beoordeling' | 'goedgekeurd' | 'afgewezen' | 'opgeschort' | 'ingetrokken';
export interface VerifiedPortalIdentity {
  issuer: string;
  subject: string;
  emailVerified: boolean;
}
export interface PortalAccountRecord {
  issuer: string;
  subject: string;
  status: AccountStatus;
  relatieId: string | null;
  contactpersoonId: string | null;
}
export interface PortalIdentityConfig {
  portalIssuer: string;
  crmIssuer: string;
  enabled: boolean;
}
export type PortalAccessDecision =
  | { allowed: true; relatieId: string; contactpersoonId: string }
  | { allowed: false; reason: 'disabled' | 'invalid_identity' | 'unverified' | 'no_account' | 'not_approved' | 'not_linked' };

export function beslisPortalToegang(
  identity: VerifiedPortalIdentity | null,
  account: PortalAccountRecord | null,
  config: PortalIdentityConfig,
): PortalAccessDecision {
  if (!config.enabled) return { allowed: false, reason: 'disabled' };
  if (!identity || !config.portalIssuer || !config.crmIssuer ||
      config.portalIssuer === config.crmIssuer || identity.issuer !== config.portalIssuer ||
      !identity.subject) return { allowed: false, reason: 'invalid_identity' };
  if (identity.emailVerified !== true) return { allowed: false, reason: 'unverified' };
  if (!account || account.issuer !== identity.issuer || account.subject !== identity.subject)
    return { allowed: false, reason: 'no_account' };
  if (account.status !== 'goedgekeurd') return { allowed: false, reason: 'not_approved' };
  if (!account.relatieId || !account.contactpersoonId) return { allowed: false, reason: 'not_linked' };
  return { allowed: true, relatieId: account.relatieId, contactpersoonId: account.contactpersoonId };
}
