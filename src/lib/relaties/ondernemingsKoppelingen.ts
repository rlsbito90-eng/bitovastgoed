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

/** Only an unambiguous, explicitly linked contact can identify a proposal.
 * Never group a company with multiple contacts by its primary contact or name.
 */
export function maakEenduidigePersoonIndex(
  contacten: readonly { id: string; relatieId: string; persoonId?: string | null }[],
): ReadonlyMap<string,string> {
  const perRelatie = new Map<string, typeof contacten[number][]>();
  for (const contact of contacten) {
    const lijst=perRelatie.get(contact.relatieId)??[];
    lijst.push(contact);
    perRelatie.set(contact.relatieId,lijst);
  }
  const index=new Map<string,string>();
  for(const [relatieId,lijst] of perRelatie) {
    const persoonId=lijst.length===1?lijst[0].persoonId:null;
    if(persoonId)index.set(relatieId,persoonId);
  }
  return index;
}
/** A warning is based only on explicitly linked identities, not names. */
export function vindDubbelePersoonSelecties(
  geselecteerd: Iterable<string>,
  reedsGekoppeld: Iterable<string>,
  persoonPerRelatie: ReadonlyMap<string,string>,
): string[][] {
  const nieuw=[...new Set(geselecteerd)];
  const groepen=new Map<string,Set<string>>();
  for(const id of [...nieuw,...reedsGekoppeld]){
    const persoon=persoonPerRelatie.get(id);
    if(!persoon)continue;
    const set=groepen.get(persoon)??new Set<string>();
    set.add(id);
    groepen.set(persoon,set);
  }
  return [...groepen.values()].filter(ids=>ids.size>1&&nieuw.some(id=>ids.has(id))).map(ids=>[...ids]);
}
