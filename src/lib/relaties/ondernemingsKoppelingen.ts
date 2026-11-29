/** Company-specific CRM relation IDs remain stable. Person identity is an explicit link, never inferred from a name. */
export interface OndernemingContactKoppeling {
  persoonId: string;
  relatieId: string;
  contactpersoonId: string;
  functie?: string | null;
}
export interface OndernemingsMatch {
  relatieId: string;
  zoekprofielId?: string | null;
}
export interface PersoonMatchGroep<T> {
  sleutel: string;
  persoonId: string | null;
  matches: T[];
}
/** Group display only; no business or candidate rows are merged or discarded.
 * Only an explicitly selected contact identifies the person; companies with
 * multiple contacts cannot safely be assigned to a person automatically.
 */
export function groepeerOndernemingsMatches<T extends OndernemingsMatch>(
  matches: readonly T[],
  explicietePersoonVoorMatch: (match: T) => string | null | undefined,
): PersoonMatchGroep<T>[] {
  const groepen = new Map<string, PersoonMatchGroep<T>>();
  for (const match of matches) {
    const persoonId = explicietePersoonVoorMatch(match) || null;
    const sleutel = persoonId ? 'persoon:' + persoonId : 'relatie:' + match.relatieId;
    let groep = groepen.get(sleutel);
    if (!groep) {
      groep = { sleutel, persoonId, matches: [] };
      groepen.set(sleutel, groep);
    }
    groep.matches.push(match);
  }
  return [...groepen.values()];
}
/** Deduplicates explicit associations only; never matches by name, e-mail or phone. */
export function ondernemingenVoorPersoon<T extends OndernemingContactKoppeling>(
  persoonId: string, koppelingen: readonly T[],
): string[] {
  return [...new Set(koppelingen.filter(k => k.persoonId === persoonId).map(k => k.relatieId))];
}
