// src/components/forms/RelatieFormDialog.tsx
//
// Batch 11: Contact-tab is verwijderd. De inhoud is herverdeeld:
//   - Eén primaire contactpersoon-invoer komt nu in tab Algemeen, BOVEN
//     de bedrijfsgegevens. Bij opslaan wordt deze automatisch als primaire
//     contactpersoon aangemaakt in relatie_contactpersonen.
//   - Communicatievoorkeuren + NDA verhuizen naar tab Investeerder.
//   - Voor bestaande relaties met meerdere contactpersonen: gebruik de
//     detail-pagina (ContactpersonenPanel) — niet meer in deze dialog.
//   - Oude losse "Directe contactgegevens (fallback)" sectie is alleen
//     zichtbaar als er al data in zit (legacy data niet kwijtraken).
//
// Tabs:
//   1. Algemeen     — contactpersoon, bedrijfsgegevens, KVK & adres
//   2. Vastgoed     — propertytypes/subtypes/dealtypes
//   3. Investeerder — budget, kapitaal, dealstructuur + comm.voorkeur + NDA
//   4. Notities     — aankoop/verkoop, opvolging

import { useState, useEffect, useLayoutEffect, useRef, ReactNode } from 'react';
import { useDirtyGuard } from '@/hooks/useDirtyGuard';
import { useModalScrollContainment } from '@/hooks/useModalScrollContainment';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { NumberField } from '@/components/ui/number-field';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDataStore } from '@/hooks/useDataStore';
import {
  ASSET_CLASS_LABELS,
  INVESTEERDER_SUBTYPE_LABELS,
  KAPITAAL_SITUATIE_LABELS,
  COMMUNICATIE_KANAAL_LABELS,
  REGIO_OPTIES,
} from '@/data/mock-data';
import type {
  Relatie, LeadStatus, AssetClass,
  InvesteerderSubtype, KapitaalSituatie, CommunicatieKanaal,
  Dealstructuur,
} from '@/data/mock-data';
import { toast } from 'sonner';
import {juridischeHoedanigheidLabels,type JuridischeHoedanigheid} from '@/lib/relaties/juridischeHoedanigheid';
import MultiSelectChips from '@/components/object/MultiSelectChips';
import TaxonomieKeuzelijst from '@/components/taxonomie/TaxonomieKeuzelijst';
import { Building2, UserCircle2, Info } from 'lucide-react';
import { usePropertyTaxonomie } from '@/hooks/usePropertyTaxonomie';
import { GEWENSTE_SITUATIES } from '@/lib/relaties/investeringsprofielOpties';
import GemeentePicker from '@/components/forms/GemeentePicker';
import { parseerSteden } from '@/lib/matching/zoekprofielCriteria';
import { labelCommercieleRol } from '@/lib/relaties/commercieleRollen';
import PartijprofielVelden from '@/components/forms/PartijprofielVelden';
import {
  STANDAARD_NIEUWE_RELATIE,
  legacyTypeVoorNieuweRelatie,
  partijprofielVanExplicietLegacyType,
} from '@/lib/relaties/partijprofiel';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  relatie?: Relatie | null;
  /** Wordt aangeroepen direct na het aanmaken van een nieuwe relatie (niet bij edit). */
  onCreated?: (relatieId: string) => void;
  /** Optionele prefill voor een nieuwe relatie (genegeerd bij edit). */
  initialValues?: Partial<FormState>;
  /** Optionele prefill voor de primaire contactpersoon-input (genegeerd bij edit). */
  initialPrimaireContactpersoon?: Partial<PrimaireContactpersoonInput>;
  /** Begin direct op tab Investeerder bij beoordeling websiteformulier. */
  initialTab?: 'algemeen' | 'vastgoed' | 'investeerder' | 'notities';
}

type FormState = Omit<Relatie, 'id' | 'laatsteContact' | 'softDeletedAt' | 'contactpersoon'>;

// Velden voor de primaire contactpersoon-input (NIEUW in batch 11)
interface PrimaireContactpersoonInput {
  naam: string;
  functie: string;
  email: string;
  telefoon: string;
  telefoonMobiel: string;
}

const leegPrimaireContactpersoon: PrimaireContactpersoonInput = {
  naam: '',
  functie: '',
  email: '',
  telefoon: '',
  telefoonMobiel: '',
};

const DEALSTRUCTUUR_LABELS: Record<Dealstructuur, string> = {
  direct: 'Direct eigendom',
  jv: 'Joint venture',
  fonds: 'Fonds',
  asset_deal: 'Asset deal',
  share_deal: 'Share deal',
};

const leegForm: FormState = {
  bedrijfsnaam: '',
  type: 'belegger',
  commercialRoles: null,
  partijprofiel: STANDAARD_NIEUWE_RELATIE.partijprofiel,
  vastgoedStrategieen: null,
  investeerderSubtype: STANDAARD_NIEUWE_RELATIE.rechtsvorm,
  telefoon: '',
  email: '',
  website: undefined,
  linkedinUrl: undefined,
  kvkNummer: undefined,
  vestigingsadres: undefined,
  vestigingspostcode: undefined,
  vestigingsplaats: undefined,
  vestigingsland: 'NL',
  regio: [],
  assetClasses: [],
  propertyTypeIds: [],
  propertySubtypeIds: [],
  dealTypeIds: [],
  budgetMin: undefined,
  budgetMax: undefined,
  budgetVoorkeurToelichting: undefined,
  rendementseis: undefined,
  rendementsdoelToelichting: undefined,
  hardeAankoopvoorwaarden: undefined,
  aankoopvoorkeuren: undefined,
  zoekRadiusCentrum: undefined,
  zoekRadiusWaarde: undefined,
  zoekRadiusEenheid: undefined,
  kapitaalsituatie: 'onbekend',
  eigenVermogenPct: undefined,
  voorkeurDealstructuur: [],
  voorkeurKanaal: undefined,
  voorkeurTaal: 'nl',
  aankoopcriteria: undefined,
  verkoopintentie: undefined,
  ndaGetekend: false,
  ndaDatum: undefined,
  bronRelatie: undefined,
  leadStatus: 'actief',
  volgendeActie: undefined,
  notities: undefined,
};


export default function RelatieFormDialog({ open, onOpenChange, relatie, onCreated, initialValues, initialPrimaireContactpersoon, initialTab='algemeen' }: Props) {
  const store = useDataStore();
  const { addRelatie, updateRelatie } = store;
  const { propertyTypes, dealTypes, subtypesForTypes } = usePropertyTaxonomie();
  const isEdit = !!relatie;
  const [gemaaktId, setGemaaktId] = useState<string | undefined>(relatie?.id);
  const relatieId = relatie?.id ?? gemaaktId;

  const [form, setForm] = useState<FormState>(leegForm);
  const [plaatsenInvoer,setPlaatsenInvoer]=useState('');
  const [contactpersoonInput, setContactpersoonInput] =
    useState<PrimaireContactpersoonInput>(leegPrimaireContactpersoon);
  const [primaireContactpersoonId, setPrimaireContactpersoonId] = useState<string | undefined>();
  const [bezig, setBezig] = useState(false);
  const [tab, setTab] = useState('algemeen');
  // Radix Tabs binnen één scrollcontainer hergebruiken anders de vorige
  // scrollpositie. Elke geopende tab begint bewust bovenaan.
  const tabScrollRef = useRef<HTMLDivElement|null>(null);
  useModalScrollContainment(tabScrollRef, open);
  const wisselTab = (next:string) => {
    setTab(next);
    if(tabScrollRef.current)tabScrollRef.current.scrollTop=0;
  };
  // Na het renderen opnieuw resetten voor browser scroll anchoring.
  useLayoutEffect(()=>{
    if(open && tabScrollRef.current)tabScrollRef.current.scrollTop=0;
  },[tab,open]);
  const [naamloosConfirmOpen, setNaamloosConfirmOpen] = useState(false);
  // Bewaak het volledige formulier, inclusief de primaire contactpersoon.
  // De basislijn wordt pas NA de hydratie vastgesteld, niet bij de lege eerste render.
  const [openerSnapshot, setOpenerSnapshot] = useState<string | null>(null);
  // Een eerdere deels geslaagde operatie blijft een openstaand hersteltaakje,
  // ook wanneer de gebruiker na de fout niets aan de velden heeft gewijzigd.
  const [gedeeltelijkOpgeslagen, setGedeeltelijkOpgeslagen] = useState(false);
  const nieuwAangemaaktIdRef = useRef<string | undefined>();
  const isDirty = open && (
    gedeeltelijkOpgeslagen || (openerSnapshot !== null &&
      JSON.stringify({ form, contactpersoonInput }) !== openerSnapshot)
  );
  const { confirmDiscard } = useDirtyGuard(isDirty);

  const guardedOnOpenChange = (next: boolean) => {
    if (next) { onOpenChange(true); return; }
    if (bezig) return;
    if (isDirty && !confirmDiscard()) return;
    onOpenChange(false);
  };

  // Hydreer form bij open. Pre-fill ook de primaire contactpersoon-input
  // vanuit relatie_contactpersonen (waar is_primair = true).
  useEffect(() => {
    let beginForm: FormState;
    let beginContactpersoon: PrimaireContactpersoonInput;
    if (relatie) {
      const { id, laatsteContact, softDeletedAt, contactpersoon, ...rest } = relatie;
      // Defaults gelden alleen voor nieuwe relaties. Een bestaande relatie
      // zonder partijprofiel of rechtsvorm blijft expliciet onbekend.
      beginForm = {
        ...leegForm,...rest,
        partijprofiel:relatie.partijprofiel??null,
        investeerderSubtype:relatie.investeerderSubtype,
      };
      setGemaaktId(relatie.id);

      // Zoek de primaire contactpersoon in de store.
      const primair = store.contactpersonen?.find(
        c => c.relatieId === relatie.id && c.isPrimair,
      );
      if (primair) {
        beginContactpersoon = {
          naam: primair.naam ?? '',
          functie: primair.functie ?? '',
          email: primair.email ?? '',
          telefoon: primair.telefoon ?? '',
          telefoonMobiel: primair.telefoonMobiel ?? '',
        };
        setPrimaireContactpersoonId(primair.id);
      } else {
        beginContactpersoon = { ...leegPrimaireContactpersoon };
        setPrimaireContactpersoonId(undefined);
      }
    } else {
      const explicietProfiel=initialValues?.partijprofiel
        ?? (initialValues?.type&&initialValues.type!=='belegger'
          ?partijprofielVanExplicietLegacyType(initialValues.type)
          :undefined);
      beginForm = {
        ...leegForm,...(initialValues ?? {}),
        partijprofiel:explicietProfiel??initialValues?.partijprofiel
          ??STANDAARD_NIEUWE_RELATIE.partijprofiel,
        investeerderSubtype:initialValues?.investeerderSubtype
          ??STANDAARD_NIEUWE_RELATIE.rechtsvorm,
      };
      beginContactpersoon = { ...leegPrimaireContactpersoon, ...(initialPrimaireContactpersoon ?? {}) };
      setPrimaireContactpersoonId(undefined);
      setGemaaktId(undefined);
    }
    setForm(beginForm);
    setPlaatsenInvoer((beginForm.zoekPlaatsen ?? []).join(', '));
    setContactpersoonInput(beginContactpersoon);
    setOpenerSnapshot(JSON.stringify({ form: beginForm, contactpersoonInput: beginContactpersoon }));
    setGedeeltelijkOpgeslagen(false);
    nieuwAangemaaktIdRef.current = undefined;
    setTab(initialTab);
    if(tabScrollRef.current)tabScrollRef.current.scrollTop=0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relatie?.id, open]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm(prev => ({ ...prev, [k]: v }));

  const setCp = <K extends keyof PrimaireContactpersoonInput>(
    k: K, v: PrimaireContactpersoonInput[K],
  ) => setContactpersoonInput(prev => ({ ...prev, [k]: v }));

  const num = (v: string) => v === '' ? undefined : Number(v);

  // Detecteer of deze relatie nog "legacy" telefoon/email-velden gebruikt
  // (oude data zonder contactpersonen-tabel). Alleen dan tonen we het oude
  // contactgegevens-blok.
  const heeftLegacyContactdata = !!(
    form.telefoon?.trim() || form.email?.trim()
  );

  const handleSave = async () => {
    if (bezig) return;

    const cpNaam = contactpersoonInput.naam?.trim();
    const heeftBedrijfsnaam = form.bedrijfsnaam?.trim();
    const heeftCpInForm = !!cpNaam;
    const heeftAndereContactpersonen = relatieId
      ? store.contactpersonen?.some(c => c.relatieId === relatieId && c.id !== primaireContactpersoonId)
      : false;

    // Waarschuwing als helemaal niets is ingevuld → open bevestig-dialog en stop.
    if (!heeftBedrijfsnaam && !heeftCpInForm && !heeftAndereContactpersonen) {
      setNaamloosConfirmOpen(true);
      return;
    }

    await performSave();
  };

  const performSave = async () => {
    if (bezig) return;
    const cpNaam = contactpersoonInput.naam?.trim();
    // Primair contact verwijderen moet bewust in het Contactpersonenpaneel gebeuren.
    // Alleen een naam leegmaken mag niet stilzwijgend een bestaande rij verwijderen.
    if (primaireContactpersoonId && !cpNaam) {
      wisselTab('algemeen');
      toast.error('Vul de naam van de primaire contactpersoon in. Verwijderen kan afzonderlijk via Contactpersonen.');
      return;
    }
    setBezig(true);
    let relatieOpgeslagen = false;

    // Nieuwe relaties krijgen een compatibel technisch hoofdtype vanuit één invoer.
    // Bestaande relaties behouden hun legacy type_partij, ook bij het wijzigen
    // van hun partijprofiel. Er vindt geen retroactieve herclassificatie plaats.
    const data = {
      ...form,
      bedrijfsnaam: form.bedrijfsnaam.trim(),
      type: !isEdit && !gemaaktId && form.partijprofiel
        ? legacyTypeVoorNieuweRelatie(form.partijprofiel)
        : form.type,
    };

    try {
      // 1. Relatie opslaan / updaten
      let werkRelatieId = relatieId;
      if (isEdit && relatie) {
        await updateRelatie(relatie.id, data);
      } else if (gemaaktId) {
        await updateRelatie(gemaaktId, data);
      } else {
        const nieuw = await addRelatie({
          ...data,
          laatsteContact: '', // niet meer automatisch vullen; tijdlijn is bron van waarheid
          contactpersoon: '', // legacy veld; nieuwe structuur via contactpersonen-tabel
        } as Omit<Relatie, 'id'>);
        if (!nieuw?.id) {
          throw new Error('De database gaf geen relatie-ID terug. Controleer of de relatie is aangemaakt voordat je opnieuw probeert.');
        }
        werkRelatieId = nieuw.id;
        setGemaaktId(nieuw.id);
        nieuwAangemaaktIdRef.current = nieuw.id;
      }
      relatieOpgeslagen = true;

      // 2. Primaire contactpersoon opslaan / updaten / verwijderen
      if (werkRelatieId) {
        // Alleen de in dit formulier bewerkbare velden wijzigen.
        // Een bestaande decisionMaker, contactnotitie of communicatievoorkeur
        // mag nooit worden overschreven door het opslaan van een partijprofiel.
        // Lege strings worden door contactpersoonToDb als expliciete NULL opgeslagen.
        const cpData = {
          naam: cpNaam,
          functie: contactpersoonInput.functie?.trim() || '',
          email: contactpersoonInput.email?.trim() || '',
          telefoon: contactpersoonInput.telefoon?.trim() || '',
          telefoonMobiel: contactpersoonInput.telefoonMobiel?.trim() || '',
          isPrimair: true,
        };

        if (cpNaam && primaireContactpersoonId) {
          const bestaand = store.contactpersonen?.find(c => c.id === primaireContactpersoonId);
          const teBewerkenVelden = ['naam', 'functie', 'email', 'telefoon', 'telefoonMobiel', 'isPrimair'] as const;
          const gewijzigd = !bestaand || teBewerkenVelden.some(veld =>
            (bestaand[veld] ?? '') !== (cpData[veld] ?? '')
          );
          // Een ongewijzigde contactpersoon niet opnieuw opslaan.
          if (gewijzigd) await store.updateContactpersoon?.(primaireContactpersoonId, cpData);
        } else if (cpNaam && !primaireContactpersoonId) {
          // Alleen bij een nieuw contact leggen we een initiële beslisserstatus vast.
          const nieuweCp = await store.addContactpersoon?.({
            relatieId: werkRelatieId,
            ...cpData,
            decisionMaker: false,
          });
          if (nieuweCp?.id) setPrimaireContactpersoonId(nieuweCp.id);
        }
      }

      // Pas na het voltooien van beide opslagstappen de nieuwe relatie koppelen.
      // Een mislukte contactpersoon-update blijft daardoor herstelbaar in dit formulier.
      const nieuwAangemaaktId = nieuwAangemaaktIdRef.current;
      nieuwAangemaaktIdRef.current = undefined;
      setGedeeltelijkOpgeslagen(false);
      toast.success(isEdit || gemaaktId ? 'Relatie bijgewerkt' : 'Relatie aangemaakt');
      onOpenChange(false);
      if (nieuwAangemaaktId) {
        try { onCreated?.(nieuwAangemaaktId); } catch { /* callback mag opslag niet ongedaan maken */ }
      }
    } catch (err: any) {
      if (relatieOpgeslagen) setGedeeltelijkOpgeslagen(true);
      const oorzaak = err instanceof Error ? err.message : 'Onbekende opslagfout';
      toast.error(relatieOpgeslagen
        ? `Relatiegegevens zijn opgeslagen, maar de contactpersoon niet (${oorzaak}). Controleer de contactgegevens en probeer opnieuw; er kunnen al wijzigingen zijn doorgevoerd.`
        : oorzaak);
    } finally {
      setBezig(false);
    }
  };

  const assetOptions = Object.entries(ASSET_CLASS_LABELS).map(([value, label]) => ({ value, label }));
  const regioOptions = REGIO_OPTIES.map(r => ({ value: r, label: r }));
  const dealstructuurOptions = Object.entries(DEALSTRUCTUUR_LABELS).map(([value, label]) => ({ value, label }));

  return (
    <Dialog open={open} onOpenChange={guardedOnOpenChange}>
      <DialogContent className="flex h-[min(88svh,800px)] max-h-[88dvh] w-[calc(100vw-1rem)] min-w-0 max-w-4xl flex-col gap-0 overflow-hidden overscroll-none p-0 sm:w-[95vw]" style={{ paddingBottom: 0 }}>
        <DialogHeader className="shrink-0 touch-none border-b border-border px-4 pb-3 pt-5 sm:px-6 sm:pt-6">
          <DialogTitle>
            {isEdit ? 'Relatie bewerken' : (gemaaktId ? 'Relatie bewerken' : 'Nieuwe relatie')}
          </DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={wisselTab} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-w-0 shrink-0 overflow-x-auto overscroll-x-contain border-b border-border bg-background px-4 pt-3 sm:px-6">
            <TabsList className="inline-flex">
              <TabsTrigger value="algemeen">Algemeen</TabsTrigger>
              <TabsTrigger value="vastgoed">
                <span className="hidden sm:inline">Vastgoed</span>
                <Building2 className="h-4 w-4 sm:hidden" />
              </TabsTrigger>
              <TabsTrigger value="investeerder">Investeerder</TabsTrigger>
              <TabsTrigger value="notities">Notities</TabsTrigger>
            </TabsList>
          </div>

          <div ref={tabScrollRef} data-testid="relatie-form-scroll"
            className="min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-none touch-pan-y px-4 py-4 sm:px-6">
            {/* ALGEMEEN — nieuwe volgorde: Contactpersoon → Bedrijf → KVK */}
            <TabsContent value="algemeen" className="space-y-5 mt-0">

              {/* === CONTACTPERSOON (PRIMAIR) === */}
              <Sectie titel="Contactpersoon" icon={UserCircle2}>
                <div className="p-3 bg-accent/5 border border-accent/20 rounded-md flex items-start gap-2 mb-3">
                  <Info className="h-4 w-4 mt-0.5 text-accent shrink-0" />
                  <p className="text-xs text-muted-foreground">
                    De primaire contactpersoon wordt bovenaan getoond in lijsten en details.
                    {relatieId && (
                      <> Extra contactpersonen voeg je toe via de detailpagina van deze relatie.</>
                    )}
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Naam" span={2}>
                    <Input
                      value={contactpersoonInput.naam}
                      onChange={e => setCp('naam', e.target.value)}
                      placeholder="Naam contactpersoon"
                    />
                  </Veld>
                  <Veld label="Functie">
                    <Input
                      value={contactpersoonInput.functie}
                      onChange={e => setCp('functie', e.target.value)}
                      placeholder="bv. Investment Manager"
                    />
                  </Veld>
                  <Veld label="E-mail">
                    <Input
                      type="email"
                      value={contactpersoonInput.email}
                      onChange={e => setCp('email', e.target.value)}
                      placeholder="naam@bedrijf.nl"
                    />
                  </Veld>
                  <Veld label="Telefoon (vast)">
                    <Input
                      value={contactpersoonInput.telefoon}
                      onChange={e => setCp('telefoon', e.target.value)}
                      placeholder="020 1234567"
                    />
                  </Veld>
                  <Veld label="Telefoon (mobiel)">
                    <Input
                      value={contactpersoonInput.telefoonMobiel}
                      onChange={e => setCp('telefoonMobiel', e.target.value)}
                      placeholder="06 12345678"
                    />
                  </Veld>
                </div>
              </Sectie>

              {/* === BEDRIJFSGEGEVENS === */}
              <Sectie titel="Bedrijfsgegevens">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Bedrijfsnaam" span={2}>
                    <Input
                      value={form.bedrijfsnaam}
                      onChange={e => set('bedrijfsnaam', e.target.value)}
                      placeholder="Bedrijfsnaam"
                    />
                  </Veld>
                  {isEdit && (
                    <details className="sm:col-span-2 rounded-md border border-border p-3 text-sm" data-testid="relatie-legacy-type">
                      <summary className="cursor-pointer text-muted-foreground">Historische hoofdindeling (alleen lezen)</summary>
                      <p className="mt-2 text-muted-foreground">
                        De bestaande hoofdindeling is <strong>{form.type}</strong>. Dit veld blijft
                        technisch beschikbaar voor oudere CRM-functionaliteit, maar hoeft niet
                        opnieuw te worden ingevuld. Een gewijzigd partijprofiel herschrijft
                        bestaande classificaties niet automatisch.
                      </p>
                    </details>
                  )}
                  {form.investeerderSubtype && !(['bv','nv','cv'] as string[]).includes(form.investeerderSubtype)
                    ? <div className="sm:col-span-2 rounded-md border border-border p-3 text-sm" data-testid="historische-investeerderscategorie">
                        <span className="text-muted-foreground">Historische investeerderscategorie:</span>{' '}
                        <strong>{INVESTEERDER_SUBTYPE_LABELS[form.investeerderSubtype]}</strong>
                        <p className="mt-1 text-muted-foreground">
                          Deze oudere categorie blijft bewaard. Classificeer de partij voortaan via Partijprofiel,
                          zodat bijvoorbeeld Fonds en Family office niet dubbel worden ingevoerd.
                        </p>
                      </div>
                    : <Veld label="Rechtsvorm (optioneel)">
                        <select
                          aria-label="Rechtsvorm"
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                          value={form.investeerderSubtype ?? ''}
                          onChange={e => set('investeerderSubtype', (e.target.value || undefined) as InvesteerderSubtype | undefined)}
                        >
                          <option value="">— Nog niet ingevuld —</option>
                          <option value="bv">BV</option>
                          <option value="nv">NV</option>
                          <option value="cv">CV</option>
                        </select>
                      </Veld>}
                  <Veld label="Leadstatus">
                    <select
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={form.leadStatus}
                      onChange={e => set('leadStatus', e.target.value as LeadStatus)}
                    >
                      <option value="koud">Koud</option>
                      <option value="lauw">Lauw</option>
                      <option value="warm">Warm</option>
                      <option value="actief">Actief</option>
                    </select>
                  </Veld>
                  <Veld label="Bron relatie">
                    <Input value={form.bronRelatie ?? ''} onChange={e => set('bronRelatie', e.target.value || undefined)}
                      placeholder="bv. event X, intro door Y" />
                  </Veld>
                </div>
              </Sectie>

              <Sectie titel="Partijprofiel">
                <PartijprofielVelden
                  partijprofiel={form.partijprofiel}
                  vastgoedStrategieen={form.vastgoedStrategieen}
                  onProfielChange={waarde=>set('partijprofiel',waarde)}
                  onStrategieenChange={waarden=>set('vastgoedStrategieen',waarden)}
                />
              </Sectie>

              {isEdit && (form.commercialRoles?.length??0)>0 && (
                <Sectie titel="Historische commerciële rolindicaties (alleen lezen)">
                  <p className="text-sm text-muted-foreground">
                    {form.commercialRoles?.map(labelCommercieleRol).join(', ')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    De aard van de partij leg je vast onder Partijprofiel. Activiteiten
                    zoals zelf kopen of bemiddelen wijzig je rechtstreeks op de relatiepagina,
                    bij Activiteiten en transactierollen. Algemene aankoopcriteria blijven onder Relaties;
                    extra zoekprofielen zijn optioneel. De uiteindelijke koper en mandaatstatus leg je bij de deal vast.
                  </p>
                </Sectie>
              )}

              {/* === KVK & VESTIGINGSADRES === */}
              <Sectie titel="Juridische partijgegevens">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Gebruikelijke juridische hoedanigheid" span={2}>
                    <select aria-label="Gebruikelijke juridische hoedanigheid" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.juridischeHoedanigheid??''} onChange={e=>set('juridischeHoedanigheid',(e.target.value||null) as JuridischeHoedanigheid|null)}>
                      <option value="">Nog niet vastgelegd</option>
                      {Object.entries(juridischeHoedanigheidLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                    </select>
                    <p className="text-xs text-muted-foreground">Wordt voorgesteld in conceptovereenkomsten. Per transactie aanpasbaar; geen bewijs van bevoegdheid.</p>
                  </Veld>
                  <Veld label="KVK-nummer">
                    <Input value={form.kvkNummer ?? ''} onChange={e => set('kvkNummer', e.target.value || undefined)} />
                  </Veld>
                  <Veld label="Website">
                    <Input value={form.website ?? ''} onChange={e => set('website', e.target.value || undefined)}
                      placeholder="https://..." />
                  </Veld>
                  <Veld label="Vestigingsadres" span={2}>
                    <Input value={form.vestigingsadres ?? ''} onChange={e => set('vestigingsadres', e.target.value || undefined)} />
                  </Veld>
                  <Veld label="Postcode">
                    <Input value={form.vestigingspostcode ?? ''} onChange={e => set('vestigingspostcode', e.target.value || undefined)} />
                  </Veld>
                  <Veld label="Plaats">
                    <Input value={form.vestigingsplaats ?? ''} onChange={e => set('vestigingsplaats', e.target.value || undefined)} />
                  </Veld>
                  <Veld label="Land">
                    <Input value={form.vestigingsland ?? 'NL'} onChange={e => set('vestigingsland', e.target.value || 'NL')} />
                  </Veld>
                  <Veld label="LinkedIn URL">
                    <Input value={form.linkedinUrl ?? ''} onChange={e => set('linkedinUrl', e.target.value || undefined)}
                      placeholder="https://linkedin.com/company/..." />
                  </Veld>
                </div>
              </Sectie>

              {/* === LEGACY CONTACTGEGEVENS === alleen tonen als al gevuld */}
              {heeftLegacyContactdata && (
                <Sectie titel="Algemene contactgegevens (legacy)">
                  <div className="p-3 bg-muted/40 rounded-md flex items-start gap-2 mb-3">
                    <Info className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                    <p className="text-xs text-muted-foreground">
                      Deze velden zijn van een eerdere versie. Voor nieuwe relaties gebruik je de
                      Contactpersoon-sectie hierboven. Maak deze velden leeg om ze te verbergen.
                    </p>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Veld label="Telefoon (algemeen)">
                      <Input value={form.telefoon} onChange={e => set('telefoon', e.target.value)} />
                    </Veld>
                    <Veld label="E-mail (algemeen)">
                      <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} />
                    </Veld>
                  </div>
                </Sectie>
              )}
            </TabsContent>

            {/* VASTGOED — dezelfde compacte taxonomiepicker als het relatiedossier. */}
            <TabsContent value="vastgoed" className="space-y-5 mt-0">
              <Sectie titel="Vastgoedtypen">
                <TaxonomieKeuzelijst
                  options={propertyTypes.map(t=>({id:t.id,label:t.name}))}
                  value={form.propertyTypeIds??[]}
                  onChange={v=>{
                    const geldigeSubs=subtypesForTypes(v).map(s=>s.id);
                    setForm(prev=>({
                      ...prev,
                      propertyTypeIds:v,
                      propertySubtypeIds:(prev.propertySubtypeIds??[]).filter(id=>geldigeSubs.includes(id)),
                    }));
                  }}
                  emptyLabel="Geen typen geconfigureerd"
                  searchPlaceholder="Zoek vastgoedtype…"
                />
              </Sectie>
              <Sectie titel="Subcategorieën">
                {(form.propertyTypeIds??[]).length===0?
                  <p className="text-xs text-muted-foreground">
                    Selecteer eerst één of meer vastgoedtypen.
                  </p>:
                  <TaxonomieKeuzelijst
                    options={subtypesForTypes(form.propertyTypeIds??[]).map(t=>({id:t.id,label:t.name}))}
                    value={form.propertySubtypeIds??[]}
                    onChange={v=>set('propertySubtypeIds',v)}
                    emptyLabel="Geen subcategorieën bij de gekozen typen"
                    searchPlaceholder="Zoek subcategorie…"
                  />}
              </Sectie>
              <Sectie titel="Dealtype / propositie">
                <TaxonomieKeuzelijst
                  options={dealTypes.map(d=>({id:d.id,label:d.name}))}
                  value={form.dealTypeIds??[]}
                  onChange={v=>set('dealTypeIds',v)}
                  searchPlaceholder="Zoek propositie…"/>
              </Sectie>
            </TabsContent>

            {/* INVESTEERDER — uitgebreid met communicatie + NDA (was Contact-tab) */}
            <TabsContent value="investeerder" className="space-y-5 mt-0">
              <Sectie titel="Asset classes van interesse (legacy)">
                <MultiSelectChips
                  options={assetOptions}
                  value={form.assetClasses}
                  onChange={v => set('assetClasses', v as AssetClass[])}
                />
              </Sectie>

              <Sectie titel="Regio's van interesse">
                <MultiSelectChips
                  options={regioOptions}
                  value={form.regio}
                  onChange={v => set('regio', v)}
                />
              </Sectie>

              <Sectie titel="Gemeenten en plaatsen van interesse">
                <GemeentePicker provincies={form.regio ?? []}
                  gekozen={form.zoekGemeenten ?? []}
                  onChange={gemeenten=>set('zoekGemeenten',gemeenten)}/>
                <Veld label="Plaatsen of steden (komma-gescheiden)">
                  <Input value={plaatsenInvoer}
                    onChange={e=>{setPlaatsenInvoer(e.target.value);set('zoekPlaatsen',parseerSteden(e.target.value));}}
                    placeholder="Bijv. Breda, Tilburg, Rotterdam"/>
                </Veld>
              </Sectie>

              <Sectie titel="Aankoopcriteria (websiteformulier)">
                <p className="text-xs text-muted-foreground">
                  Dit is het centrale investeringsprofiel van de relatie. Afzonderlijke zoekprofielen zijn optioneel.
                </p>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Zoekgebied — letterlijke toelichting" span={2}>
                    <Textarea rows={2} value={form.zoekgebiedToelichting ?? ''}
                      onChange={e => set('zoekgebiedToelichting', e.target.value || undefined)}
                      placeholder="Bijv. maximaal 35 km rond Amersfoort" />
                  </Veld>
                  <Veld label="Zoekradius vanaf plaats">
                    <Input value={form.zoekRadiusCentrum ?? ''}
                      onChange={e => set('zoekRadiusCentrum',e.target.value||undefined)} placeholder="Bijv. Amersfoort" />
                  </Veld>
                  <Veld label="Radius: afstand of reistijd">
                    <select value={form.zoekRadiusEenheid??''}
                      onChange={e => set('zoekRadiusEenheid',(e.target.value||undefined) as Relatie['zoekRadiusEenheid'])}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                      <option value="">— Niet ingesteld —</option>
                      <option value="km_hemelsbreed">Kilometers hemelsbreed</option>
                      <option value="minuten_reistijd">Minuten reistijd</option>
                    </select>
                  </Veld>
                  <Veld label="Maximale afstand (km) of reistijd (minuten)">
                    <NumberField integer min={1} value={form.zoekRadiusWaarde}
                      onChange={v => set('zoekRadiusWaarde',v)} placeholder="Bijv. 35" />
                  </Veld>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    De radius is gestructureerd opgeslagen. Automatische afstandscontrole vereist een verifieerbare objectlocatie.
                    Reistijd wordt niet geschat op basis van hemelsbrede kilometers.
                  </p>
                  <Veld label="Gewenste objectomvang">
                    <Input value={form.gewensteObjectomvang ?? ''}
                      onChange={e => set('gewensteObjectomvang', e.target.value || undefined)}
                      placeholder="Bijv. aantal units of m²" />
                  </Veld>
                  <Veld label="Aankooptermijn">
                    <Input value={form.aankooptermijn ?? ''}
                      onChange={e => set('aankooptermijn', e.target.value || undefined)}
                      placeholder="Bijv. direct, 1–3 maanden, doorlopend" />
                  </Veld>
                </div>
                <Veld label="Gewenste verhuur- en objectsituatie">
                  <div className="grid sm:grid-cols-2 gap-2">
                    {GEWENSTE_SITUATIES.map(waarde =>
                      <label key={waarde} className="inline-flex items-center gap-2 text-sm">
                        <Checkbox checked={(form.gewensteSituatie ?? []).includes(waarde)}
                          onCheckedChange={checked => set('gewensteSituatie', checked
                            ? [...new Set([...(form.gewensteSituatie ?? []),waarde])]
                            : (form.gewensteSituatie ?? []).filter(v => v !== waarde))}/>
                        {waarde}
                      </label>
                    )}
                  </div>
                </Veld>
              </Sectie>

              <Sectie titel="Budget">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Budget minimum (€)">
                    <NumberField value={form.budgetMin}
                      onChange={v => set('budgetMin', v)} />
                  </Veld>
                  <Veld label="Budget maximum (€)">
                    <NumberField value={form.budgetMax}
                      onChange={v => set('budgetMax', v)} />
                  </Veld>
                  <Veld label="Budgetkeuze(n) volgens formulier" span={2}>
                    <Textarea rows={2} value={form.budgetVoorkeurToelichting ?? ''}
                      onChange={e => set('budgetVoorkeurToelichting',e.target.value || undefined)}
                      placeholder="Bijv. €500.000 – €1.000.000; meerdere banden letterlijk overnemen" />
                  </Veld>
                </div>
              </Sectie>

              <p className="text-xs text-muted-foreground mt-2">Rendementscriteria voeg je toe en bewerk je op de relatiekaart, per investeringsstrategie. Historische rendementgegevens blijven behouden.</p>

              <Sectie titel="Kapitaalsituatie">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Situatie">
                    <select
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={form.kapitaalsituatie ?? 'onbekend'}
                      onChange={e => set('kapitaalsituatie', e.target.value as KapitaalSituatie)}
                    >
                      {Object.entries(KAPITAAL_SITUATIE_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </Veld>
                  <Veld label="Eigen vermogen (%)">
                    <NumberField integer min={0} max={100} value={form.eigenVermogenPct}
                      onChange={v => set('eigenVermogenPct', v)}
                      placeholder="bv. 30" />
                  </Veld>
                </div>
              </Sectie>

              <Sectie titel="Financieringsstructuur en besluitvorming">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Financieringsstructuur">
                    <Input value={form.financieringsstructuur ?? ''}
                      onChange={e => set('financieringsstructuur', e.target.value || undefined)}
                      placeholder="Eigen middelen + financiering" />
                  </Veld>
                  <Veld label="Status financiering">
                    <Input value={form.financieringsstatus ?? ''}
                      onChange={e => set('financieringsstatus', e.target.value || undefined)}
                      placeholder="Bijv. direct beschikbaar / reeds ingericht" />
                  </Veld>
                  <Veld label="Besluitvorming" span={2}>
                    <Input value={form.besluitvorming ?? ''}
                      onChange={e => set('besluitvorming', e.target.value || undefined)}
                      placeholder="Zelfstandig, met partners of via commissie" />
                  </Veld>
                </div>
              </Sectie>

              <Sectie titel="Voorkeur dealstructuur">
                <MultiSelectChips
                  options={dealstructuurOptions}
                  value={form.voorkeurDealstructuur ?? []}
                  onChange={v => set('voorkeurDealstructuur', v as Dealstructuur[])}
                />
              </Sectie>

              {/* NIEUW: communicatievoorkeuren (was tab Contact) */}
              <Sectie titel="Communicatievoorkeuren">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Veld label="Voorkeur kanaal">
                    <select
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={form.voorkeurKanaal ?? ''}
                      onChange={e => set('voorkeurKanaal', (e.target.value || undefined) as CommunicatieKanaal | undefined)}
                    >
                      <option value="">— Geen voorkeur —</option>
                      {Object.entries(COMMUNICATIE_KANAAL_LABELS).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </Veld>
                  <Veld label="Voorkeurstaal">
                    <select
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={form.voorkeurTaal ?? 'nl'}
                      onChange={e => set('voorkeurTaal', e.target.value || 'nl')}
                    >
                      <option value="nl">Nederlands</option>
                      <option value="en">Engels</option>
                      <option value="de">Duits</option>
                      <option value="fr">Frans</option>
                    </select>
                  </Veld>
                </div>
              </Sectie>

              {/* NIEUW: NDA-status (was tab Contact) */}
              <Sectie titel="NDA-status">
                <div className="grid sm:grid-cols-2 gap-4 items-end">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.ndaGetekend}
                      onCheckedChange={v => set('ndaGetekend', !!v)}
                    />
                    NDA is getekend
                  </label>
                  {form.ndaGetekend && (
                    <Veld label="Datum tekening">
                      <Input type="date" value={form.ndaDatum ?? ''}
                        onChange={e => set('ndaDatum', e.target.value || undefined)} />
                    </Veld>
                  )}
                </div>
              </Sectie>
            </TabsContent>

            {/* NOTITIES */}
            <TabsContent value="notities" className="space-y-5 mt-0">
              <Sectie titel="Aankoop & verkoop">
                <Veld label="Aankoopcriteria">
                  <Textarea rows={3} value={form.aankoopcriteria ?? ''}
                    onChange={e => set('aankoopcriteria', e.target.value || undefined)}
                    placeholder="Wat zoekt deze partij concreet?" />
                </Veld>
                <Veld label="Investeringsstrategie (vrije toelichting)">
                  <Textarea rows={2} value={form.strategieToelichting ?? ''}
                    onChange={e => set('strategieToelichting', e.target.value || undefined)}
                    placeholder="Bijv. portefeuille-uitbreiding of specifieke value-addstrategie" />
                </Veld>
                <Veld label="Harde aankoopvoorwaarden (moet voldoen)">
                  <Textarea rows={3} value={form.hardeAankoopvoorwaarden ?? ''}
                    onChange={e => set('hardeAankoopvoorwaarden', e.target.value || undefined)}
                    placeholder="Bijv. minimaal 70% bedrijfsruimte — alleen bevestigde harde eisen" />
                </Veld>
                <Veld label="Voorkeuren (mag afwijken)">
                  <Textarea rows={2} value={form.aankoopvoorkeuren ?? ''}
                    onChange={e => set('aankoopvoorkeuren', e.target.value || undefined)}
                    placeholder="Bijv. liefst verhuurd of in een specifieke stad" />
                </Veld>
                <Veld label="Overige expliciete uitsluitingen (historisch)">
                  <Textarea rows={2} value={form.uitsluitingen ?? ''}
                    onChange={e => set('uitsluitingen', e.target.value || undefined)} />
                </Veld>
                <Veld label="Overige toelichting">
                  <Textarea rows={2} value={form.overigeToelichting ?? ''}
                    onChange={e => set('overigeToelichting', e.target.value || undefined)} />
                </Veld>
                <Veld label="Verkoopintentie">
                  <Textarea rows={2} value={form.verkoopintentie ?? ''}
                    onChange={e => set('verkoopintentie', e.target.value || undefined)}
                    placeholder="Wil deze partij (mogelijk) iets verkopen?" />
                </Veld>
              </Sectie>

              <Sectie titel="Opvolging">
                <Veld label="Volgende actie">
                  <Input value={form.volgendeActie ?? ''}
                    onChange={e => set('volgendeActie', e.target.value || undefined)}
                    placeholder="bv. Bellen over pijplijn Q2" />
                </Veld>
                <Veld label="Interne notities">
                  <Textarea rows={4} value={form.notities ?? ''}
                    onChange={e => set('notities', e.target.value || undefined)} />
                </Veld>
              </Sectie>
            </TabsContent>
          </div>

          {/* Footer */}
          <div className="z-10 flex min-w-0 shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <Button type="button" variant="outline" data-testid="relatie-form-sluiten" onClick={() => guardedOnOpenChange(false)} disabled={bezig} className="min-w-0 shrink-0">
              {(isEdit || gemaaktId) ? 'Sluiten' : 'Annuleren'}
            </Button>
            <Button type="button" onClick={handleSave} disabled={bezig} className="min-w-0 flex-1 sm:flex-none">
              {bezig ? 'Bezig…' : (isEdit || gemaaktId ? 'Opslaan' : 'Aanmaken')}
            </Button>
          </div>
        </Tabs>
      </DialogContent>

      <AlertDialog open={naamloosConfirmOpen} onOpenChange={setNaamloosConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Opslaan zonder naam?</AlertDialogTitle>
            <AlertDialogDescription>
              Deze relatie heeft geen bedrijfsnaam en geen contactpersoon ingevuld.
              Hij wordt opgeslagen als "(naamloze relatie)".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { setNaamloosConfirmOpen(false); void performSave(); }}
            >
              Opslaan zonder naam
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}


function Sectie({
  titel,
  children,
  icon: Icon,
}: {
  titel: string;
  children: ReactNode;
  icon?: typeof Info;
}) {
  return (
    <div className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 flex items-center gap-1.5">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {titel}
      </h3>
      <div className="min-w-0 space-y-3">{children}</div>
    </div>
  );
}

function Veld({ label, children, span = 1 }: { label: string; children: ReactNode; span?: 1 | 2 }) {
  return (
    <div className={`min-w-0 space-y-1.5 ${span === 2 ? 'sm:col-span-2' : ''}`}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
