import type { AccountStatus } from './accountToegang';

/**
 * Pure domain policy, not an API or authorization boundary.
 * Server must authenticate the internal actor, load account/contact from the
 * database, apply optimistic revision check, and persist account + audit
 * atomically. Never accept actor role, contact relation or verified email
 * from a browser payload.
 */
export interface BeoordelingsAccount {
  id: string;
  status: AccountStatus;
  revision: number;
  relatieId: string | null;
  contactpersoonId: string | null;
}
export interface InterneActor { id: string; rollen: readonly string[] }
export interface BevestigdeContactpersoon { id: string; relatieId: string; actief: boolean }
export type BeoordelingsActie =
  | { type: 'goedkeuren'; relatieId: string; contactpersoonId: string }
  | { type: 'afwijzen' }
  | { type: 'opschorten' }
  | { type: 'intrekken' }
  | { type: 'herbeoordelen' };
export type BeoordelingsResultaat =
  | { ok: true; account: BeoordelingsAccount; audit: { accountId: string; actorId: string; actie: BeoordelingsActie['type']; vorigeStatus: AccountStatus; nieuweStatus: AccountStatus; revision: number } }
  | { ok: false; reden: 'geen_bevoegdheid' | 'versieconflict' | 'ongeldige_overgang' | 'email_niet_geverifieerd' | 'ongeldige_koppeling' };

const overgangen: Record<BeoordelingsActie['type'], readonly AccountStatus[]> = {
  goedkeuren: ['in_beoordeling'],
  afwijzen: ['in_beoordeling'],
  opschorten: ['goedgekeurd'],
  intrekken: ['in_beoordeling', 'goedgekeurd', 'opgeschort', 'afgewezen'],
  herbeoordelen: ['afgewezen', 'opgeschort'],
};
const nieuweStatus: Record<BeoordelingsActie['type'], AccountStatus> = {
  goedkeuren: 'goedgekeurd',
  afwijzen: 'afgewezen',
  opschorten: 'opgeschort',
  intrekken: 'ingetrokken',
  herbeoordelen: 'in_beoordeling',
};

export function beoordeelPortalAccount(input: {
  actor: InterneActor | null;
  account: BeoordelingsAccount;
  expectedRevision: number;
  actie: BeoordelingsActie;
  emailGeverifieerd: boolean;
  contact: BevestigdeContactpersoon | null;
}): BeoordelingsResultaat {
  const { actor, account, expectedRevision, actie, emailGeverifieerd, contact } = input;
  if (!actor?.id || !actor.rollen.includes('admin')) return { ok: false, reden: 'geen_bevoegdheid' };
  if (!Number.isSafeInteger(account.revision) || account.revision < 0 ||
      account.revision >= Number.MAX_SAFE_INTEGER || account.revision !== expectedRevision)
    return { ok: false, reden: 'versieconflict' };
  if (!overgangen[actie.type]?.includes(account.status)) return { ok: false, reden: 'ongeldige_overgang' };

  let relatieId = account.relatieId;
  let contactpersoonId = account.contactpersoonId;
  if (actie.type === 'goedkeuren') {
    if (emailGeverifieerd !== true) return { ok: false, reden: 'email_niet_geverifieerd' };
    if (!actie.relatieId || !actie.contactpersoonId || !contact || contact.actief !== true ||
        contact.id !== actie.contactpersoonId || contact.relatieId !== actie.relatieId)
      return { ok: false, reden: 'ongeldige_koppeling' };
    relatieId = actie.relatieId;
    contactpersoonId = actie.contactpersoonId;
  }
  const status = nieuweStatus[actie.type];
  const revision = account.revision + 1;
  return {
    ok: true,
    account: { ...account, status, relatieId, contactpersoonId, revision },
    audit: { accountId: account.id, actorId: actor.id, actie: actie.type, vorigeStatus: account.status, nieuweStatus: status, revision },
  };
}
