/** Internal viewing workflow. Pipeline remains the commercial source of truth. */
export const STATUSES = ['gepland','in_uitvoering','afgerond','geannuleerd','niet_verschenen'] as const;
export type Status = typeof STATUSES[number];
export const TYPES = ['residentieel','commercieel','transformatie','ontwikkeling','bedrijfspand','zorg','kamerverhuur','portefeuille'] as const;
export type VastgoedType = typeof TYPES[number];
export type ChecklistItem = { key: string; label: string };
export const INTERESSE = ['onbekend','geen','twijfel','serieus','koopvoorstel'] as const;
export type Interesse = typeof INTERESSE[number];
export type ChecklistAntwoord = 'besproken'|'open'|'niet_van_toepassing';
const basis: ChecklistItem[] = [
  {key:'doel',label:'Aankoopdoel en beoogd gebruik bespreken'},
  {key:'documenten',label:'Ontbrekende documentatie inventariseren'},
  {key:'prijs',label:'Prijsverwachting en financiële haalbaarheid bespreken'},
  {key:'voorwaarden',label:'Aankoopvoorwaarden en leveringsconstructie bespreken'},
  {key:'fee',label:'Status bemiddelingsvergoeding controleren'},
  {key:'vervolg',label:'Concrete vervolgstap afspreken'},
];
const specifiek: Record<VastgoedType,ChecklistItem[]> = {
  residentieel:[{key:'huur',label:'Huurcontracten, WWS en huurinkomsten'},{key:'onderhoud',label:'Onderhoud en uitpondmogelijkheden'}],
  commercieel:[{key:'huur',label:'Huurders, looptijden en huurzekerheid'},{key:'rendement',label:'Exploitatiekosten, rendement en alternatieve aanwendbaarheid'}],
  transformatie:[{key:'vergunning',label:'Woningvorming, vergunningen en gemeentelijke afstemming'},{key:'techniek',label:'Daglicht, ontsluiting, installaties en bouwkundige staat'},{key:'gdv',label:'Bouwkosten, verkoopwaarde en scenario’s'}],
  ontwikkeling:[{key:'programma',label:'Bouwprogramma, omgevingsplan en parkeren'},{key:'grond',label:'Grondwaarde, sanering en bouwrijp maken'}],
  bedrijfspand:[{key:'techniek',label:'Vloerbelasting, installaties en technische staat'},{key:'gebruik',label:'Bereikbaarheid en toegelaten gebruik'}],
  zorg:[{key:'exploitant',label:'Exploitant, zorgconcept en huurzekerheid'},{key:'bestemming',label:'Bestemming en geschiktheid voor zorggebruik'}],
  kamerverhuur:[{key:'vergunning',label:'Vergunningen en brandveiligheid'},{key:'huur',label:'Huurcontracten, huurinkomsten en regelgeving'}],
  portefeuille:[{key:'mix',label:'Samenstelling, leegstand en risicospreiding'},{key:'cashflow',label:'Cashflow en verkoopstrategie'}],
};
export function checklistVoor(type: VastgoedType): ChecklistItem[] {
  return [basis[0],...specifiek[type],...basis.slice(1)].map(item=>({...item}));
}
const overgangen: Record<Status,readonly Status[]> = {
  gepland:['in_uitvoering','afgerond','geannuleerd','niet_verschenen'],
  in_uitvoering:['afgerond','geannuleerd'],
  afgerond:[], geannuleerd:[], niet_verschenen:[],
};
export function magOvergaan(van: Status, naar: Status): boolean {
  return overgangen[van].includes(naar);
}
export function voorbereidingVoortgang(items: readonly ChecklistItem[], antwoorden: Readonly<Record<string,ChecklistAntwoord>>) {
  const verwerkt = items.filter(item=>antwoorden[item.key]==='besproken'||antwoorden[item.key]==='niet_van_toepassing').length;
  return { verwerkt, totaal:items.length };
}
/** A follow-up is optional; when chosen, both a real date and action are needed. */
export function valideerVervolg(actie?: string|null, datum?: string|null): string|null {
  if (!actie?.trim() && !datum) return null;
  if (!actie?.trim() || !datum || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return 'Vul de vervolgactie en datum in.';
  const parsed = new Date(datum+'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10)!==datum) return 'Kies een geldige datum.';
  return null;
}
