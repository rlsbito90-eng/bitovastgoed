import { beslisPortalToegang, type AccountStatus, type PortalIdentityConfig, type VerifiedPortalIdentity, type PortalAccountRecord } from '../accountToegang';
import { beoordeelPortalAccount, type BeoordelingsAccount, type BeoordelingsActie, type BeoordelingsResultaat, type InterneActor, type BevestigdeContactpersoon } from '../accountBeoordeling';

/** Server-only orchestration. Not a deployed endpoint.
 * Adapters must verify signed tokens and obtain roles from trusted CRM data.
 * No CRM credential or adapter implementation is imported in browser code.
 */
export interface OpgeslagenAccount extends BeoordelingsAccount, PortalAccountRecord {}
type AuditIntent = Extract<BeoordelingsResultaat, {ok:true}>['audit'];
export interface AccountWorkflowDeps {
  leesConfig(): Promise<PortalIdentityConfig>;
  verifieerPortalToken(token: string): Promise<VerifiedPortalIdentity | null>;
  verifieerCrmAdmin(token: string): Promise<InterneActor | null>;
  zoekAccount(issuer: string, subject: string): Promise<OpgeslagenAccount | null>;
  /** Atomic insert-if-absent, initial state in_beoordeling and audit event.
   * Existing rejected/revoked accounts MUST NOT be reset by repeated signup. */
  maakAanvraagEenmalig(identity: VerifiedPortalIdentity): Promise<OpgeslagenAccount>;
  leesAccount(id: string): Promise<OpgeslagenAccount | null>;
  /** Resolve current identity state at the external identity provider. */
  controleerEmail(issuer: string, subject: string): Promise<boolean>;
  leesContact(id: string): Promise<BevestigdeContactpersoon | null>;
  /** Single transaction: recheck internal actor, revision and current contact;
   * write account + audit together. Return false if any condition changed. */
  bewaarBeoordelingAtomair(input: { vorige: OpgeslagenAccount; volgende: BeoordelingsAccount; audit: AuditIntent }): Promise<boolean>;
}

type ExterneStatus = { ok: true; status: AccountStatus; toegang: boolean } | { ok: false; reden: 'niet_beschikbaar' | 'geen_toegang' };
type AdminResultaat = BeoordelingsResultaat | { ok:false; reden:'niet_gevonden' };

export function maakAccountWorkflow(deps: AccountWorkflowDeps) {
  return {
    async registreerOfLeesStatus(token: string): Promise<ExterneStatus> {
      const config = await deps.leesConfig();
      if (!config.enabled || !config.portalIssuer || !config.crmIssuer || config.portalIssuer === config.crmIssuer)
        return { ok: false, reden: 'niet_beschikbaar' };
      if (!token) return { ok:false, reden:'geen_toegang' };
      const identity = await deps.verifieerPortalToken(token);
      if (!identity || identity.issuer !== config.portalIssuer || !identity.subject || identity.emailVerified !== true)
        return { ok:false, reden:'geen_toegang' };
      const account = await deps.zoekAccount(identity.issuer, identity.subject) ?? await deps.maakAanvraagEenmalig(identity);
      if (account.issuer !== identity.issuer || account.subject !== identity.subject)
        return { ok:false, reden:'geen_toegang' };
      const toegang = beslisPortalToegang(identity, account, config);
      // Contact may have moved or become inactive since approval.
      if (toegang.allowed) {
        const contact = await deps.leesContact(toegang.contactpersoonId);
        if (!contact || !contact.actief || contact.id !== toegang.contactpersoonId || contact.relatieId !== toegang.relatieId)
          return { ok:true, status:account.status, toegang:false };
      }
      return { ok:true, status:account.status, toegang:toegang.allowed };
    },
    async beoordeel(token: string, request: { accountId: string; expectedRevision: number; actie: BeoordelingsActie }): Promise<AdminResultaat> {
      if (!token) return { ok:false, reden:'geen_bevoegdheid' };
      const actor = await deps.verifieerCrmAdmin(token);
      if (!actor?.id || !actor.rollen.includes('admin')) return { ok:false, reden:'geen_bevoegdheid' };
      const account = await deps.leesAccount(request.accountId);
      if (!account || account.id !== request.accountId) return { ok:false, reden:'niet_gevonden' };
      const { actie } = request;
      // Revocation remains available even if portal disabled.
      const emailGeverifieerd = actie.type === 'goedkeuren' ? await deps.controleerEmail(account.issuer, account.subject) : false;
      const contact = actie.type === 'goedkeuren' ? await deps.leesContact(actie.contactpersoonId) : null;
      const result = beoordeelPortalAccount({ actor, account, expectedRevision: request.expectedRevision, actie, emailGeverifieerd, contact });
      if (!result.ok) return result;
      if (!await deps.bewaarBeoordelingAtomair({ vorige: account, volgende: result.account, audit: result.audit }))
        return { ok:false, reden:'versieconflict' };
      // Explicit projection: do not expose issuer/subject or extra repository fields.
      const { id, status, revision, relatieId, contactpersoonId } = result.account;
      return { ok:true, account:{ id,status,revision,relatieId,contactpersoonId }, audit:result.audit };
    },
  };
}
