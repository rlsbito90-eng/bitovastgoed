/** Server-side matching suggestion only. No automatic linking or CRM writes.
 * Input must come from verified identity and server-loaded CRM contact rows.
 * Return no personal information other than internal IDs to an internal actor.
 */
export interface KoppelContact {
  relatieId: string;
  contactpersoonId: string;
  email: string | null;
  actief: boolean;
}
export interface KoppelRelatie {
  relatieId: string;
  email: string | null;
  actief: boolean;
}
export type KoppelSuggestie =
  | { status: 'geen_match' | 'niet_geverifieerd' }
  | { status: 'uniek_contact'; relatieId: string; contactpersoonId: string }
  | { status: 'alleen_relatie'; relatieId: string }
  | { status: 'meerdere_matches'; relatieIds: string[] };

const normaliseerEmail = (email: string | null) => email?.trim().toLowerCase() || '';
export function zoekKoppelSuggestie(input: {
  email: string | null;
  emailGeverifieerd: boolean;
  contacten: readonly KoppelContact[];
  relaties: readonly KoppelRelatie[];
}): KoppelSuggestie {
  const email = normaliseerEmail(input.email);
  if (!input.emailGeverifieerd || !email) return { status: 'niet_geverifieerd' };
  const matches = input.contacten.filter(c => c.actief && c.relatieId && c.contactpersoonId && normaliseerEmail(c.email) === email);
  const contacten = [...new Map(matches.map(c => [JSON.stringify([c.relatieId, c.contactpersoonId]), c])).values()];
  const relaties = input.relaties.filter(r => r.actief && r.relatieId && normaliseerEmail(r.email) === email);
  const relatieIds = [...new Set([...contacten.map(c => c.relatieId), ...relaties.map(r => r.relatieId)])].sort();
  if (relatieIds.length === 0) return { status: 'geen_match' };
  if (relatieIds.length > 1 || contacten.length > 1) return { status: 'meerdere_matches', relatieIds };
  if (contacten.length === 1) return { status: 'uniek_contact', relatieId: contacten[0].relatieId, contactpersoonId: contacten[0].contactpersoonId };
  return { status: 'alleen_relatie', relatieId: relatieIds[0] };
}
