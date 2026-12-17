import { effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import type { Bieding, BiedingStatus } from '@/lib/biedingen/types';
import { isVerlopen, bidDeadlineInstant } from '@/lib/biedingen/format';
import { OPEN_BIEDING_STATUSSEN } from '@/lib/biedingen/status';
import { localDateKey } from '@/lib/tasks/workView';

/**
 * Aandacht nodig (dashboard D3).
 *
 * Toont per object hoogstens één regel: het belangrijkste signaal plus een concrete vervolgstap.
 * Alleen signalen die betrouwbaar uit bestaande CRM-gegevens volgen:
 *  1. open bieding (ontvangen, in behandeling, tegenvoorstel gedaan, aangepast bod gevraagd; geen concept);
 *  2. geen betekenisvolle activiteit: > 14 dagen, of > 7 dagen bij een object met een open bieding;
 *  3. geen kandidaat gekoppeld (alleen beschikbaar / onder optie).
 * Staat er al opvolging gepland (taak of volgende actie bij een kandidaat, vandaag of later) en is er
 * niets achterstallig, dan valt het object weg — behalve bij een open bieding. De vroegste stap wordt de
 * vervolgstap; een verstreken harde deadline gaat voor op een latere plandatum.
 * Objecten die on hold staan, komen in een aparte lijst.
 */

export const DREMPEL_GEEN_ACTIVITEIT_DAGEN = 14;
export const DREMPEL_GEEN_ACTIVITEIT_MET_BOD_DAGEN = 7;

export type AandachtSignaal = 'bieding_geldigheid_verstreken' | 'open_bieding' | 'opvolging_kandidaat_achterstallig' | 'geen_activiteit' | 'geen_kandidaat' | 'on_hold';

export interface AandachtObject {
  id: string;
  commercielePrioriteit?: CommercielePrioriteit;
  titel: string;
  status: string;
  datumToegevoegd?: string | null;
  isArchived?: boolean;
  softDeletedAt?: string | null;
}

export interface AandachtKandidaat {
  objectId: string;
  commercielePrioriteit?: CommercielePrioriteit | null;
  relatieId: string;
  pipelineFase: string;
  laatsteContactdatum?: string | null;
  volgendeActieOmschrijving?: string | null;
  volgendeActieDatum?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface AandachtContactMoment {
  id?: string;
  momentTime?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  objectId?: string | null;
  momentDate: string;
  isSystem: boolean;
}

export interface AandachtTaak {
  id: string;
  titel: string;
  objectId?: string | null;
  /** Nodig om een door de kandidaat gegenereerde opvolgtaak niet dubbel te tonen. */
  relatieId?: string | null;
  deadline?: string | null;
  deadlineTijd?: string | null;
  status: string;
  softDeletedAt?: string | null;
}

export interface AandachtDeal {
  objectId: string;
  fase: string;
  isArchived?: boolean;
}

export interface AandachtMatch {
  objectId: string;
  relatieId: string;
}

export interface AandachtInvoer {
  objecten: AandachtObject[];
  kandidaten: AandachtKandidaat[];
  biedingen: Pick<Bieding, 'id' | 'objectId' | 'relatieId' | 'bedrag' | 'bieddatum' | 'status' | 'richting' | 'geldigTot' | 'geldigTotTijd' | 'createdAt' | 'updatedAt'>[];
  contactMoments: AandachtContactMoment[];
  taken: AandachtTaak[];
  deals?: AandachtDeal[];
  /** Matches uit geregistreerde, actieve zoekprofielen (getAllMatchesFromData). */
  matches: AandachtMatch[];
  /** Aantal actieve geregistreerde zoekprofielen. */
  aantalZoekprofielen: number;
  /** Plandatum van een taak (Taken-module); valt anders terug op de deadline. */
  planDatumVoor?: (taak: AandachtTaak) => string | null | undefined;
  /** Opt-in: ook reeds geplande zachte signalen apart tonen. */
  toonGepland?: boolean;
  /** Naam van de partij achter een bieding; null als onbekend. */
  relatieNaam?: (relatieId: string) => string | null | undefined;
}

/** Bekende gegevens van de getoonde open bieding; ontbrekende velden blijven null. */
export interface AandachtBod {
  bedrag: number | null;
  relatieId: string | null;
  partij: string | null;
  bieddatum: string | null;
  geldigTot: string | null;
}

export interface AandachtItem {
  objectId: string;
  commercielePrioriteit?: CommercielePrioriteit;
  titel: string;
  signaal: AandachtSignaal;
  /** Korte kop, bijv. "Open bieding" of "16 dagen geen activiteit". */
  label: string;
  /** Wat er precies speelt. */
  toelichting: string;
  /** Concrete vervolgstap, zonder het voorvoegsel "Volgende actie:". */
  volgendeActie: string;
  /** Aantal overige signalen op hetzelfde object. */
  extraSignalen: number;
  /** Korte koppen van die overige signalen. */
  overigeSignalen: string[];
  /** Dagen sinds de laatste betekenisvolle activiteit (null = geen datum bekend). */
  dagenStil: number | null;
  /** Bij een bod met open status, ook wanneer de geregistreerde geldigheid verstreken is. */
  bod?: AandachtBod;
  /** Exacte onderliggende situatie voor tijdelijke beoordeling; nooit gebaseerd op titel alleen. */
  beoordeling?: { sleutel:string; blokkade:boolean; uitersteReview?:string; };
  geplandTot?: string;
}

export interface AandachtOverzicht {
  items: AandachtItem[];
  onHold: AandachtItem[];
  gepland?: AandachtItem[];
}

const ACTIEVE_OBJECTSTATUSSEN = new Set(['te_beoordelen', 'beschikbaar', 'onder_optie']);
const KANDIDAAT_ZOEKEN_STATUSSEN = new Set(['beschikbaar', 'onder_optie']);
const AFGESLOTEN_FASES = new Set(['afgerond', 'afgevallen']);
const AFGESLOTEN_TAAKSTATUSSEN = new Set(['afgerond', 'geannuleerd']);
const OPEN_STATUSSEN = new Set<BiedingStatus>(OPEN_BIEDING_STATUSSEN);

/**
 * Eerste, conservatieve fasebewuste stiltesignalering.
 * Eén actieve kandidaat is eenduidig; bij meerdere kandidaten kan een contactmoment
 * van kandidaat B het dossier van kandidaat A bijwerken. Zonder per-kandidaat
 * activiteitenlijn houden we daarom de vertrouwde objectdrempel aan.
 * Geplande acties en expliciet uitgestelde opvolging worden elders afgehandeld.
 */
const FASE_DREMPEL_DAGEN: Record<string, number> = {
  interesse_ontvangen: 7,
  bezichtiging_geweest: 7,
  indicatieve_bieding: 3,
  onderhandeling: 3,
  loi_ontvangen: 3,
  due_diligence: 7,
  koopovereenkomst_concept: 3,
};

export function bepaalDrempelGeenActiviteit(
  actieveKandidaten: Pick<AandachtKandidaat, 'pipelineFase'>[],
  heeftOpenBod: boolean,
): number {
  const basis = heeftOpenBod ? DREMPEL_GEEN_ACTIVITEIT_MET_BOD_DAGEN : DREMPEL_GEEN_ACTIVITEIT_DAGEN;
  if (actieveKandidaten.length !== 1) return basis;
  return Math.min(basis, FASE_DREMPEL_DAGEN[actieveKandidaten[0].pipelineFase] ?? basis);
}

/** Normaliseert een datum of tijdstempel naar een lokale YYYY-MM-DD, of null. */
export function dagSleutel(waarde: string | null | undefined): string | null {
  if (!waarde) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(waarde)) return waarde;
  const d = new Date(waarde);
  return Number.isNaN(d.getTime()) ? null : localDateKey(d);
}

function dagenTussen(van: string, tot: string): number {
  const [y1, m1, d1] = van.split('-').map(Number);
  const [y2, m2, d2] = tot.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

const meervoud = (n: number, enkel: string, meer: string) => `${n} ${n === 1 ? enkel : meer}`;

function korteDatum(sleutel: string): string {
  const [y, m, d] = sleutel.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
}

function bodIsVerlopen(b: AandachtInvoer['biedingen'][number], now: Date): boolean {
  return isVerlopen(b,now);
}

function biedingSignaal(b: AandachtInvoer['biedingen'][number]): { label: string; volgendeActie: string } {
  const zonderBedrag = !(typeof b.bedrag === 'number' && b.bedrag > 0);
  if (zonderBedrag) {
    return b.status === 'tegenvoorstel_gedaan'
      ? { label: 'Tegenvoorstel zonder bedrag', volgendeActie: 'bedrag van het tegenvoorstel vastleggen' }
      : { label: 'Bod zonder bedrag', volgendeActie: 'bedrag van het bod vastleggen' };
  }
  const vanVerkoper = b.richting === 'van_verkoper' || b.richting === 'namens_verkoper';
  switch (b.status) {
    case 'ontvangen':
      return vanVerkoper
        ? { label: 'Voorstel verkoper ontvangen, reactie koper nodig', volgendeActie: 'koper opvolgen' }
        : { label: 'Ontvangen bod, reactie verkoper nodig', volgendeActie: 'verkoper opvolgen' };
    case 'in_behandeling':
      return { label: 'Bod in behandeling', volgendeActie: 'besluit verkoper opvolgen' };
    case 'tegenvoorstel_gedaan':
      return { label: 'Tegenvoorstel gedaan, wacht op reactie', volgendeActie: 'reactie op tegenvoorstel opvolgen' };
    case 'aangepast_bod_gevraagd':
      return { label: 'Aangepast bod gevraagd', volgendeActie: 'aangepast bod opvolgen' };
    default:
      return { label: 'Open bieding', volgendeActie: 'bieding opvolgen' };
  }
}

interface Opvolging { titel: string; datum: string; soort: 'plan' | 'deadline' }

/**
 * Bepaalt de signalen voor Aandacht nodig. Puur en deterministisch: `now` bepaalt "vandaag".
 */
export function bepaalAandacht(invoer: AandachtInvoer, now: Date): AandachtOverzicht {
  const vandaag = localDateKey(now);
  const planDatum = invoer.planDatumVoor ?? (() => null);

  const perObject = <T extends { objectId?: string | null }>(lijst: T[]) => {
    const map = new Map<string, T[]>();
    for (const x of lijst) {
      if (!x.objectId) continue;
      map.set(x.objectId, [...(map.get(x.objectId) ?? []), x]);
    }
    return map;
  };

  const kandidatenPer = perObject(invoer.kandidaten);
  const biedingenPer = perObject(invoer.biedingen);
  const momentenPer = perObject(invoer.contactMoments.filter(m => !m.isSystem));
  const takenPer = perObject(invoer.taken.filter(t => !t.softDeletedAt && !AFGESLOTEN_TAAKSTATUSSEN.has(t.status)));
  const dealsPer = perObject((invoer.deals ?? []).filter(d => !d.isArchived && !AFGESLOTEN_FASES.has(d.fase)));
  const matchesPer = perObject(invoer.matches);

  const items: AandachtItem[] = [];
  const onHold: AandachtItem[] = [];
  const geplandItems: AandachtItem[] = [];

  for (const object of invoer.objecten) {
    if (object.isArchived || object.softDeletedAt) continue;
    const isOnHold = object.status === 'on_hold';
    if (!isOnHold && !ACTIEVE_OBJECTSTATUSSEN.has(object.status)) continue;

    const kandidaten = kandidatenPer.get(object.id) ?? [];
    const actieveKandidaten = kandidaten.filter(k => !AFGESLOTEN_FASES.has(k.pipelineFase));
    const biedingen = biedingenPer.get(object.id) ?? [];

    // Laatste betekenisvolle activiteit: handmatige contactmomenten, biedingen en kandidaatmutaties.
    // Systeemmomenten en datums in de toekomst tellen niet.
    const activiteit: string[] = [];
    for (const m of momentenPer.get(object.id) ?? []) activiteit.push(m.momentDate);
    for (const b of biedingen) activiteit.push(b.bieddatum, b.createdAt, b.updatedAt);
    for (const k of kandidaten) activiteit.push(k.laatsteContactdatum ?? '', k.createdAt ?? '', k.updatedAt ?? '');
    const laatste = activiteit
      .map(dagSleutel)
      .filter((d): d is string => !!d && d <= vandaag)
      .sort()
      .pop() ?? null;
    const sinds = laatste ?? dagSleutel(object.datumToegevoegd);
    const dagenStil = sinds ? Math.max(0, dagenTussen(sinds, vandaag)) : null;

    // Geplande opvolging: vroegste open taak of volgende actie bij een kandidaat.
    const opvolgingen: Opvolging[] = [];
    // Een verstreken harde deadline gaat voor op een latere plandatum van dezelfde taak.
    for (const t of takenPer.get(object.id) ?? []) {
      const deadline = dagSleutel(t.deadline);
      const plan = dagSleutel(planDatum(t));
      if (deadline && deadline < vandaag) opvolgingen.push({ titel: t.titel, datum: deadline, soort: 'deadline' });
      else if (plan) opvolgingen.push({ titel: t.titel, datum: plan, soort: 'plan' });
      else if (deadline) opvolgingen.push({ titel: t.titel, datum: deadline, soort: 'deadline' });
    }
    for (const k of actieveKandidaten) {
      const datum = dagSleutel(k.volgendeActieDatum);
      if (datum) opvolgingen.push({ titel: k.volgendeActieOmschrijving?.trim() || 'volgende actie bij kandidaat', datum, soort: 'plan' });
    }
    // Vroegste datum eerst; bij gelijke datum gaat een harde deadline voor.
    opvolgingen.sort((a, b) => a.datum.localeCompare(b.datum) || (a.soort === b.soort ? 0 : a.soort === 'deadline' ? -1 : 1));
    const gepland = opvolgingen.find(o => o.datum >= vandaag) ?? null;
    const achterstallig = opvolgingen.find(o => o.datum < vandaag) ?? null;
    // Een toekomstige afspraak dekt het object alleen af als er niets achterstallig is.
    const opgevolgd = !!gepland && !achterstallig;
    const eersteStap = achterstallig ?? gepland;
    const stapTekst = (o: Opvolging) => {
      if (o.datum >= vandaag) return `${o.titel} (gepland ${o.datum === vandaag ? 'vandaag' : korteDatum(o.datum)})`;
      return o.soort === 'deadline'
        ? `${o.titel} (deadline verstreken op ${korteDatum(o.datum)})`
        : `${o.titel} (achterstallig sinds ${korteDatum(o.datum)})`;
    };

    const activiteitTekst = laatste
      ? `Laatste activiteit ${korteDatum(laatste)}`
      : 'Nog geen activiteit geregistreerd';

    if (isOnHold) {
      onHold.push({
        objectId: object.id,
        titel: object.titel,
        ...(object.commercielePrioriteit ? {commercielePrioriteit:object.commercielePrioriteit} : {}),
        signaal: 'on_hold',
        label: 'On hold',
        toelichting: activiteitTekst,
        volgendeActie: eersteStap ? stapTekst(eersteStap) : 'beoordelen of het object weer actief kan',
        extraSignalen: 0,
        overigeSignalen: [],
        dagenStil,
      });
      continue;
    }

    // 'Open' is een CRM-status; een verstreken geldig-tot-datum sluit het bod niet
    // automatisch af. Verberg zo'n bod dus niet, maar vraag om statuscontrole.
    const openBiedingen = biedingen
      .filter(b => OPEN_STATUSSEN.has(b.status))
      .sort((a, b) => Number(bodIsVerlopen(b, now)) - Number(bodIsVerlopen(a, now))
        || (dagSleutel(b.bieddatum) ?? '').localeCompare(dagSleutel(a.bieddatum) ?? '')
        || b.createdAt.localeCompare(a.createdAt));
    const verlopenBiedingen = openBiedingen.filter(b => bodIsVerlopen(b, now));
    const heeftOpenBod = openBiedingen.length > 0;

    const drempel = bepaalDrempelGeenActiviteit(actieveKandidaten, heeftOpenBod);
    const stil = dagenStil != null && dagenStil > drempel && (!opgevolgd || invoer.toonGepland);
    const geenKandidaat = KANDIDAAT_ZOEKEN_STATUSSEN.has(object.status)
      && actieveKandidaten.length === 0
      && (dealsPer.get(object.id) ?? []).length === 0
      && (!opgevolgd || invoer.toonGepland);

    // Een verlopen kandidaatopvolging mag niet onder de stilte-drempel verdwijnen.
    // Dezelfde actie staat soms al als centrale taak in 'Mijn werkzaamheden':
    // dan toont die werklijst de opvolging, niet nogmaals 'Aandacht nodig'.
    const kandidaatActiesAchterstallig = actieveKandidaten
      .map(k => ({ kandidaat: k, datum: dagSleutel(k.volgendeActieDatum) }))
      .filter((x): x is { kandidaat: AandachtKandidaat; datum: string } =>
        x.datum != null && x.datum < vandaag)
      .filter(({ kandidaat, datum }) => !(takenPer.get(object.id) ?? []).some(t =>
        t.status !== 'wacht_op_reactie' &&
        t.relatieId === kandidaat.relatieId &&
        (dagSleutel(t.deadline) === datum || dagSleutel(planDatum(t)) === datum)
      ))
      .sort((a, b) => a.datum.localeCompare(b.datum) ||
        a.kandidaat.relatieId.localeCompare(b.kandidaat.relatieId));
    const kandidaatActieAchterstallig = kandidaatActiesAchterstallig[0] ?? null;

    const signalen: AandachtItem[] = [];

    if (heeftOpenBod) {
      const bod = openBiedingen[0];
      const { label, volgendeActie } = biedingSignaal(bod);
      const extraBoden = openBiedingen.length - 1;
      const geldigheidVerstreken = bodIsVerlopen(bod, now);
      const delen = geldigheidVerstreken
        ? [`Geldigheidsdatum verstreken op ${korteDatum(dagSleutel(bod.geldigTot)!)}; bod staat nog open in CRM`]
        : [label];
      if (extraBoden > 0) delen.push(`${meervoud(extraBoden, 'andere open bieding', 'andere open biedingen')}`);
      signalen.push({
        objectId: object.id,
        titel: object.titel,
        signaal: geldigheidVerstreken ? 'bieding_geldigheid_verstreken' : 'open_bieding',
        label: geldigheidVerstreken
          ? (verlopenBiedingen.length > 1
            ? `${verlopenBiedingen.length} biedingen met verstreken geldigheid`
            : 'Geldigheid bod verstreken')
          : openBiedingen.length > 1 ? `${openBiedingen.length} open biedingen` : 'Open bieding',
        toelichting: delen.join(' · '),
        volgendeActie: geldigheidVerstreken
          ? (achterstallig ? stapTekst(achterstallig) : 'geldigheid bod en actuele status bevestigen')
          : eersteStap ? stapTekst(eersteStap) : volgendeActie,
        extraSignalen: 0,
        overigeSignalen: [],
        dagenStil,
        bod: {
          bedrag: typeof bod.bedrag === 'number' && bod.bedrag > 0 ? bod.bedrag : null,
          relatieId: bod.relatieId || null,
          partij: (bod.relatieId && invoer.relatieNaam?.(bod.relatieId)) || null,
          bieddatum: dagSleutel(bod.bieddatum),
          geldigTot: dagSleutel(bod.geldigTot),
        },
      });
    }

    if (kandidaatActieAchterstallig) {
      const { kandidaat, datum } = kandidaatActieAchterstallig;
      const partij = invoer.relatieNaam?.(kandidaat.relatieId);
      const kandidaatLabel = partij?.trim() || 'kandidaat';
      const stap = kandidaat.volgendeActieOmschrijving?.trim() || 'kandidaat opvolgen';
      signalen.push({
        objectId: object.id,
        titel: object.titel,
        signaal: 'opvolging_kandidaat_achterstallig',
        label: 'Opvolging kandidaat achterstallig',
        toelichting: `Openstaande vervolgactie voor ${kandidaatLabel} sinds ${korteDatum(datum)}` +
          (kandidaatActiesAchterstallig.length > 1
            ? ` · ${kandidaatActiesAchterstallig.length - 1} andere achterstallige kandidaatopvolging(en)`
            : ''),
        volgendeActie: stapTekst({ titel: stap, datum, soort: 'plan' }),
        extraSignalen: 0,
        overigeSignalen: [],
        dagenStil,
      });
    }

    if (stil) {
      signalen.push({
        objectId: object.id,
        titel: object.titel,
        signaal: 'geen_activiteit',
        label: laatste ? `${dagenStil} dagen geen activiteit` : `${dagenStil} dagen sinds toevoegen, geen activiteit`,
        toelichting: achterstallig
          ? `Geen betekenisvolle opvolging geregistreerd · ${activiteitTekst.toLowerCase()}`
          : `Geen betekenisvolle opvolging geregistreerd${laatste ? ` · ${activiteitTekst.toLowerCase()}` : ''}`,
        volgendeActie: achterstallig
          ? stapTekst(achterstallig)
          : actieveKandidaten.length > 0 ? 'kandidaat benaderen' : 'kandidaten zoeken',
        extraSignalen: 0,
        overigeSignalen: [],
        dagenStil,
      });
    }

    if (geenKandidaat) {
      const relatiesMetMatch = new Set((matchesPer.get(object.id) ?? []).map(m => m.relatieId));
      const n = relatiesMetMatch.size;
      const z = invoer.aantalZoekprofielen;
      let toelichting = 'Geen geïnteresseerde partij gekoppeld';
      let volgendeActie = 'kandidaten zoeken';
      if (n > 0) {
        toelichting += ` · ${meervoud(n, 'relatie past', 'relaties passen')} op een geregistreerd zoekprofiel`;
        volgendeActie = n === 1 ? 'passende relatie benaderen' : 'passende relaties benaderen';
      } else if (z > 0) {
        toelichting += ` · geen match op de ${meervoud(z, 'geregistreerd zoekprofiel', 'geregistreerde zoekprofielen')}`;
        volgendeActie = 'kandidaten zoeken buiten de geregistreerde zoekprofielen';
      } else {
        toelichting += ' · er zijn geen actieve zoekprofielen geregistreerd';
      }
      signalen.push({
        objectId: object.id,
        titel: object.titel,
        signaal: 'geen_kandidaat',
        label: 'Geen kandidaat',
        toelichting,
        volgendeActie: achterstallig ? stapTekst(achterstallig) : volgendeActie,
        extraSignalen: 0,
        overigeSignalen: [],
        dagenStil,
      });
    }

    if (signalen.length === 0) continue;
    const signaal=signalen[0];
    const bijbehorendeKandidaat=signaal.bod?.relatieId ? actieveKandidaten.find(k=>k.relatieId===signaal.bod?.relatieId) : signaal.signaal==='opvolging_kandidaat_achterstallig' ? kandidaatActieAchterstallig?.kandidaat : undefined;
    const commercielePrioriteit=effectieveCommercielePrioriteit(bijbehorendeKandidaat?.commercielePrioriteit,object.commercielePrioriteit);
    const regel: AandachtItem = { ...signaal, ...(commercielePrioriteit!=='normaal'?{commercielePrioriteit}:{}), extraSignalen: signalen.length - 1, overigeSignalen: signalen.slice(1).map(x => x.label) };
    if(invoer.toonGepland){
      const objectTaken=takenPer.get(object.id)??[];
      const hardeDatums=[...objectTaken.map(t=>t.deadline),...openBiedingen.map(b=>b.geldigTot),...actieveKandidaten.map(k=>k.volgendeActieDatum)].map(dagSleutel).filter((d):d is string=>!!d).sort();
      const ongeldigeBodTijd=openBiedingen.some(b=>!!b.geldigTot&&!!b.geldigTotTijd&&bidDeadlineInstant(b.geldigTot,b.geldigTotTijd.slice(0,8))===null);
      const blokkade=!!achterstallig||!!kandidaatActieAchterstallig||verlopenBiedingen.length>0||openBiedingen.length>1||ongeldigeBodTijd||hardeDatums.some(d=>d<=vandaag);
      // Volledige open biedingsset, kandidaatversies, bestaande planning, signalen en activiteit.
      // Geen dagelijks veranderende stilte-teller, titel, notitie of contactinhoud.
      const contactVersies=(momentenPer.get(object.id)??[])
        .filter(m=>{const day=dagSleutel(m.momentDate);return !!day&&day<=vandaag;})
        .map(m=>JSON.stringify([m.id??null,m.momentDate,m.momentTime??null,m.createdAt??null,m.updatedAt??null])).sort();
      const sleutel=JSON.stringify(['review-v2',object.status,laatste??object.datumToegevoegd??null,
        contactVersies,
        signalen.map(x=>x.signaal),
        openBiedingen.map(b=>JSON.stringify([b.id,b.status,b.richting,b.geldigTot,b.geldigTotTijd??null,b.bedrag,b.updatedAt])).sort(),
        actieveKandidaten.map(k=>JSON.stringify([k.relatieId,k.pipelineFase,k.volgendeActieDatum,k.updatedAt])).sort(),
        objectTaken.map(t=>JSON.stringify([t.id,t.status,t.deadline,t.deadlineTijd??null,planDatum(t)])).sort()]);
      regel.beoordeling={sleutel,blokkade,...(hardeDatums[0]?{uitersteReview:hardeDatums[0]}:{})};
      // An explicitly linked, future follow-up for the one open bid can cover that
      // bid, not an unrelated task or the action of another bidder. Other unresolved
      // signals and any deadline on/before that plan stay visible.
      const bodRelatie=openBiedingen.length===1?openBiedingen[0].relatieId:null;
      const bodPlanning=bodRelatie?[
        ...objectTaken.filter(t=>t.relatieId===bodRelatie&&t.status!=='wacht_op_reactie').map(t=>dagSleutel(planDatum(t))),
        ...actieveKandidaten.filter(k=>k.relatieId===bodRelatie).map(k=>dagSleutel(k.volgendeActieDatum))
      ].filter((d):d is string=>!!d&&d>vandaag).sort()[0]:null;
      const dekking=heeftOpenBod
        ? (signalen.length===1?bodPlanning:null)
        : gepland?.datum;
      // The relevant candidate action itself is not a contractual deadline.
      const hardeDeadline=[...objectTaken.map(t=>t.deadline),...openBiedingen.map(b=>b.geldigTot)].map(dagSleutel).filter((d):d is string=>!!d).sort()[0];
      if(opgevolgd&&!blokkade&&dekking&&dekking>vandaag&&(!hardeDeadline||dekking<hardeDeadline)){
        geplandItems.push({...regel,geplandTot:dekking});
        continue;
      }
    }
    items.push(regel);
  }

  const rang: Record<AandachtSignaal, number> = { bieding_geldigheid_verstreken: 0, open_bieding: 1, opvolging_kandidaat_achterstallig: 2, geen_activiteit: 3, geen_kandidaat: 4, on_hold: 5 };
  const opStilte = (a: AandachtItem, b: AandachtItem) => (b.dagenStil ?? -1) - (a.dagenStil ?? -1) || a.titel.localeCompare(b.titel, 'nl');
  items.sort((a, b) => rang[a.signaal] - rang[b.signaal] || (rang[a.signaal]>=3 ? vergelijkCommercielePrioriteit(a.commercielePrioriteit,b.commercielePrioriteit) : 0) || opStilte(a, b));
  onHold.sort(opStilte);
  return { items, onHold, ...(invoer.toonGepland?{gepland:geplandItems}:{}) };
}
