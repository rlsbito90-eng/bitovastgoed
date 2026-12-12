// V85.1 candidate: semantic criterion IDs, NOT database column names.
// No default production weights and no changes to R2.
export const families=['vastgoed','locatie','objectkenmerken','eigendom','planologie','strategie','budget','rendement','verhuur','financiering','transactiesnelheid','transactievorm','risico'] as const;
export type Family=typeof families[number];
type Definition={family:Family;kind:'choice'|'number';unit?:string;label:string};
export const criteria={
 vastgoedtype:{family:'vastgoed',kind:'choice',label:'Vastgoedtype'},
 woningtype:{family:'vastgoed',kind:'choice',label:'Woningtype'},
 gebruiksfunctie:{family:'vastgoed',kind:'choice',label:'Gebruiksfunctie'},
 provincie:{family:'locatie',kind:'choice',label:'Provincie'},
 gemeente:{family:'locatie',kind:'choice',label:'Gemeente'},
 plaats:{family:'locatie',kind:'choice',label:'Plaats'},
 stadsdeel:{family:'locatie',kind:'choice',label:'Stadsdeel'},
 wijk:{family:'locatie',kind:'choice',label:'Wijk'},
 buurt:{family:'locatie',kind:'choice',label:'Buurt'},
 zoekgebied:{family:'locatie',kind:'choice',label:'Gecombineerd zoekgebied'},
 afstand_km:{family:'locatie',kind:'number',unit:'km',label:'Geverifieerde afstand'},
 reistijd_min:{family:'locatie',kind:'number',unit:'min',label:'Geverifieerde reistijd'},
 bouwjaar:{family:'objectkenmerken',kind:'number',unit:'jaar',label:'Bouwjaar'},
 oppervlakte:{family:'objectkenmerken',kind:'number',unit:'m²',label:'Oppervlakte'},
 energielabel:{family:'objectkenmerken',kind:'choice',label:'Energielabel'},
 onderhoud:{family:'objectkenmerken',kind:'choice',label:'Onderhoudsstaat'},
 monument:{family:'objectkenmerken',kind:'choice',label:'Monumentale status'},
 eigendom:{family:'eigendom',kind:'choice',label:'Eigendomssituatie'},
 erfpacht_afkoop:{family:'eigendom',kind:'choice',label:'Erfpacht afgekocht'},
 erfpacht_canon:{family:'eigendom',kind:'number',unit:'EUR/jaar',label:'Jaarlijkse canon'},
 erfpacht_resterend:{family:'eigendom',kind:'number',unit:'jaar',label:'Resterende looptijd erfpacht'},
 planfunctie:{family:'planologie',kind:'choice',label:'Toegestane functie'},
 vergunningstatus:{family:'planologie',kind:'choice',label:'Vergunningstatus'},
 ontwikkeling:{family:'strategie',kind:'choice',label:'Ontwikkelpotentie'},
 investeringsstrategie:{family:'strategie',kind:'choice',label:'Investeringsstrategie'},
 koopsom:{family:'budget',kind:'number',unit:'EUR',label:'Koopsom'},
 bar:{family:'rendement',kind:'number',unit:'%',label:'BAR'},
 nar:{family:'rendement',kind:'number',unit:'%',label:'NAR'},
 factor:{family:'rendement',kind:'number',unit:'x',label:'Factor'},
 gdv_marge:{family:'rendement',kind:'number',unit:'%',label:'GDV-marge'},
 bar_doel:{family:'rendement',kind:'number',unit:'%',label:'Streef-BAR'},
 nar_doel:{family:'rendement',kind:'number',unit:'%',label:'Streef-NAR'},
 factor_doel:{family:'rendement',kind:'number',unit:'x',label:'Streeffactor'},
 gdv_marge_doel:{family:'rendement',kind:'number',unit:'%',label:'Streef-GDV-marge'},
 verhuurstatus:{family:'verhuur',kind:'choice',label:'Verhuursituatie'},
 walt:{family:'verhuur',kind:'number',unit:'jaar',label:'WALT'},
 leegstand:{family:'verhuur',kind:'number',unit:'%',label:'Leegstand'},
 huurregime:{family:'verhuur',kind:'choice',label:'Huurregime'},
 financieringswijze:{family:'financiering',kind:'choice',label:'Financieringswijze'},
 financieringsvoorbehoud:{family:'financiering',kind:'choice',label:'Financieringsvoorbehoud'},
 besluit_dagen:{family:'transactiesnelheid',kind:'number',unit:'dagen',label:'Besluitvorming'},
 dd_dagen:{family:'transactiesnelheid',kind:'number',unit:'dagen',label:'Due diligence'},
 levering_dagen:{family:'transactiesnelheid',kind:'number',unit:'dagen',label:'Levering'},
 transactievorm:{family:'transactievorm',kind:'choice',label:'Asset/share deal'},
 portefeuille:{family:'transactievorm',kind:'choice',label:'Portefeuille of individueel'},
 sanering:{family:'risico',kind:'choice',label:'Saneringsrisico'},
 juridisch_risico:{family:'risico',kind:'choice',label:'Juridische onzekerheid'},
 bouwkundig_risico:{family:'risico',kind:'choice',label:'Bouwkundig risico'},
} as const satisfies Record<string,Definition>;
export type Criterion=keyof typeof criteria;
export const criterionIds=Object.keys(criteria) as Criterion[];
// Explicit informational fields never become score factors.
export const informational=['kooprol','contactnotitie','persoonlijke_relatie','vrije_tekst','eerdere_transacties','historisch_rendement','gemiddeld_rendement'] as const;
export function isCriterion(value:unknown):value is Criterion {
 return typeof value==='string'&&Object.prototype.hasOwnProperty.call(criteria,value);
}
