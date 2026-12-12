import type { CrmObjectInput, CrmRelatieInput } from './rolMandaatAdapter.js';

/**
 * Match uitsluitend op de rol binnen dit specifieke object, niet op het
 * generieke partijtype (een makelaar kan elders zelf belegger zijn).
 *
 * Prioriteit: gekoppelde relatie-ID, daarna exact dezelfde e-mail of
 * volledige naam uit de vrije verkoper-/objectcontactvelden. Geen fuzzy
 * naammatching: die kan onschuldige kopers uitsluiten.
 */
function normaliseerNaam(waarde?: string | null): string {
  return (waarde ?? '')
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('nl-NL')
    .replace(/\s+/g, ' ');
}

function normaliseerEmail(waarde?: string | null): string {
  return (waarde ?? '').trim().toLowerCase();
}

export function isObjectAanbiederRelatie(
  object: CrmObjectInput,
  relatie: CrmRelatieInput,
): boolean {
  if (!object?.id || !relatie?.id) return false;

  if ([object.eigenaarRelatieId, object.verkoperRelatieId, object.aanbiederRelatieId]
    .some(id => id != null && id === relatie.id)) return true;

  const objectEmails = [object.verkoperEmail, object.contactEmail]
    .map(normaliseerEmail)
    .filter(Boolean);
  const contactEmails = [relatie.email, ...(relatie.contactEmails ?? [])]
    .map(normaliseerEmail)
    .filter(Boolean);
  if (objectEmails.length && contactEmails.some(email => objectEmails.includes(email))) {
    return true;
  }

  // Alleen volledige, expliciete namen vergelijken; geen gedeeltelijke
  // matches zoals 'Jorg' versus 'Jorgen' of een naam uit interne notities.
  const objectNamen = [object.verkoperNaam, object.contactNaam]
    .map(normaliseerNaam)
    .filter(naam => naam.length >= 7);
  if (!objectNamen.length) return false;

  const relatieNamen = [
    relatie.bedrijfsnaam, relatie.contactpersoon, ...(relatie.contactpersoonNamen ?? []),
  ].map(normaliseerNaam).filter(Boolean);

  return relatieNamen.some(naam => objectNamen.includes(naam));
}


// Review: expand only through explicit, unambiguous person identities.
// A seller company with multiple contacts does not identify which person
// acts as seller; only an exact object contact email/name can establish that.
// A different company with multiple contacts is not assumed to be the seller.
export function bepaalObjectAanbiederRelaties(
 object:CrmObjectInput, relaties:readonly CrmRelatieInput[],
 contacten:readonly {relatieId:string;persoonId?:string|null;naam?:string|null;email?:string|null}[],
):ReadonlySet<string>{
 const direct=new Set(relaties.filter(r=>isObjectAanbiederRelatie(object,r)).map(r=>r.id));
 for(const id of [object.eigenaarRelatieId,object.verkoperRelatieId,object.aanbiederRelatieId])if(id)direct.add(id);
 const byRelation=new Map<string,typeof contacten[number][]>();
 for(const c of contacten){const list=byRelation.get(c.relatieId)??[];list.push(c);byRelation.set(c.relatieId,list);}
 const emails=[object.verkoperEmail,object.contactEmail].map(normaliseerEmail).filter(Boolean);
 const names=[object.verkoperNaam,object.contactNaam].map(normaliseerNaam).filter(n=>n.length>=7);
 const sellerPersons=new Set<string>();
 for(const id of direct){
  const list=byRelation.get(id)??[];
  for(const c of list){
   if(c.persoonId&&(list.length===1||emails.includes(normaliseerEmail(c.email))||names.includes(normaliseerNaam(c.naam))))sellerPersons.add(c.persoonId);
  }
 }
 for(const [id,list] of byRelation){
  if(list.length===1&&list[0].persoonId&&sellerPersons.has(list[0].persoonId))direct.add(id);
 }
 return direct;
}
