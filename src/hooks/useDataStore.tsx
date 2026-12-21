import {normaliseerHandelsnamen} from '@/lib/relaties/handelsnamen';
import { isCommercielePrioriteit } from '@/lib/commercielePrioriteit';
// src/hooks/useDataStore.tsx
// Centrale datastore voor Bito Vastgoed CRM.
// - Laadt alle entiteiten bij login
// - Mapper's tussen Supabase snake_case en app camelCase
// - CRUD voor alle tabellen (inclusief fase-1 uitbreidingen)
// - Soft delete waar geconfigureerd

import { leesCommercieleRollen, schrijfCommercieleRollen } from '@/lib/relaties/commercieleRollen';
import { numeriekPatchVeld } from '@/lib/relaties/numeriekPatchVeld';
import {leesJuridischeHoedanigheid,schrijfJuridischeHoedanigheid} from '@/lib/relaties/juridischeHoedanigheid';
import { leesPartijprofiel, leesVastgoedStrategieen, schrijfPartijprofiel, schrijfVastgoedStrategieen } from '@/lib/relaties/partijprofiel';
import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { guardObjectPatch, type GuardedObjectPatch } from '@/lib/dataIntegrity/objectPayload';
import { toast } from 'sonner';
import type {
  Relatie,
  RelatieContactpersoon,
  ObjectVastgoed,
  ObjectHuurder,
  ObjectDocument,
  ObjectFoto,
  ObjectHuurMetrics,
  Deal,
  Taak,
  Zoekprofiel,
  DealObjectKoppeling,
  DealKandidaat,
  KandidaatStatus,
  AssetClass,
  JaarDoel,
  ReferentieObject,
  DealReferentie,
  ObjectReferentie,
  PipelineKandidaat,
  Pipeline,
  PipelineStage,
} from '@/data/mock-data';
import { deleteBestanden } from '@/lib/storage';
import {
  voerKandidaatToevoegingUit,
  bouwReactivatiePayload,
  mergeKandidaatInState,
} from '@/lib/pipeline/kandidaatToevoegen';

import {
  contactMomentFromDb,
  contactMomentToDb,
  logSystemContactMoment,
  type ContactMoment,
  type ContactMomentType,
  CONTACT_MOMENT_TYPE_LABELS,
} from '@/lib/contactMoments';


// =====================================================================
// UTIL
// =====================================================================

const cleanPayload = <T extends Record<string, any>>(obj: T): Partial<T> => {
  const out: any = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
};

const throwIfError = (error: any) => {
  if (error) {
    // Log volledige fout naar console voor debugging — UI krijgt generieke melding
    console.error('Database-bewerking mislukt:', error);
    const err = new Error(error.message || 'De bewerking kon niet worden voltooid. Probeer het opnieuw.');
    // Behoud de Supabase/Postgres-context op de Error zodat aanroepers
    // specifieke gevallen (bv. 23505 unique conflict) kunnen herkennen.
    (err as any).code = error.code;
    (err as any).details = error.details;
    (err as any).hint = error.hint;
    throw err;
  }
};



// =====================================================================
// MAPPERS — RELATIES
// =====================================================================

const relatieFromDb = (r: any): Relatie => ({
  id: r.id,
  bedrijfsnaam: r.bedrijfsnaam ?? '',
  handelsnamen: Array.isArray(r.handelsnamen) ? normaliseerHandelsnamen(r.handelsnamen,r.bedrijfsnaam) : undefined,
  contactpersoon: r.contactpersoon ?? '',
  type: r.type_partij ?? 'belegger',
  commercialRoles: leesCommercieleRollen(r.commercial_roles),
  partijprofiel: leesPartijprofiel(r.partijprofiel),
  juridischeHoedanigheid: leesJuridischeHoedanigheid(r.juridische_hoedanigheid),
  vastgoedStrategieen: leesVastgoedStrategieen(r.vastgoed_strategieen),
  investeerderSubtype: r.investeerder_subtype ?? undefined,
  telefoon: r.telefoon ?? '',
  email: r.email ?? '',
  website: r.website ?? undefined,
  linkedinUrl: r.linkedin_url ?? undefined,
  kvkNummer: r.kvk_nummer ?? undefined,
  vestigingsadres: r.vestigingsadres ?? undefined,
  vestigingspostcode: r.vestigingspostcode ?? undefined,
  vestigingsplaats: r.vestigingsplaats ?? undefined,
  vestigingsland: r.vestigingsland ?? 'NL',
  regio: r.regio ?? [],
  assetClasses: r.asset_classes ?? [],
  propertyTypeIds: r.property_type_ids ?? [],
  propertySubtypeIds: r.property_subtype_ids ?? [],
  dealTypeIds: r.deal_type_ids ?? [],
  budgetMin: r.budget_min ?? undefined,
  budgetMax: r.budget_max ?? undefined,
  budgetVoorkeurToelichting: r.budget_voorkeur_toelichting ?? undefined,
  rendementseis: r.rendementseis != null ? Number(r.rendementseis) : undefined,
  rendementsdoelToelichting: r.rendementsdoel_toelichting ?? undefined,
  zoekGemeenten: r.zoek_gemeenten ?? [],
  zoekPlaatsen: r.zoek_plaatsen ?? [],
  zoekgebiedToelichting: r.zoekgebied_toelichting ?? undefined,
  zoekRadiusCentrum: r.zoek_radius_centrum ?? undefined,
  zoekRadiusWaarde: r.zoek_radius_waarde != null ? Number(r.zoek_radius_waarde) : undefined,
  zoekRadiusEenheid: r.zoek_radius_eenheid ?? undefined,
  zoekRadiusLat: r.zoek_radius_lat != null ? Number(r.zoek_radius_lat) : undefined,
  zoekRadiusLon: r.zoek_radius_lon != null ? Number(r.zoek_radius_lon) : undefined,
  zoekRadiusBron: r.zoek_radius_bron ?? undefined,
  zoekRadiusGeverifieerdOp: r.zoek_radius_geverifieerd_op ?? undefined,
  gewensteObjectomvang: r.gewenste_objectomvang ?? undefined,
  gewensteSituatie: r.gewenste_situatie ?? [],
  aankooptermijn: r.aankooptermijn ?? undefined,
  beleggingshorizon: r.beleggingshorizon ?? undefined,
  investeringsdoel: r.investeringsdoel ?? undefined,
  financieringsstructuur: r.financieringsstructuur ?? undefined,
  financieringsstatus: r.financieringsstatus ?? undefined,
  besluitvorming: r.besluitvorming ?? undefined,
  uitsluitingen: r.uitsluitingen ?? undefined,
  hardeAankoopvoorwaarden: (r as any).harde_aankoopvoorwaarden ?? undefined,
  aankoopvoorkeuren: (r as any).aankoopvoorkeuren ?? undefined,
  overigeToelichting: r.overige_toelichting ?? undefined,
  strategieToelichting: r.strategie_toelichting ?? undefined,
  kapitaalsituatie: r.kapitaalsituatie ?? 'onbekend',
  eigenVermogenPct: r.eigen_vermogen_pct != null ? Number(r.eigen_vermogen_pct) : undefined,
  voorkeurDealstructuur: r.voorkeur_dealstructuur ?? [],
  voorkeurKanaal: r.voorkeur_kanaal ?? undefined,
  voorkeurTaal: r.voorkeur_taal ?? 'nl',
  aankoopcriteria: r.aankoopcriteria ?? undefined,
  verkoopintentie: r.verkoopintentie ?? undefined,
  ndaGetekend: !!r.nda_getekend,
  ndaDatum: r.nda_datum ?? undefined,
  bronRelatie: r.bron_relatie ?? undefined,
  leadStatus: r.lead_status ?? 'lauw',
  laatsteContact: r.laatste_contactdatum ?? '',
  volgendeActie: r.volgende_actie ?? undefined,
  notities: r.notities ?? undefined,
  softDeletedAt: r.soft_deleted_at ?? undefined,
  createdAt: r.created_at ?? undefined,
});

const relatieToDb = (r: Partial<Relatie>) => cleanPayload({
  handelsnamen: r.handelsnamen === undefined ? undefined : normaliseerHandelsnamen(r.handelsnamen,r.bedrijfsnaam),
  bedrijfsnaam: r.bedrijfsnaam !== undefined ? (r.bedrijfsnaam?.trim() || '') : undefined,
  contactpersoon: r.contactpersoon !== undefined ? (r.contactpersoon || null) : undefined,
  type_partij: r.type,
  commercial_roles: schrijfCommercieleRollen(r.commercialRoles),
  partijprofiel: schrijfPartijprofiel(r.partijprofiel),
  juridische_hoedanigheid: schrijfJuridischeHoedanigheid(r.juridischeHoedanigheid),
  vastgoed_strategieen: schrijfVastgoedStrategieen(r.vastgoedStrategieen),
  investeerder_subtype: r.investeerderSubtype !== undefined ? (r.investeerderSubtype || null) : undefined,
  telefoon: r.telefoon !== undefined ? (r.telefoon || null) : undefined,
  email: r.email !== undefined ? (r.email || null) : undefined,
  website: r.website !== undefined ? (r.website || null) : undefined,
  linkedin_url: r.linkedinUrl !== undefined ? (r.linkedinUrl || null) : undefined,
  kvk_nummer: r.kvkNummer !== undefined ? (r.kvkNummer || null) : undefined,
  vestigingsadres: r.vestigingsadres !== undefined ? (r.vestigingsadres || null) : undefined,
  vestigingspostcode: r.vestigingspostcode !== undefined ? (r.vestigingspostcode || null) : undefined,
  vestigingsplaats: r.vestigingsplaats !== undefined ? (r.vestigingsplaats || null) : undefined,
  vestigingsland: r.vestigingsland !== undefined ? (r.vestigingsland || 'NL') : undefined,
  regio: r.regio,
  asset_classes: r.assetClasses,
  property_type_ids: r.propertyTypeIds !== undefined ? (r.propertyTypeIds ?? []) : undefined,
  property_subtype_ids: r.propertySubtypeIds !== undefined ? (r.propertySubtypeIds ?? []) : undefined,
  deal_type_ids: r.dealTypeIds !== undefined ? (r.dealTypeIds ?? []) : undefined,
  budget_min: numeriekPatchVeld(r,'budgetMin'),
  budget_max: numeriekPatchVeld(r,'budgetMax'),
  budget_voorkeur_toelichting: r.budgetVoorkeurToelichting !== undefined ? (r.budgetVoorkeurToelichting || null) : undefined,
  rendementseis: numeriekPatchVeld(r,'rendementseis'),
  rendementsdoel_toelichting: r.rendementsdoelToelichting !== undefined ? (r.rendementsdoelToelichting || null) : undefined,
  zoek_gemeenten: r.zoekGemeenten !== undefined ? r.zoekGemeenten : undefined,
  zoek_plaatsen: r.zoekPlaatsen !== undefined ? r.zoekPlaatsen : undefined,
  zoekgebied_toelichting: r.zoekgebiedToelichting !== undefined ? (r.zoekgebiedToelichting || null) : undefined,
  zoek_radius_centrum: r.zoekRadiusCentrum !== undefined ? (r.zoekRadiusCentrum || null) : undefined,
  zoek_radius_waarde: numeriekPatchVeld(r,'zoekRadiusWaarde'),
  zoek_radius_eenheid: r.zoekRadiusEenheid !== undefined ? (r.zoekRadiusEenheid || null) : undefined,
  zoek_radius_lat: numeriekPatchVeld(r,'zoekRadiusLat'),
  zoek_radius_lon: numeriekPatchVeld(r,'zoekRadiusLon'),
  zoek_radius_bron: r.zoekRadiusBron !== undefined ? (r.zoekRadiusBron || null) : undefined,
  zoek_radius_geverifieerd_op: r.zoekRadiusGeverifieerdOp !== undefined ? (r.zoekRadiusGeverifieerdOp || null) : undefined,
  gewenste_objectomvang: r.gewensteObjectomvang !== undefined ? (r.gewensteObjectomvang || null) : undefined,
  gewenste_situatie: r.gewensteSituatie,
  aankooptermijn: r.aankooptermijn !== undefined ? (r.aankooptermijn || null) : undefined,
  beleggingshorizon: r.beleggingshorizon !== undefined ? (r.beleggingshorizon || null) : undefined,
  investeringsdoel: r.investeringsdoel !== undefined ? (r.investeringsdoel || null) : undefined,
  financieringsstructuur: r.financieringsstructuur !== undefined ? (r.financieringsstructuur || null) : undefined,
  financieringsstatus: r.financieringsstatus !== undefined ? (r.financieringsstatus || null) : undefined,
  besluitvorming: r.besluitvorming !== undefined ? (r.besluitvorming || null) : undefined,
  uitsluitingen: r.uitsluitingen !== undefined ? (r.uitsluitingen || null) : undefined,
  harde_aankoopvoorwaarden: r.hardeAankoopvoorwaarden !== undefined ? (r.hardeAankoopvoorwaarden || null) : undefined,
  aankoopvoorkeuren: r.aankoopvoorkeuren !== undefined ? (r.aankoopvoorkeuren || null) : undefined,
  overige_toelichting: r.overigeToelichting !== undefined ? (r.overigeToelichting || null) : undefined,
  strategie_toelichting: r.strategieToelichting !== undefined ? (r.strategieToelichting || null) : undefined,
  kapitaalsituatie: r.kapitaalsituatie,
  eigen_vermogen_pct: numeriekPatchVeld(r,'eigenVermogenPct'),
  voorkeur_dealstructuur: r.voorkeurDealstructuur,
  voorkeur_kanaal: r.voorkeurKanaal !== undefined ? (r.voorkeurKanaal || null) : undefined,
  voorkeur_taal: r.voorkeurTaal !== undefined ? (r.voorkeurTaal || 'nl') : undefined,
  aankoopcriteria: r.aankoopcriteria !== undefined ? (r.aankoopcriteria || null) : undefined,
  verkoopintentie: r.verkoopintentie !== undefined ? (r.verkoopintentie || null) : undefined,
  nda_getekend: r.ndaGetekend,
  nda_datum: r.ndaDatum !== undefined ? (r.ndaDatum || null) : undefined,
  bron_relatie: r.bronRelatie !== undefined ? (r.bronRelatie || null) : undefined,
  lead_status: r.leadStatus,
  laatste_contactdatum: r.laatsteContact !== undefined ? (r.laatsteContact || null) : undefined,
  volgende_actie: r.volgendeActie !== undefined ? (r.volgendeActie || null) : undefined,
  notities: r.notities !== undefined ? (r.notities || null) : undefined,
});


// =====================================================================
// MAPPERS — CONTACTPERSONEN
// =====================================================================

const contactpersoonFromDb = (c: any): RelatieContactpersoon => ({
  id: c.id,
  persoonId: c.persoon_id ?? undefined,
  relatieId: c.relatie_id,
  naam: c.naam ?? '',
  functie: c.functie ?? undefined,
  email: c.email ?? undefined,
  telefoon: c.telefoon ?? undefined,
  telefoonMobiel: c.telefoon_mobiel ?? undefined,
  linkedinUrl: c.linkedin_url ?? undefined,
  isPrimair: !!c.is_primair,
  decisionMaker: !!c.decision_maker,
  voorkeurKanaal: c.voorkeur_kanaal ?? undefined,
  voorkeurTaal: c.voorkeur_taal ?? 'nl',
  notities: c.notities ?? undefined,
});

const contactpersoonToDb = (c: Partial<RelatieContactpersoon>) => cleanPayload({
  persoon_id: c.persoonId,
  relatie_id: c.relatieId,
  naam: c.naam !== undefined ? (c.naam?.trim() || '') : undefined,
  functie: c.functie !== undefined ? (c.functie || null) : undefined,
  email: c.email !== undefined ? (c.email || null) : undefined,
  telefoon: c.telefoon !== undefined ? (c.telefoon || null) : undefined,
  telefoon_mobiel: c.telefoonMobiel !== undefined ? (c.telefoonMobiel || null) : undefined,
  linkedin_url: c.linkedinUrl !== undefined ? (c.linkedinUrl || null) : undefined,
  is_primair: c.isPrimair,
  decision_maker: c.decisionMaker,
  voorkeur_kanaal: c.voorkeurKanaal !== undefined ? (c.voorkeurKanaal || null) : undefined,
  voorkeur_taal: c.voorkeurTaal !== undefined ? (c.voorkeurTaal || 'nl') : undefined,
  notities: c.notities !== undefined ? (c.notities || null) : undefined,
});


// =====================================================================
// MAPPERS — OBJECTEN
// =====================================================================

// DB en frontend enum zijn nu gelijk; geen mapping meer nodig.
function mapDbObjectStatusNaarApp(s: string): any {
  // legacy fallback voor oude waarden die nog ergens kunnen voorkomen
  switch (s) {
    case 'nieuw':
    case 'in_voorbereiding':
    case 'in_onderzoek':
      return 'te_beoordelen';
    case 'in_onderhandeling':
      return 'onder_optie';
    case 'off-market':
      return 'beschikbaar';
    default:
      return s;
  }
}
function mapAppObjectStatusNaarDb(s: any): string {
  return s;
}

const objectFromDb = (o: any): ObjectVastgoed => ({
  id: o.id,
  commercielePrioriteit: isCommercielePrioriteit(o.commerciele_prioriteit) ? o.commerciele_prioriteit : undefined,
  crmObjectnummer: o.crm_objectnummer ?? undefined,
  titel: o.objectnaam ?? '',
  internReferentienummer: o.intern_referentienummer ?? undefined,
  anoniem: !!o.anoniem,
  publiekeNaam: o.publieke_naam ?? undefined,
  publiekeRegio: o.publieke_regio ?? undefined,
  adres: o.adres ?? undefined,
  postcode: o.postcode ?? undefined,
  plaats: o.plaats ?? '',
  provincie: o.provincie ?? '',
  geoLat: o.geo_lat != null ? Number(o.geo_lat) : undefined,
  geoLon: o.geo_lon != null ? Number(o.geo_lon) : undefined,
  geoBron: o.geo_bron ?? undefined,
  geoGeverifieerdOp: o.geo_geverifieerd_op ?? undefined,
  type: o.type_vastgoed,
  subcategorie: o.subcategorie ?? undefined,
  subcategorieId: o.subcategorie_id ?? undefined,
  propertyTypeId: o.property_type_id ?? undefined,
  propertySubtypeIds: o.property_subtype_ids ?? [],
  dealTypeIds: o.deal_type_ids ?? [],
  status: mapDbObjectStatusNaarApp(o.status),
  aanbiedingswijze: o.aanbiedingswijze ?? 'off_market',
  beschikbaarVanaf: o.beschikbaar_vanaf ?? undefined,
  bron: o.bron ?? undefined,
  exclusief: !!o.exclusief,
  vraagprijs: o.vraagprijs ?? undefined,
  prijsindicatie: o.prijsindicatie ?? undefined,
  huurinkomsten: o.huurinkomsten ?? undefined,
  huurPerM2: o.huur_per_m2 != null ? Number(o.huur_per_m2) : undefined,
  brutoAanvangsrendement: o.bruto_aanvangsrendement != null ? Number(o.bruto_aanvangsrendement) : undefined,
  nettoAanvangsrendement: o.netto_aanvangsrendement != null ? Number(o.netto_aanvangsrendement) : undefined,
  noi: o.noi ?? undefined,
  servicekostenJaar: o.servicekosten_jaar ?? undefined,
  wozWaarde: o.woz_waarde ?? undefined,
  wozPeildatum: o.woz_peildatum ?? undefined,
  taxatiewaarde: o.taxatiewaarde ?? undefined,
  taxatiedatum: o.taxatiedatum ?? undefined,
  verhuurStatus: o.verhuurstatus ?? 'leeg',
  aantalHuurders: o.aantal_huurders ?? undefined,
  leegstandPct: o.leegstand_pct != null ? Number(o.leegstand_pct) : undefined,
  oppervlakte: o.oppervlakte ?? undefined,
  oppervlakteVvo: o.oppervlakte_vvo ?? undefined,
  oppervlakteBvo: o.oppervlakte_bvo ?? undefined,
  oppervlakteGbo: o.oppervlakte_gbo ?? undefined,
  perceelOppervlakte: o.perceel_oppervlakte ?? undefined,
  bouwjaar: o.bouwjaar ?? undefined,
  energielabel: o.energielabel ?? undefined,
  energielabelV2: o.energielabel_v2 ?? undefined,
  huidigGebruik: o.huidig_gebruik ?? undefined,
  aantalVerdiepingen: o.aantal_verdiepingen ?? undefined,
  aantalUnits: o.aantal_units ?? undefined,
  onderhoudsstaat: o.onderhoudsstaat ?? undefined,
  onderhoudsstaatNiveau: o.onderhoudsstaat_niveau ?? undefined,
  recenteInvesteringen: o.recente_investeringen ?? undefined,
  achterstalligOnderhoud: o.achterstallig_onderhoud ?? undefined,
  asbestinventarisatieAanwezig: !!o.asbestinventarisatie_aanwezig,
  eigendomssituatie: o.eigendomssituatie ?? undefined,
  erfpachtinformatie: o.erfpachtinformatie ?? undefined,
  bestemmingsinformatie: o.bestemmingsinformatie ?? undefined,
  kadastraleGemeente: o.kadastrale_gemeente ?? undefined,
  kadastraleSectie: o.kadastrale_sectie ?? undefined,
  kadastraalNummer: o.kadastraal_nummer ?? undefined,
  ontwikkelPotentie: !!o.ontwikkelpotentie,
  transformatiePotentie: !!o.transformatiepotentie,
  potentieOmschrijving: (o as any).potentie_omschrijving ?? undefined,
  potentieStrategie: (o as any).potentie_strategie ?? undefined,
  potentieExtraM2: (o as any).potentie_extra_m2 ?? undefined,
  potentieExtraUnits: (o as any).potentie_extra_units ?? undefined,
  potentieOnderbouwingStatus: (o as any).potentie_onderbouwing_status ?? undefined,
  potentieAfhankelijkheden: (o as any).potentie_afhankelijkheden ?? undefined,
  potentieBron: (o as any).potentie_bron ?? undefined,
  samenvatting: o.samenvatting ?? undefined,
  investeringsthese: o.investeringsthese ?? undefined,
  risicos: o.risicos ?? undefined,
  onderscheidendeKenmerken: o.onderscheidende_kenmerken ?? undefined,
  verkoperNaam: o.verkoper_naam ?? undefined,
  verkoperRol: o.verkoper_rol ?? undefined,
  verkoperVia: o.verkoper_via ?? 'onbekend',
  verkoperTelefoon: o.verkoper_telefoon ?? undefined,
  verkoperEmail: o.verkoper_email ?? undefined,
  eigenaarRelatieId: (o as any).eigenaar_relatie_id ?? undefined,
  verkoperRelatieId: (o as any).verkoper_relatie_id ?? undefined,
  aanbiederRelatieId: (o as any).aanbieder_relatie_id ?? undefined,
  verkoopmotivatie: o.verkoopmotivatie ?? undefined,

  isPortefeuille: !!o.is_portefeuille,
  parentObjectId: o.parent_object_id ?? undefined,
  documentenBeschikbaar: !!o.documentatie_beschikbaar,
  markeerAlsReferentie: !!(o as any).markeer_als_referentie,
  interneOpmerkingen: o.interne_opmerkingen ?? undefined,
  opmerkingen: o.opmerkingen ?? undefined,
  datumToegevoegd: o.created_at?.split('T')[0] ?? '',
  updatedAt: o.updated_at ?? undefined,
  softDeletedAt: o.soft_deleted_at ?? undefined,
  isArchived: !!o.is_archived,
  archivedAt: o.archived_at ?? undefined,
  archivedReason: o.archived_reason ?? undefined,
  archivedNote: o.archived_note ?? undefined,
  referentieanalyseZichtbaar: o.referentieanalyse_zichtbaar !== false,
  pipelineId: o.pipeline_id ?? undefined,
  pipelineStageId: o.pipeline_stage_id ?? undefined,
  pipelineRevision: o.pipeline_revision != null && Number.isSafeInteger(Number(o.pipeline_revision)) ? Number(o.pipeline_revision) : undefined,
  pipelineUpdatedAt: o.pipeline_updated_at ?? undefined,
  pipelineStageLocked: !!o.pipeline_stage_locked,
  // IM/1-pager content
  propositie: o.propositie ?? undefined,
  objectomschrijving: o.objectomschrijving ?? undefined,
  locatieOmschrijving: o.locatie_omschrijving ?? undefined,
  technischeStaatOmschrijving: o.technische_staat_omschrijving ?? undefined,
  procesVoorwaarden: o.proces_voorwaarden ?? undefined,
  dataroomUrl: o.dataroom_url ?? undefined,
  marktwaardeIndicatie: o.marktwaarde_indicatie ?? undefined,
  marktwaardeBron: o.marktwaarde_bron ?? undefined,
  contactNaam: o.contact_naam ?? undefined,
  contactFunctie: o.contact_functie ?? undefined,
  contactTelefoon: o.contact_telefoon ?? undefined,
  contactEmail: o.contact_email ?? undefined,
  oppervlaktenPerVerdieping: Array.isArray(o.oppervlakten_per_verdieping) ? o.oppervlakten_per_verdieping : [],
  financieleScenarios: o.financiele_scenarios && typeof o.financiele_scenarios === 'object' ? o.financiele_scenarios : {},
  documentatieStatus: o.documentatie_status && typeof o.documentatie_status === 'object' ? o.documentatie_status : {},
  imSectiesZichtbaar: o.im_secties_zichtbaar && typeof o.im_secties_zichtbaar === 'object' ? o.im_secties_zichtbaar : {},
});

export const objectToDb = (o: Partial<ObjectVastgoed>) => cleanPayload({
  commerciele_prioriteit: o.commercielePrioriteit,
  objectnaam: o.titel !== undefined ? (o.titel || 'Onbekend object') : undefined,
  intern_referentienummer: o.internReferentienummer !== undefined ? (o.internReferentienummer || null) : undefined,
  anoniem: o.anoniem,
  publieke_naam: o.publiekeNaam !== undefined ? (o.publiekeNaam || null) : undefined,
  publieke_regio: o.publiekeRegio !== undefined ? (o.publiekeRegio || null) : undefined,
  adres: o.adres !== undefined ? (o.adres || null) : undefined,
  postcode: o.postcode !== undefined ? (o.postcode || null) : undefined,
  plaats: o.plaats !== undefined ? (o.plaats || null) : undefined,
  provincie: o.provincie !== undefined ? (o.provincie || null) : undefined,
  geo_lat: o.geoLat !== undefined ? o.geoLat : undefined,
  geo_lon: o.geoLon !== undefined ? o.geoLon : undefined,
  geo_bron: o.geoBron !== undefined ? (o.geoBron || null) : undefined,
  geo_geverifieerd_op: o.geoGeverifieerdOp !== undefined ? (o.geoGeverifieerdOp || null) : undefined,
  type_vastgoed: o.type,
  subcategorie: o.subcategorie !== undefined ? (o.subcategorie || null) : undefined,
  subcategorie_id: o.subcategorieId !== undefined ? (o.subcategorieId || null) : undefined,
  property_type_id: o.propertyTypeId !== undefined ? (o.propertyTypeId || null) : undefined,
  property_subtype_ids: o.propertySubtypeIds !== undefined ? (o.propertySubtypeIds ?? []) : undefined,
  deal_type_ids: o.dealTypeIds !== undefined ? (o.dealTypeIds ?? []) : undefined,
  status: o.status !== undefined ? mapAppObjectStatusNaarDb(o.status) : undefined,
  aanbiedingswijze: o.aanbiedingswijze !== undefined ? o.aanbiedingswijze : undefined,
  beschikbaar_vanaf: o.beschikbaarVanaf !== undefined ? (o.beschikbaarVanaf || null) : undefined,
  bron: o.bron !== undefined ? (o.bron || null) : undefined,
  exclusief: o.exclusief,
  vraagprijs: o.vraagprijs !== undefined ? o.vraagprijs : undefined,
  prijsindicatie: o.prijsindicatie !== undefined ? (o.prijsindicatie || null) : undefined,
  huurinkomsten: o.huurinkomsten !== undefined ? o.huurinkomsten : undefined,
  huur_per_m2: o.huurPerM2 !== undefined ? o.huurPerM2 : undefined,
  bruto_aanvangsrendement: o.brutoAanvangsrendement !== undefined ? o.brutoAanvangsrendement : undefined,
  netto_aanvangsrendement: o.nettoAanvangsrendement !== undefined ? o.nettoAanvangsrendement : undefined,
  noi: o.noi !== undefined ? o.noi : undefined,
  servicekosten_jaar: o.servicekostenJaar !== undefined ? o.servicekostenJaar : undefined,
  woz_waarde: o.wozWaarde !== undefined ? o.wozWaarde : undefined,
  woz_peildatum: o.wozPeildatum !== undefined ? (o.wozPeildatum || null) : undefined,
  taxatiewaarde: o.taxatiewaarde !== undefined ? o.taxatiewaarde : undefined,
  taxatiedatum: o.taxatiedatum !== undefined ? (o.taxatiedatum || null) : undefined,
  verhuurstatus: o.verhuurStatus,
  aantal_huurders: o.aantalHuurders !== undefined ? o.aantalHuurders : undefined,
  leegstand_pct: o.leegstandPct !== undefined ? o.leegstandPct : undefined,
  oppervlakte: o.oppervlakte !== undefined ? o.oppervlakte : undefined,
  oppervlakte_vvo: o.oppervlakteVvo !== undefined ? o.oppervlakteVvo : undefined,
  oppervlakte_bvo: o.oppervlakteBvo !== undefined ? o.oppervlakteBvo : undefined,
  oppervlakte_gbo: o.oppervlakteGbo !== undefined ? o.oppervlakteGbo : undefined,
  perceel_oppervlakte: o.perceelOppervlakte !== undefined ? o.perceelOppervlakte : undefined,
  bouwjaar: o.bouwjaar !== undefined ? o.bouwjaar : undefined,
  energielabel: o.energielabel !== undefined ? (o.energielabel || null) : undefined,
  energielabel_v2: o.energielabelV2 !== undefined ? (o.energielabelV2 || null) : undefined,
  huidig_gebruik: o.huidigGebruik !== undefined ? (o.huidigGebruik || null) : undefined,
  aantal_verdiepingen: o.aantalVerdiepingen !== undefined ? o.aantalVerdiepingen : undefined,
  aantal_units: o.aantalUnits !== undefined ? o.aantalUnits : undefined,
  onderhoudsstaat: o.onderhoudsstaat !== undefined ? (o.onderhoudsstaat || null) : undefined,
  onderhoudsstaat_niveau: o.onderhoudsstaatNiveau !== undefined ? (o.onderhoudsstaatNiveau || null) : undefined,
  recente_investeringen: o.recenteInvesteringen !== undefined ? (o.recenteInvesteringen || null) : undefined,
  achterstallig_onderhoud: o.achterstalligOnderhoud !== undefined ? (o.achterstalligOnderhoud || null) : undefined,
  asbestinventarisatie_aanwezig: o.asbestinventarisatieAanwezig,
  eigendomssituatie: o.eigendomssituatie !== undefined ? (o.eigendomssituatie || null) : undefined,
  erfpachtinformatie: o.erfpachtinformatie !== undefined ? (o.erfpachtinformatie || null) : undefined,
  bestemmingsinformatie: o.bestemmingsinformatie !== undefined ? (o.bestemmingsinformatie || null) : undefined,
  kadastrale_gemeente: o.kadastraleGemeente !== undefined ? (o.kadastraleGemeente || null) : undefined,
  kadastrale_sectie: o.kadastraleSectie !== undefined ? (o.kadastraleSectie || null) : undefined,
  kadastraal_nummer: o.kadastraalNummer !== undefined ? (o.kadastraalNummer || null) : undefined,
  ontwikkelpotentie: o.ontwikkelPotentie,
  transformatiepotentie: o.transformatiePotentie,
  potentie_omschrijving: o.potentieOmschrijving !== undefined ? (o.potentieOmschrijving || null) : undefined,
  potentie_strategie: o.potentieStrategie !== undefined ? (o.potentieStrategie || null) : undefined,
  potentie_extra_m2: o.potentieExtraM2 !== undefined ? o.potentieExtraM2 : undefined,
  potentie_extra_units: o.potentieExtraUnits !== undefined ? o.potentieExtraUnits : undefined,
  potentie_onderbouwing_status: o.potentieOnderbouwingStatus !== undefined ? (o.potentieOnderbouwingStatus || null) : undefined,
  potentie_afhankelijkheden: o.potentieAfhankelijkheden !== undefined ? (o.potentieAfhankelijkheden || null) : undefined,
  potentie_bron: o.potentieBron !== undefined ? (o.potentieBron || null) : undefined,
  samenvatting: o.samenvatting !== undefined ? (o.samenvatting || null) : undefined,
  investeringsthese: o.investeringsthese !== undefined ? (o.investeringsthese || null) : undefined,
  risicos: o.risicos !== undefined ? (o.risicos || null) : undefined,
  onderscheidende_kenmerken: o.onderscheidendeKenmerken !== undefined ? (o.onderscheidendeKenmerken || null) : undefined,
  verkoper_naam: o.verkoperNaam !== undefined ? (o.verkoperNaam || null) : undefined,
  verkoper_rol: o.verkoperRol !== undefined ? (o.verkoperRol || null) : undefined,
  verkoper_via: o.verkoperVia,
  verkoper_telefoon: o.verkoperTelefoon !== undefined ? (o.verkoperTelefoon || null) : undefined,
  verkoper_email: o.verkoperEmail !== undefined ? (o.verkoperEmail || null) : undefined,
  eigenaar_relatie_id: o.eigenaarRelatieId !== undefined ? (o.eigenaarRelatieId || null) : undefined,
  verkoper_relatie_id: o.verkoperRelatieId !== undefined ? (o.verkoperRelatieId || null) : undefined,
  aanbieder_relatie_id: o.aanbiederRelatieId !== undefined ? (o.aanbiederRelatieId || null) : undefined,
  verkoopmotivatie: o.verkoopmotivatie !== undefined ? (o.verkoopmotivatie || null) : undefined,

  is_portefeuille: o.isPortefeuille,
  parent_object_id: o.parentObjectId !== undefined ? (o.parentObjectId || null) : undefined,
  documentatie_beschikbaar: o.documentenBeschikbaar,
  markeer_als_referentie: o.markeerAlsReferentie,
  interne_opmerkingen: o.interneOpmerkingen !== undefined ? (o.interneOpmerkingen || null) : undefined,
  opmerkingen: o.opmerkingen !== undefined ? (o.opmerkingen || null) : undefined,
  referentieanalyse_zichtbaar: o.referentieanalyseZichtbaar,
  pipeline_id: o.pipelineId !== undefined ? (o.pipelineId || null) : undefined,
  pipeline_stage_id: o.pipelineStageId !== undefined ? (o.pipelineStageId || null) : undefined,
  pipeline_updated_at: o.pipelineUpdatedAt !== undefined ? (o.pipelineUpdatedAt || null) : undefined,
  pipeline_stage_locked: o.pipelineStageLocked,
  // IM/1-pager content
  propositie: o.propositie !== undefined ? (o.propositie || null) : undefined,
  objectomschrijving: o.objectomschrijving !== undefined ? (o.objectomschrijving || null) : undefined,
  locatie_omschrijving: o.locatieOmschrijving !== undefined ? (o.locatieOmschrijving || null) : undefined,
  technische_staat_omschrijving: o.technischeStaatOmschrijving !== undefined ? (o.technischeStaatOmschrijving || null) : undefined,
  proces_voorwaarden: o.procesVoorwaarden !== undefined ? (o.procesVoorwaarden || null) : undefined,
  dataroom_url: o.dataroomUrl !== undefined ? (o.dataroomUrl || null) : undefined,
  marktwaarde_indicatie: o.marktwaardeIndicatie !== undefined ? o.marktwaardeIndicatie : undefined,
  marktwaarde_bron: o.marktwaardeBron !== undefined ? (o.marktwaardeBron || null) : undefined,
  contact_naam: o.contactNaam !== undefined ? (o.contactNaam || null) : undefined,
  contact_functie: o.contactFunctie !== undefined ? (o.contactFunctie || null) : undefined,
  contact_telefoon: o.contactTelefoon !== undefined ? (o.contactTelefoon || null) : undefined,
  contact_email: o.contactEmail !== undefined ? (o.contactEmail || null) : undefined,
  oppervlakten_per_verdieping: o.oppervlaktenPerVerdieping !== undefined ? (o.oppervlaktenPerVerdieping ?? []) : undefined,
  financiele_scenarios: o.financieleScenarios !== undefined ? (o.financieleScenarios ?? {}) : undefined,
  documentatie_status: o.documentatieStatus !== undefined ? (o.documentatieStatus ?? {}) : undefined,
  im_secties_zichtbaar: o.imSectiesZichtbaar !== undefined ? (o.imSectiesZichtbaar ?? {}) : undefined,
  is_archived: o.isArchived,
  archived_at: o.archivedAt !== undefined ? (o.archivedAt || null) : undefined,
  archived_reason: o.archivedReason !== undefined ? (o.archivedReason || null) : undefined,
  archived_note: o.archivedNote !== undefined ? (o.archivedNote || null) : undefined,
});


// =====================================================================
// MAPPERS — OVERIG
// =====================================================================

const huurderFromDb = (h: any): ObjectHuurder => ({
  id: h.id,
  objectId: h.object_id,
  huurderNaam: h.huurder_naam ?? '',
  branche: h.branche ?? undefined,
  oppervlakteM2: h.oppervlakte_m2 ?? undefined,
  jaarhuur: h.jaarhuur ?? undefined,
  servicekostenJaar: h.servicekosten_jaar ?? undefined,
  ingangsdatum: h.ingangsdatum ?? undefined,
  einddatum: h.einddatum ?? undefined,
  opzegmogelijkheid: h.opzegmogelijkheid ?? undefined,
  indexatieBasis: h.indexatie_basis ?? undefined,
  indexatiePct: h.indexatie_pct != null ? Number(h.indexatie_pct) : undefined,
  notities: h.notities ?? undefined,
});

const huurderToDb = (h: Partial<ObjectHuurder>) => cleanPayload({
  object_id: h.objectId,
  huurder_naam: h.huurderNaam !== undefined ? (h.huurderNaam || 'Onbekend') : undefined,
  branche: h.branche !== undefined ? (h.branche || null) : undefined,
  oppervlakte_m2: h.oppervlakteM2 ?? null,
  jaarhuur: h.jaarhuur ?? null,
  servicekosten_jaar: h.servicekostenJaar ?? null,
  ingangsdatum: h.ingangsdatum !== undefined ? (h.ingangsdatum || null) : undefined,
  einddatum: h.einddatum !== undefined ? (h.einddatum || null) : undefined,
  opzegmogelijkheid: h.opzegmogelijkheid !== undefined ? (h.opzegmogelijkheid || null) : undefined,
  indexatie_basis: h.indexatieBasis,
  indexatie_pct: h.indexatiePct ?? null,
  notities: h.notities !== undefined ? (h.notities || null) : undefined,
});

const documentFromDb = (d: any): ObjectDocument => ({
  id: d.id,
  objectId: d.object_id,
  documenttype: d.documenttype ?? 'anders',
  bestandsnaam: d.bestandsnaam ?? '',
  storagePath: d.storage_path ?? '',
  bestandsgrootteBytes: d.bestandsgrootte_bytes ?? undefined,
  mimeType: d.mime_type ?? undefined,
  vertrouwelijk: !!d.vertrouwelijk,
  notities: d.notities ?? undefined,
  geuploadDoor: d.geupload_door ?? undefined,
  createdAt: d.created_at ?? '',
});

const clampFocus = (v: any): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
};

const fotoFromDb = (f: any): ObjectFoto => ({
  id: f.id,
  objectId: f.object_id,
  storagePath: f.storage_path ?? '',
  bijschrift: f.bijschrift ?? undefined,
  isHoofdfoto: !!f.is_hoofdfoto,
  isPlattegrond: !!f.is_plattegrond,
  volgorde: f.volgorde ?? 0,
  bestandsgrootteBytes: f.bestandsgrootte_bytes ?? undefined,
  focusX: f.focus_x != null ? clampFocus(f.focus_x) : 50,
  focusY: f.focus_y != null ? clampFocus(f.focus_y) : 50,
});

const huurMetricsFromDb = (m: any): ObjectHuurMetrics => ({
  objectId: m.object_id,
  aantalHuurders: m.aantal_huurders ?? 0,
  totaleJaarhuur: m.totale_jaarhuur ?? 0,
  verhuurdeM2: m.verhuurde_m2 ?? 0,
  waltJaren: m.walt_jaren != null ? Number(m.walt_jaren) : undefined,
  walbJaren: m.walb_jaren != null ? Number(m.walb_jaren) : undefined,
});


// =====================================================================
// MAPPERS — DEALS / TAKEN / ZOEKPROFIELEN / KOPPELINGEN
// =====================================================================

const dealFromDb = (d: any): Deal => ({
  id: d.id,
  objectId: d.object_id,
  relatieId: d.relatie_id,
  fase: d.fase,
  interessegraad: d.interessegraad ?? 3,
  datumEersteContact: d.datum_eerste_contact,
  datumFollowUp: d.datum_follow_up ?? undefined,
  followUpTijd: d.follow_up_tijd ?? undefined,
  bezichtigingGepland: d.bezichtiging_gepland ?? undefined,
  bezichtigingTijd: d.bezichtiging_tijd ?? undefined,
  indicatiefBod: d.indicatief_bod ?? undefined,
  verwachteClosingdatum: d.verwachte_closingdatum ?? undefined,
  commissiePct: d.commissie_pct != null ? Number(d.commissie_pct) : undefined,
  commissieBedrag: d.commissie_bedrag ?? undefined,
  feeStructuur: d.fee_structuur ?? undefined,
  ddStatus: d.dd_status ?? 'niet_gestart',
  notaris: d.notaris ?? undefined,
  bank: d.bank ?? undefined,
  tegenpartijMakelaar: d.tegenpartij_makelaar ?? undefined,
  afwijzingsreden: d.afwijzingsreden ?? undefined,
  notities: d.notities ?? undefined,
  // Toggle voor referentieanalyse-sectie. Default true (aan).
  referentieanalyseZichtbaar: d.referentieanalyse_zichtbaar !== false,
  softDeletedAt: d.soft_deleted_at ?? undefined,
  isArchived: !!d.is_archived,
  archivedAt: d.archived_at ?? undefined,
  archivedReason: d.archived_reason ?? undefined,
  archivedNote: d.archived_note ?? undefined,
  closedAt: d.closed_at ?? undefined,
});

const dealToDb = (d: Partial<Deal>) => cleanPayload({
  object_id: d.objectId,
  relatie_id: d.relatieId,
  fase: d.fase,
  interessegraad: d.interessegraad ?? null,
  datum_eerste_contact: d.datumEersteContact,
  datum_follow_up: d.datumFollowUp !== undefined ? (d.datumFollowUp || null) : undefined,
  follow_up_tijd: d.followUpTijd !== undefined ? (d.followUpTijd || null) : undefined,
  bezichtiging_gepland: d.bezichtigingGepland !== undefined ? (d.bezichtigingGepland || null) : undefined,
  bezichtiging_tijd: d.bezichtigingTijd !== undefined ? (d.bezichtigingTijd || null) : undefined,
  indicatief_bod: d.indicatiefBod ?? null,
  verwachte_closingdatum: d.verwachteClosingdatum !== undefined ? (d.verwachteClosingdatum || null) : undefined,
  commissie_pct: d.commissiePct ?? null,
  commissie_bedrag: d.commissieBedrag ?? null,
  fee_structuur: d.feeStructuur !== undefined ? (d.feeStructuur || null) : undefined,
  dd_status: d.ddStatus,
  notaris: d.notaris !== undefined ? (d.notaris || null) : undefined,
  bank: d.bank !== undefined ? (d.bank || null) : undefined,
  tegenpartij_makelaar: d.tegenpartijMakelaar !== undefined ? (d.tegenpartijMakelaar || null) : undefined,
  afwijzingsreden: d.afwijzingsreden !== undefined ? (d.afwijzingsreden || null) : undefined,
  notities: d.notities !== undefined ? (d.notities || null) : undefined,
  referentieanalyse_zichtbaar: d.referentieanalyseZichtbaar,
  is_archived: d.isArchived,
  archived_at: d.archivedAt !== undefined ? (d.archivedAt || null) : undefined,
  archived_reason: d.archivedReason !== undefined ? (d.archivedReason || null) : undefined,
  archived_note: d.archivedNote !== undefined ? (d.archivedNote || null) : undefined,
  closed_at: d.closedAt !== undefined ? (d.closedAt || null) : undefined,
});

const taakFromDb = (t: any): Taak => ({
  id: t.id,
  sourceKind: t.source_kind ?? undefined,
  sourceId: t.source_id ?? undefined,
  sourceSlot: t.source_slot ?? undefined,
  titel: t.titel ?? '',
  relatieId: t.relatie_id ?? undefined,
  dealId: t.deal_id ?? undefined,
  objectId: t.object_id ?? undefined,
  offMarketSignaalId: t.off_market_signaal_id ?? undefined,
  type: t.type_taak ?? 'Algemeen',
  deadline: t.deadline ?? '',
  deadlineTijd: t.deadline_tijd ?? undefined,
  prioriteit: t.prioriteit ?? 'normaal',
  status: t.status ?? 'open',
  notities: t.notities ?? undefined,
  softDeletedAt: t.soft_deleted_at ?? undefined,
});

const taakToDb = (t: Partial<Taak>) => cleanPayload({
  titel: t.titel !== undefined ? (t.titel || 'Naamloze taak') : undefined,
  relatie_id: t.relatieId !== undefined ? (t.relatieId || null) : undefined,
  deal_id: t.dealId !== undefined ? (t.dealId || null) : undefined,
  object_id: t.objectId !== undefined ? (t.objectId || null) : undefined,
  off_market_signaal_id: t.offMarketSignaalId !== undefined ? (t.offMarketSignaalId || null) : undefined,
  type_taak: t.type !== undefined ? (t.type || null) : undefined,
  deadline: t.deadline !== undefined ? (t.deadline || null) : undefined,
  deadline_tijd: t.deadlineTijd !== undefined ? (t.deadlineTijd || null) : undefined,
  prioriteit: t.prioriteit,
  status: t.status,
  notities: t.notities !== undefined ? (t.notities || null) : undefined,
});

const zoekprofielFromDb = (z: any): Zoekprofiel => ({
  id: z.id,
  naam: z.profielnaam ?? '',
  relatieId: z.relatie_id,
  typeVastgoed: z.type_vastgoed ?? [],
  subcategorieIds: z.subcategorie_ids ?? [],
  propertyTypeIds: z.property_type_ids ?? [],
  propertySubtypeIds: z.property_subtype_ids_v2 ?? [],
  dealTypeIds: z.deal_type_ids ?? [],
  regio: z.regio ?? [],
  stad: z.steden?.find((v:string)=>!v.startsWith('gemeente:')) ?? undefined,
  steden: z.steden ?? [],
  prijsMin: z.prijs_min ?? undefined,
  prijsMax: z.prijs_max ?? undefined,
  oppervlakteMin: z.oppervlakte_min ?? undefined,
  oppervlakteMax: z.oppervlakte_max ?? undefined,
  bouwjaarMin: z.bouwjaar_min ?? undefined,
  bouwjaarMax: z.bouwjaar_max ?? undefined,
  energielabelMin: z.energielabel_min ?? undefined,
  verhuurStatus: z.verhuur_voorkeur ?? undefined,
  rendementseis: z.rendementseis != null ? Number(z.rendementseis) : undefined,
  waltMin: z.walt_min != null ? Number(z.walt_min) : undefined,
  leegstandMaxPct: z.leegstand_max_pct != null ? Number(z.leegstand_max_pct) : undefined,
  ontwikkelPotentie: !!z.ontwikkelpotentie,
  transformatiePotentie: !!z.transformatiepotentie,
  transactietypeVoorkeur: z.transactietype_voorkeur ?? [],
  exclusiviteitVoorkeur: z.exclusiviteit_voorkeur ?? 'beide',
  prioriteit: z.prioriteit ?? 3,
  aanvullendeCriteria: z.aanvullende_criteria ?? undefined,
  status: z.status === 'gepauzeerd' ? 'pauze' : z.status,
  updatedAt: z.updated_at ?? undefined,
});

const zoekprofielToDb = (z: Partial<Zoekprofiel>) => cleanPayload({
  profielnaam: z.naam !== undefined ? (z.naam || 'Naamloos zoekprofiel') : undefined,
  relatie_id: z.relatieId,
  type_vastgoed: z.typeVastgoed,
  subcategorie_ids: z.subcategorieIds,
  property_type_ids: z.propertyTypeIds !== undefined ? (z.propertyTypeIds ?? []) : undefined,
  property_subtype_ids_v2: z.propertySubtypeIds !== undefined ? (z.propertySubtypeIds ?? []) : undefined,
  deal_type_ids: z.dealTypeIds !== undefined ? (z.dealTypeIds ?? []) : undefined,
  regio: z.regio,
  steden: z.steden !== undefined ? z.steden : (z.stad !== undefined ? (z.stad ? [z.stad] : []) : undefined),
  prijs_min: z.prijsMin ?? null,
  prijs_max: z.prijsMax ?? null,
  oppervlakte_min: z.oppervlakteMin ?? null,
  oppervlakte_max: z.oppervlakteMax ?? null,
  bouwjaar_min: z.bouwjaarMin ?? null,
  bouwjaar_max: z.bouwjaarMax ?? null,
  energielabel_min: z.energielabelMin !== undefined ? (z.energielabelMin || null) : undefined,
  verhuur_voorkeur: z.verhuurStatus ?? null,
  rendementseis: z.rendementseis ?? null,
  walt_min: z.waltMin ?? null,
  leegstand_max_pct: z.leegstandMaxPct ?? null,
  ontwikkelpotentie: z.ontwikkelPotentie,
  transformatiepotentie: z.transformatiePotentie,
  transactietype_voorkeur: z.transactietypeVoorkeur,
  exclusiviteit_voorkeur: z.exclusiviteitVoorkeur,
  prioriteit: z.prioriteit,
  aanvullende_criteria: z.aanvullendeCriteria !== undefined ? (z.aanvullendeCriteria || null) : undefined,
  status: z.status !== undefined ? (z.status === 'pauze' ? 'gepauzeerd' : z.status) : undefined,
});

const dealObjectFromDb = (r: any): DealObjectKoppeling => ({
  id: r.id,
  dealId: r.deal_id,
  objectId: r.object_id,
  isPrimair: !!r.is_primair,
  notities: r.notities ?? undefined,
});

const dealKandidaatFromDb = (r: any): DealKandidaat => ({
  id: r.id,
  dealId: r.deal_id,
  relatieId: r.relatie_id,
  status: r.status,
  notities: r.notities ?? undefined,
});

// MAPPERS — PIPELINE
const pipelineFromDb = (r: any): PipelineKandidaat => ({
  id: r.id,
  commercielePrioriteit: isCommercielePrioriteit(r.commerciele_prioriteit) ? r.commerciele_prioriteit : r.commerciele_prioriteit === null ? null : undefined,
  objectId: r.object_id,
  relatieId: r.relatie_id,
  zoekprofielId: r.zoekprofiel_id ?? undefined,
  pipelineFase: r.pipeline_fase,
  pipelineRevision: r.pipeline_revision != null && Number.isSafeInteger(Number(r.pipeline_revision)) ? Number(r.pipeline_revision) : undefined,
  interesseNiveau: r.interesse_niveau,
  matchscore: r.matchscore ?? undefined,
  teaserVerstuurd: !!r.teaser_verstuurd,
  teaserVerstuurdOp: r.teaser_verstuurd_op ?? undefined,
  ndaVerstuurd: !!r.nda_verstuurd,
  ndaVerstuurdOp: r.nda_verstuurd_op ?? undefined,
  ndaGetekend: !!r.nda_getekend,
  ndaGetekendOp: r.nda_getekend_op ?? undefined,
  informatieGedeeld: !!r.informatie_gedeeld,
  informatieGedeeldOp: r.informatie_gedeeld_op ?? undefined,
  bezichtigingDatum: r.bezichtiging_datum ?? undefined,
  biedingBedrag: r.bieding_bedrag != null ? Number(r.bieding_bedrag) : undefined,
  biedingVoorwaarden: r.bieding_voorwaarden ?? undefined,
  financieringsvoorbehoud: r.financieringsvoorbehoud ?? undefined,
  gewensteLevering: r.gewenste_levering ?? undefined,
  feeAkkoord: !!r.fee_akkoord,
  laatsteContactdatum: r.laatste_contactdatum ?? undefined,
  volgendeActie: r.volgende_actie ?? undefined,
  volgendeActieOmschrijving: r.volgende_actie_omschrijving ?? undefined,
  volgendeActieDatum: r.volgende_actie_datum ?? undefined,
  notities: r.notities ?? undefined,
  redenAfgevallen: r.reden_afgevallen ?? undefined,
  createdAt: r.created_at ?? undefined,
  updatedAt: r.updated_at ?? undefined,
});

const pipelineToDb = (p: Partial<PipelineKandidaat>) => cleanPayload({
  commerciele_prioriteit: p.commercielePrioriteit,
  object_id: p.objectId,
  relatie_id: p.relatieId,
  zoekprofiel_id: p.zoekprofielId !== undefined ? (p.zoekprofielId || null) : undefined,
  pipeline_fase: p.pipelineFase,
  interesse_niveau: p.interesseNiveau,
  matchscore: p.matchscore !== undefined ? p.matchscore : undefined,
  teaser_verstuurd: p.teaserVerstuurd,
  teaser_verstuurd_op: p.teaserVerstuurdOp !== undefined ? (p.teaserVerstuurdOp || null) : undefined,
  nda_verstuurd: p.ndaVerstuurd,
  nda_verstuurd_op: p.ndaVerstuurdOp !== undefined ? (p.ndaVerstuurdOp || null) : undefined,
  nda_getekend: p.ndaGetekend,
  nda_getekend_op: p.ndaGetekendOp !== undefined ? (p.ndaGetekendOp || null) : undefined,
  informatie_gedeeld: p.informatieGedeeld,
  informatie_gedeeld_op: p.informatieGedeeldOp !== undefined ? (p.informatieGedeeldOp || null) : undefined,
  bezichtiging_datum: p.bezichtigingDatum !== undefined ? (p.bezichtigingDatum || null) : undefined,
  bieding_bedrag: p.biedingBedrag !== undefined ? (p.biedingBedrag ?? null) : undefined,
  bieding_voorwaarden: p.biedingVoorwaarden !== undefined ? (p.biedingVoorwaarden || null) : undefined,
  financieringsvoorbehoud: p.financieringsvoorbehoud !== undefined ? p.financieringsvoorbehoud : undefined,
  gewenste_levering: p.gewensteLevering !== undefined ? (p.gewensteLevering || null) : undefined,
  fee_akkoord: p.feeAkkoord,
  laatste_contactdatum: p.laatsteContactdatum !== undefined ? (p.laatsteContactdatum || null) : undefined,
  volgende_actie: p.volgendeActie !== undefined ? (p.volgendeActie || null) : undefined,
  volgende_actie_omschrijving: p.volgendeActieOmschrijving !== undefined ? (p.volgendeActieOmschrijving || null) : undefined,
  volgende_actie_datum: p.volgendeActieDatum !== undefined ? (p.volgendeActieDatum || null) : undefined,
  notities: p.notities !== undefined ? (p.notities || null) : undefined,
  reden_afgevallen: p.redenAfgevallen !== undefined ? (p.redenAfgevallen || null) : undefined,
});

// MAPPERS — PIPELINE-DEFINITIES (object pipeline)
const pipelineDefFromDb = (r: any): Pipeline => ({
  id: r.id,
  name: r.name ?? '',
  entityType: r.entity_type ?? 'object',
  isActive: r.is_active !== false,
  isDefault: !!r.is_default,
});

const pipelineStageFromDb = (r: any): PipelineStage => ({
  id: r.id,
  pipelineId: r.pipeline_id,
  name: r.name ?? '',
  slug: r.slug ?? '',
  sortOrder: r.sort_order ?? 0,
  color: r.color ?? undefined,
  probability: r.probability ?? undefined,
  isWon: !!r.is_won,
  isLost: !!r.is_lost,
  isActive: r.is_active !== false,
});

const jaarDoelFromDb = (j: any): JaarDoel => ({
  id: j.id,
  jaar: j.jaar,
  commissieDoelBedrag: j.commissie_doel_bedrag ?? undefined,
  dealwaardeDoelBedrag: j.dealwaarde_doel_bedrag ?? undefined,
  notities: j.notities ?? undefined,
});

const jaarDoelToDb = (j: Partial<JaarDoel>) => cleanPayload({
  jaar: j.jaar,
  commissie_doel_bedrag: j.commissieDoelBedrag ?? null,
  dealwaarde_doel_bedrag: j.dealwaardeDoelBedrag ?? null,
  notities: j.notities !== undefined ? (j.notities || null) : undefined,
});

// MAPPERS — REFERENTIE-OBJECTEN
const referentieObjectFromDb = (r: any): ReferentieObject => ({
  id: r.id,
  adres: r.adres ?? '',
  postcode: r.postcode ?? '',
  plaats: r.plaats ?? '',
  assetClass: r.asset_class,
  m2: r.m2 ?? 0,
  vraagprijs: r.vraagprijs ?? 0,
  prijsPerM2: r.prijs_per_m2 != null ? Number(r.prijs_per_m2) : undefined,
  bouwjaar: r.bouwjaar ?? 0,
  energielabel: r.energielabel ?? undefined,
  huurstatus: r.huurstatus ?? undefined,
  huurprijsPerMaand: r.huurprijs_per_maand != null ? Number(r.huurprijs_per_maand) : undefined,
  huurprijsPerJaar: r.huurprijs_per_jaar != null ? Number(r.huurprijs_per_jaar) : undefined,
  bron: r.bron ?? undefined,
  notities: r.notities ?? undefined,
  softDeletedAt: r.soft_deleted_at ?? undefined,
  createdAt: r.created_at ?? undefined,
});

const referentieObjectToDb = (r: Partial<ReferentieObject>) => cleanPayload({
  adres: r.adres,
  postcode: r.postcode,
  plaats: r.plaats,
  asset_class: r.assetClass,
  m2: r.m2,
  vraagprijs: r.vraagprijs,
  bouwjaar: r.bouwjaar,
  energielabel: r.energielabel !== undefined ? (r.energielabel || null) : undefined,
  huurstatus: r.huurstatus !== undefined ? (r.huurstatus || null) : undefined,
  huurprijs_per_maand: r.huurprijsPerMaand !== undefined ? (r.huurprijsPerMaand ?? null) : undefined,
  huurprijs_per_jaar: r.huurprijsPerJaar !== undefined ? (r.huurprijsPerJaar ?? null) : undefined,
  bron: r.bron !== undefined ? (r.bron || null) : undefined,
  notities: r.notities !== undefined ? (r.notities || null) : undefined,
});

const dealReferentieFromDb = (r: any): DealReferentie => ({
  id: r.id,
  dealId: r.deal_id,
  referentieObjectId: r.referentie_object_id,
  notities: r.notities ?? undefined,
});

const objectReferentieFromDb = (r: any): ObjectReferentie => ({
  id: r.id,
  objectId: r.object_id,
  referentieObjectId: r.referentie_object_id,
  notities: r.notities ?? undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at ?? undefined,
});


// =====================================================================
// CONTEXT
// =====================================================================

interface DataStore {
  // Data
  relaties: Relatie[];
  contactpersonen: RelatieContactpersoon[];
  objecten: ObjectVastgoed[];
  huurders: ObjectHuurder[];
  documenten: ObjectDocument[];
  fotos: ObjectFoto[];
  huurMetrics: Record<string, ObjectHuurMetrics>;
  deals: Deal[];
  taken: Taak[];
  zoekprofielen: Zoekprofiel[];
  dealObjecten: DealObjectKoppeling[];
  dealKandidaten: DealKandidaat[];
  pipelineKandidaten: PipelineKandidaat[];
  pipelines: Pipeline[];
  pipelineStages: PipelineStage[];
  jaarDoelen: JaarDoel[];
  loading: boolean;
  aiAttentionSourceReady?: boolean;
  dashboardActionSourceReady?: boolean;
  refresh: () => Promise<void>;

  // Relaties
  addRelatie: (r: Omit<Relatie, 'id'>) => Promise<Relatie | null>;
  updateRelatie: (id: string, r: Partial<Relatie>, expectedUpdatedAt?:string) => Promise<void>;
  deleteRelatie: (id: string) => Promise<void>;
  bulkInsertRelaties: (rows: Partial<Relatie>[]) => Promise<{ ok: number; fout: number }>;

  // Contactpersonen
  addContactpersoon: (c: Omit<RelatieContactpersoon, 'id'>) => Promise<RelatieContactpersoon | null>;
  updateContactpersoon: (id: string, c: Partial<RelatieContactpersoon>) => Promise<void>;
  deleteContactpersoon: (id: string) => Promise<void>;
  getContactpersonenVoorRelatie: (rid: string) => RelatieContactpersoon[];

  // Objecten
  addObject: (o: Omit<ObjectVastgoed, 'id'>) => Promise<ObjectVastgoed | null>;
  updateObject: (id: string, o: GuardedObjectPatch) => Promise<void>;
  deleteObject: (id: string) => Promise<void>;
  archiveObject: (id: string, reason?: string, note?: string) => Promise<void>;
  unarchiveObject: (id: string) => Promise<void>;

  // Huurders
  addHuurder: (h: Omit<ObjectHuurder, 'id'>) => Promise<ObjectHuurder | null>;
  updateHuurder: (id: string, h: Partial<ObjectHuurder>) => Promise<void>;
  deleteHuurder: (id: string) => Promise<void>;
  getHuurdersVoorObject: (oid: string) => ObjectHuurder[];
  getHuurMetrics: (oid: string) => ObjectHuurMetrics | undefined;

  // Documenten
  addDocument: (d: Omit<ObjectDocument, 'id' | 'createdAt'>) => Promise<ObjectDocument | null>;
  deleteDocument: (id: string) => Promise<void>;
  getDocumentenVoorObject: (oid: string) => ObjectDocument[];

  // Foto's
  addFoto: (f: Omit<ObjectFoto, 'id'>) => Promise<ObjectFoto | null>;
  updateFoto: (id: string, f: Partial<ObjectFoto>) => Promise<void>;
  deleteFoto: (id: string) => Promise<void>;
  setHoofdfoto: (objectId: string, fotoId: string) => Promise<void>;
  getFotosVoorObject: (oid: string) => ObjectFoto[];

  // Deals
  addDeal: (d: Omit<Deal, 'id'>) => Promise<Deal | null>;
  updateDeal: (id: string, d: Partial<Deal>) => Promise<void>;
  deleteDeal: (id: string) => Promise<void>;
  archiveDeal: (id: string, reason?: string, note?: string) => Promise<void>;
  unarchiveDeal: (id: string) => Promise<void>;

  // Taken
  addTaak: (t: Omit<Taak, 'id'>) => Promise<Taak | null>;
  updateTaak: (id: string, t: Partial<Taak>) => Promise<void>;
  deleteTaak: (id: string) => Promise<void>;

  // Contactmomenten / Tijdlijn
  contactMoments: ContactMoment[];
  addContactMoment: (c: Omit<ContactMoment, 'id' | 'createdAt' | 'updatedAt' | 'isSystem'>) => Promise<ContactMoment | null>;
  updateContactMoment: (id: string, c: Partial<ContactMoment>) => Promise<void>;
  deleteContactMoment: (id: string) => Promise<void>;
  getContactMomentsFor: (filter: { relatieId?: string; objectId?: string; dealId?: string; acquisitieTargetId?: string; offMarketSignaalId?: string }) => ContactMoment[];


  // Zoekprofielen
  addZoekprofiel: (z: Omit<Zoekprofiel, 'id'>) => Promise<Zoekprofiel | null>;
  updateZoekprofiel: (id: string, z: Partial<Zoekprofiel>) => Promise<void>;
  deleteZoekprofiel: (id: string) => Promise<void>;

  // Deal-koppelingen
  addDealObject: (dealId: string, objectId: string, isPrimair?: boolean) => Promise<void>;
  removeDealObject: (id: string) => Promise<void>;
  setPrimairDealObject: (dealId: string, koppelingId: string) => Promise<void>;
  getObjectenVoorDeal: (dealId: string) => DealObjectKoppeling[];

  addDealKandidaat: (dealId: string, relatieId: string, status?: KandidaatStatus) => Promise<void>;
  updateDealKandidaat: (id: string, patch: { status?: KandidaatStatus; notities?: string }) => Promise<void>;
  removeDealKandidaat: (id: string) => Promise<void>;
  getKandidatenVoorDeal: (dealId: string) => DealKandidaat[];

  // Pipeline (object × relatie)
  addPipelineKandidaat: (input: Omit<PipelineKandidaat, 'id' | 'createdAt' | 'updatedAt'>) => Promise<PipelineKandidaat | null>;
  updatePipelineKandidaat: (id: string, patch: Partial<PipelineKandidaat>) => Promise<void>;
  removePipelineKandidaat: (id: string) => Promise<void>;
  getPipelineVoorObject: (objectId: string) => PipelineKandidaat[];
  getPipelineVoorRelatie: (relatieId: string) => PipelineKandidaat[];

  // Object Pipeline (Pipedrive-stijl)
  getDefaultObjectPipeline: () => Pipeline | undefined;
  getStagesVoorPipeline: (pipelineId: string) => PipelineStage[];
  setObjectPipelineStage: (objectId: string, stageId: string, opts?: { manual?: boolean }) => Promise<void>;

  // Jaar-doelen
  upsertJaarDoel: (doel: Omit<JaarDoel, 'id'>) => Promise<JaarDoel | null>;
  deleteJaarDoel: (id: string) => Promise<void>;
  getJaarDoel: (jaar: number) => JaarDoel | undefined;

  // Referentie-objecten
  referentieObjecten: ReferentieObject[];
  dealReferenties: DealReferentie[];
  objectReferenties: ObjectReferentie[];
  addReferentieObject: (r: Omit<ReferentieObject, 'id' | 'prijsPerM2'>) => Promise<ReferentieObject | null>;
  updateReferentieObject: (id: string, r: Partial<ReferentieObject>) => Promise<void>;
  deleteReferentieObject: (id: string) => Promise<void>;
  koppelReferentieAanDeal: (dealId: string, referentieObjectId: string) => Promise<void>;
  ontkoppelReferentieVanDeal: (koppelingId: string) => Promise<void>;
  getReferentiesVoorDeal: (dealId: string) => ReferentieObject[];
  getReferentiesVoorObject: (objectId: string) => ReferentieObject[];
  koppelReferentieAanObject: (objectId: string, referentieObjectId: string) => Promise<void>;
  ontkoppelReferentieVanObject: (koppelingId: string) => Promise<void>;

  // RPC
  genereerRefnummer: () => Promise<string>;

  // Selectors
  getRelatieById: (id: string) => Relatie | undefined;
  getObjectById: (id: string) => ObjectVastgoed | undefined;
  getDealById: (id: string) => Deal | undefined;
  getDealsByRelatie: (relatieId: string) => Deal[];
  getDealsByObject: (objectId: string) => Deal[];
  getTakenByRelatie: (relatieId: string) => Taak[];
  getTakenByDeal: (dealId: string) => Taak[];
  getTakenByObject: (objectId: string) => Taak[];
  getZoekprofielenByRelatie: (relatieId: string) => Zoekprofiel[];
}

const DataStoreContext = createContext<DataStore | null>(null);


// =====================================================================
// PROVIDER
// =====================================================================

export function DataStoreProvider({ children }: { children: React.ReactNode }) {
  const { heeftToegang } = useAuth();

  const [relaties, setRelaties] = useState<Relatie[]>([]);
  const [contactpersonen, setContactpersonen] = useState<RelatieContactpersoon[]>([]);
  const [objecten, setObjecten] = useState<ObjectVastgoed[]>([]);
  const [huurders, setHuurders] = useState<ObjectHuurder[]>([]);
  const [documenten, setDocumenten] = useState<ObjectDocument[]>([]);
  const [fotos, setFotos] = useState<ObjectFoto[]>([]);
  const [huurMetrics, setHuurMetrics] = useState<Record<string, ObjectHuurMetrics>>({});
  const [deals, setDeals] = useState<Deal[]>([]);
  const [taken, setTaken] = useState<Taak[]>([]);
  const [zoekprofielen, setZoekprofielen] = useState<Zoekprofiel[]>([]);
  const [dealObjecten, setDealObjecten] = useState<DealObjectKoppeling[]>([]);
  const [dealKandidaten, setDealKandidaten] = useState<DealKandidaat[]>([]);
  const [pipelineKandidaten, setPipelineKandidaten] = useState<PipelineKandidaat[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [pipelineStages, setPipelineStages] = useState<PipelineStage[]>([]);
  const [jaarDoelen, setJaarDoelen] = useState<JaarDoel[]>([]);
  const [referentieObjecten, setReferentieObjecten] = useState<ReferentieObject[]>([]);
  const [dealReferenties, setDealReferenties] = useState<DealReferentie[]>([]);
  const [objectReferenties, setObjectReferenties] = useState<ObjectReferentie[]>([]);
  const [contactMoments, setContactMoments] = useState<ContactMoment[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiAttentionSourceReady,setAiAttentionSourceReady]=useState(false);
  const aiAttentionSequence=useRef(0);
  const [actionProof,setActionProof]=useState<string[][] | null>(null);


  const refresh = useCallback(async () => {
    if (!heeftToegang) return;
    const sequence=++aiAttentionSequence.current;
    setAiAttentionSourceReady(false);
    setActionProof(null);
    setLoading(true);
    try {
      const [
        relRes, cpRes, objRes, huurRes, docRes, fotoRes, metricsRes,
        dealRes, taakRes, zpRes, doRes, dkRes, jdRes, refRes, drefRes, objRefRes, pipeRes,
        pipeDefRes, pipeStageRes, cmRes,
      ] = await Promise.all([
        supabase.from('relaties').select('*',{count:'exact'}).is('soft_deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('relatie_contactpersonen' as any).select('*',{count:'exact'}).order('is_primair', { ascending: false }),
        supabase.from('objecten').select('*',{count:'exact'}).is('soft_deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('object_huurders' as any).select('*'),
        supabase.from('object_documenten' as any).select('*').order('created_at', { ascending: false }),
        supabase.from('object_fotos' as any).select('*').order('volgorde', { ascending: true }),
        supabase.from('object_huur_metrics' as any).select('*'),
        supabase.from('deals').select('*',{count:'exact'}).is('soft_deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('taken').select('*',{count:'exact'}).is('soft_deleted_at', null).order('deadline', { ascending: true, nullsFirst: false }),
        supabase.from('zoekprofielen').select('*',{count:'exact'}).order('created_at', { ascending: false }),
        supabase.from('deal_objecten' as any).select('*'),
        supabase.from('deal_kandidaten' as any).select('*'),
        supabase.from('jaar_doelen' as any).select('*').order('jaar', { ascending: false }),
        supabase.from('referentie_objecten' as any).select('*').is('soft_deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('deal_referenties' as any).select('*'),
        supabase.from('object_referenties' as any).select('*'),
        supabase.from('object_pipeline' as any).select('*',{count:'exact'}).is('soft_deleted_at', null).order('created_at', { ascending: false }),
        supabase.from('pipelines' as any).select('*').eq('is_active', true).order('created_at', { ascending: true }),
        supabase.from('pipeline_stages' as any).select('*').eq('is_active', true).order('sort_order', { ascending: true }),
        supabase.from('contact_moments' as any).select('*',{count:'exact'}).order('moment_date', { ascending: false }).order('created_at', { ascending: false }).limit(2000),
      ]);

      if(aiAttentionSequence.current!==sequence)return;
      if (relRes.data) setRelaties(relRes.data.map(relatieFromDb));
      if (cpRes.data) setContactpersonen((cpRes.data as any[]).map(contactpersoonFromDb));
      if (objRes.data) setObjecten(objRes.data.map(objectFromDb));
      if (huurRes.data) setHuurders((huurRes.data as any[]).map(huurderFromDb));
      if (docRes.data) setDocumenten((docRes.data as any[]).map(documentFromDb));
      if (fotoRes.data) setFotos((fotoRes.data as any[]).map(fotoFromDb));
      if (metricsRes.data) {
        const map: Record<string, ObjectHuurMetrics> = {};
        (metricsRes.data as any[]).forEach(m => {
          const mm = huurMetricsFromDb(m);
          map[mm.objectId] = mm;
        });
        setHuurMetrics(map);
      }
      if (dealRes.data) setDeals(dealRes.data.map(dealFromDb));
      if (taakRes.data) setTaken(taakRes.data.map(taakFromDb));
      if (zpRes.data) setZoekprofielen(zpRes.data.map(zoekprofielFromDb));
      if (doRes.data) setDealObjecten((doRes.data as any[]).map(dealObjectFromDb));
      if (dkRes.data) setDealKandidaten((dkRes.data as any[]).map(dealKandidaatFromDb));
      if (jdRes.data) setJaarDoelen((jdRes.data as any[]).map(jaarDoelFromDb));
      if (refRes.data) setReferentieObjecten((refRes.data as any[]).map(referentieObjectFromDb));
      if (drefRes.data) setDealReferenties((drefRes.data as any[]).map(dealReferentieFromDb));
      if (objRefRes.data) setObjectReferenties((objRefRes.data as any[]).map(objectReferentieFromDb));
      if (pipeRes.data) setPipelineKandidaten((pipeRes.data as any[]).map(pipelineFromDb));
      if (pipeDefRes.data) setPipelines((pipeDefRes.data as any[]).map(pipelineDefFromDb));
      if (pipeStageRes.data) setPipelineStages((pipeStageRes.data as any[]).map(pipelineStageFromDb));
      if (cmRes.data) setContactMoments((cmRes.data as any[]).map(contactMomentFromDb));
      const proofs=[relRes,cpRes,objRes,dealRes,taakRes,zpRes,pipeRes,cmRes];
      const ids=proofs.map(r=>Array.isArray(r.data)?r.data.map((x:any)=>x.id as string):[]);
      if(proofs.every((r,i)=>!r.error&&r.count===ids[i].length&&Array.isArray(r.data)&&ids[i].every(id=>typeof id==='string'&&id.length>0)&&new Set(ids[i]).size===ids[i].length))setActionProof(ids);
      setAiAttentionSourceReady([relRes,cpRes,objRes,dealRes,taakRes,zpRes,pipeRes,cmRes].every(res=>!res.error&&Array.isArray(res.data)));
    } finally {
      if(aiAttentionSequence.current===sequence)setLoading(false);
    }
  }, [heeftToegang]);

  useEffect(() => {
    if (heeftToegang) refresh();
  }, [heeftToegang, refresh]);


  // -------- RELATIES --------
  const addRelatie = useCallback(async (r: Omit<Relatie, 'id'>) => {
    const { data, error } = await supabase.from('relaties').insert(relatieToDb(r) as any).select().single();
    throwIfError(error);
    const nieuw = relatieFromDb(data);
    setRelaties(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const updateRelatie = useCallback(async (id: string, r: Partial<Relatie>, expectedUpdatedAt?:string) => {
    let query=supabase.from('relaties').update(relatieToDb(r) as any).eq('id',id);
    if(expectedUpdatedAt)query=query.eq('updated_at',expectedUpdatedAt).is('soft_deleted_at',null);
    const { data, error } = await query.select().single();
    throwIfError(error);
    setRelaties(prev => prev.map(x => x.id === id ? relatieFromDb(data) : x));
  }, []);

  const deleteRelatie = useCallback(async (id: string) => {
    // Soft delete
    const { error } = await supabase.from('relaties').update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setRelaties(prev => prev.filter(x => x.id !== id));
    setDeals(prev => prev.filter(d => d.relatieId !== id));
  }, []);

  const bulkInsertRelaties = useCallback(async (rows: Partial<Relatie>[]) => {
    if (rows.length === 0) return { ok: 0, fout: 0 };
    const payload = rows.map(r => relatieToDb({
      leadStatus: 'actief', type: 'belegger', regio: [], assetClasses: [], ndaGetekend: false, ...r,
    }) as any);
    const { data, error } = await supabase.from('relaties').insert(payload).select();
    if (error) {
      console.error('Bulk insert mislukt:', error);
      throw new Error('Bulk import mislukt. Controleer de invoer.');
    }
    const nieuwe = (data ?? []).map(relatieFromDb);
    setRelaties(prev => [...nieuwe, ...prev]);

    // Maak bij een ingevulde naam ook één primaire contactpersoon aan.
    // Mocht dit mislukken, dan blijven de reeds opgeslagen Relaties bestaan;
    // het antwoord meldt dit expliciet, zodat niemand blind opnieuw importeert.
    const personen = nieuwe.filter(r => !!r.contactpersoon?.trim()).map(r =>
      contactpersoonToDb({
        relatieId:r.id,naam:r.contactpersoon.trim(),email:r.email||undefined,
        telefoon:r.telefoon||undefined,linkedinUrl:r.linkedinUrl,
        isPrimair:true,decisionMaker:false,voorkeurTaal:'nl',
      }) as any);
    let contactenFout=0;
    if(personen.length>0){
      const {data:created,error:contactsError}=await supabase
        .from('relatie_contactpersonen' as any).insert(personen).select();
      if(contactsError){
        contactenFout=personen.length;
        console.error('Contactpersonen bij bulkimport konden niet worden opgeslagen',contactsError.code);
      }else{
        setContactpersonen(prev=>[...(created??[]).map(contactpersoonFromDb),...prev]);
      }
    }
    return { ok: nieuwe.length, fout: rows.length - nieuwe.length, contactenFout };
  }, []);

  // -------- CONTACTPERSONEN --------
  const addContactpersoon = useCallback(async (c: Omit<RelatieContactpersoon, 'id'>) => {
    const { data, error } = await supabase.from('relatie_contactpersonen' as any).insert(contactpersoonToDb(c) as any).select().single();
    throwIfError(error);
    if (!data) throw new Error('Contactpersoon niet aangemaakt — geen data ontvangen van de database. Probeer opnieuw.');
    const nieuw = contactpersoonFromDb(data);
    setContactpersonen(prev => [...prev, nieuw]);
    return nieuw;
  }, []);

  const updateContactpersoon = useCallback(async (id: string, c: Partial<RelatieContactpersoon>) => {
    const { data, error } = await supabase.from('relatie_contactpersonen' as any).update(contactpersoonToDb(c) as any).eq('id', id).select().single();
    throwIfError(error);
    if (!data) throw new Error('Contactpersoon niet bijgewerkt — bewerking heeft geen rij geraakt. Mogelijk is de contactpersoon verwijderd of heb je geen rechten.');
    setContactpersonen(prev => prev.map(x => x.id === id ? contactpersoonFromDb(data) : x));
  }, []);

  const deleteContactpersoon = useCallback(async (id: string) => {
    const { error } = await supabase.from('relatie_contactpersonen' as any).delete().eq('id', id);
    if (error?.code === '23503' && [error.message, error.details].some(value => value?.includes('bezichtiging_contactpersonen'))) {
      throw new Error('Deze contactpersoon is gekoppeld aan een bezichtiging. De registratie blijft behouden om de bezichtigingshistorie te beschermen.');
    }
    throwIfError(error);
    setContactpersonen(prev => prev.filter(x => x.id !== id));
  }, []);

  // -------- OBJECTEN --------
  const addObject = useCallback(async (o: Omit<ObjectVastgoed, 'id'>) => {
    const { data, error } = await supabase.from('objecten').insert(objectToDb(o) as any).select().single();
    throwIfError(error);
    const nieuw = objectFromDb(data);
    setObjecten(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const updateObject = useCallback(async (id: string, o: GuardedObjectPatch) => {
    const current = objecten.find((x) => x.id === id);
    const payload: Partial<ObjectVastgoed> = guardObjectPatch({ ...o }, current, (field) => {
      const msg = `Waarschuwing: poging om ${String(field)} te wissen zonder expliciete leegmaakactie.`;
      console.warn(msg);
      toast.warning(msg);
    });
    // Auto-archief: bij status verkocht/ingetrokken automatisch archiveren
    if (o.status === 'verkocht' || o.status === 'ingetrokken' || o.status === 'afgevallen') {
      if (payload.isArchived === undefined) payload.isArchived = true;
      if (payload.archivedAt === undefined) payload.archivedAt = new Date().toISOString();
      if (payload.archivedReason === undefined) {
        payload.archivedReason = o.status === 'verkocht'
          ? 'Verkocht via Bito Vastgoed'
          : o.status === 'ingetrokken'
            ? 'Ingetrokken door eigenaar'
            : 'Afgevallen';
      }
    }
    const { data, error } = await supabase.from('objecten').update(objectToDb(payload) as any).eq('id', id).select().single();
    throwIfError(error);
    setObjecten(prev => prev.map(x => x.id === id ? objectFromDb(data) : x));
  }, [objecten]);

  const archiveObject = useCallback(async (id: string, reason?: string, note?: string) => {
    const { data, error } = await supabase.from('objecten').update({
      is_archived: true,
      archived_at: new Date().toISOString(),
      archived_reason: reason ?? 'Handmatig gearchiveerd',
      archived_note: note ?? null,
    } as any).eq('id', id).select().single();
    throwIfError(error);
    setObjecten(prev => prev.map(x => x.id === id ? objectFromDb(data) : x));
  }, []);

  const unarchiveObject = useCallback(async (id: string) => {
    const { data, error } = await supabase.from('objecten').update({
      is_archived: false,
      archived_at: null,
      archived_reason: null,
    } as any).eq('id', id).select().single();
    throwIfError(error);
    setObjecten(prev => prev.map(x => x.id === id ? objectFromDb(data) : x));
  }, []);


  const deleteObject = useCallback(async (id: string) => {
    // Verzamel storage-paden zodat we de bestanden ook opruimen
    const paths: string[] = [
      ...documenten.filter(d => d.objectId === id).map(d => d.storagePath),
      ...fotos.filter(f => f.objectId === id).map(f => f.storagePath),
    ];
    const { error } = await supabase.from('objecten').update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setObjecten(prev => prev.filter(x => x.id !== id));
    // Files opruimen (best effort — niet blocking)
    if (paths.length > 0) deleteBestanden(paths).catch(() => void 0);
  }, [documenten, fotos]);

  // -------- HUURDERS --------
  const addHuurder = useCallback(async (h: Omit<ObjectHuurder, 'id'>) => {
    const { data, error } = await supabase.from('object_huurders' as any).insert(huurderToDb(h) as any).select().single();
    throwIfError(error);
    const nieuw = huurderFromDb(data);
    setHuurders(prev => [...prev, nieuw]);
    refresh(); // herlaadt huur_metrics view
    return nieuw;
  }, [refresh]);

  const updateHuurder = useCallback(async (id: string, h: Partial<ObjectHuurder>) => {
    const { data, error } = await supabase.from('object_huurders' as any).update(huurderToDb(h) as any).eq('id', id).select().single();
    throwIfError(error);
    setHuurders(prev => prev.map(x => x.id === id ? huurderFromDb(data) : x));
    refresh();
  }, [refresh]);

  const deleteHuurder = useCallback(async (id: string) => {
    const { error } = await supabase.from('object_huurders' as any).delete().eq('id', id);
    throwIfError(error);
    setHuurders(prev => prev.filter(x => x.id !== id));
    refresh();
  }, [refresh]);

  // -------- DOCUMENTEN --------
  const addDocument = useCallback(async (d: Omit<ObjectDocument, 'id' | 'createdAt'>) => {
    const payload = cleanPayload({
      object_id: d.objectId,
      documenttype: d.documenttype,
      bestandsnaam: d.bestandsnaam,
      storage_path: d.storagePath,
      bestandsgrootte_bytes: d.bestandsgrootteBytes ?? null,
      mime_type: d.mimeType ?? null,
      vertrouwelijk: d.vertrouwelijk,
      notities: d.notities ?? null,
      geupload_door: d.geuploadDoor ?? null,
    });
    const { data, error } = await supabase.from('object_documenten' as any).insert(payload as any).select().single();
    throwIfError(error);
    const nieuw = documentFromDb(data);
    setDocumenten(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const deleteDocument = useCallback(async (id: string) => {
    const doc = documenten.find(d => d.id === id);
    const { error } = await supabase.from('object_documenten' as any).delete().eq('id', id);
    throwIfError(error);
    setDocumenten(prev => prev.filter(x => x.id !== id));
    if (doc?.storagePath) deleteBestanden([doc.storagePath]).catch(() => void 0);
  }, [documenten]);

  // -------- FOTO'S --------
  const addFoto = useCallback(async (f: Omit<ObjectFoto, 'id'>) => {
    const payload = cleanPayload({
      object_id: f.objectId,
      storage_path: f.storagePath,
      bijschrift: f.bijschrift ?? null,
      is_hoofdfoto: f.isHoofdfoto,
      volgorde: f.volgorde,
      bestandsgrootte_bytes: f.bestandsgrootteBytes ?? null,
    });
    const { data, error } = await supabase.from('object_fotos' as any).insert(payload as any).select().single();
    throwIfError(error);
    const nieuw = fotoFromDb(data);
    setFotos(prev => [...prev, nieuw]);
    return nieuw;
  }, []);

  const updateFoto = useCallback(async (id: string, f: Partial<ObjectFoto>) => {
    const payload = cleanPayload({
      bijschrift: f.bijschrift !== undefined ? (f.bijschrift || null) : undefined,
      is_hoofdfoto: f.isHoofdfoto,
      volgorde: f.volgorde,
      focus_x: f.focusX !== undefined ? clampFocus(f.focusX) : undefined,
      focus_y: f.focusY !== undefined ? clampFocus(f.focusY) : undefined,
    });
    const { data, error } = await supabase.from('object_fotos' as any).update(payload as any).eq('id', id).select().single();
    throwIfError(error);
    setFotos(prev => prev.map(x => x.id === id ? fotoFromDb(data) : x));
  }, []);

  const deleteFoto = useCallback(async (id: string) => {
    const foto = fotos.find(f => f.id === id);
    const { error } = await supabase.from('object_fotos' as any).delete().eq('id', id);
    throwIfError(error);
    setFotos(prev => prev.filter(x => x.id !== id));
    if (foto?.storagePath) deleteBestanden([foto.storagePath]).catch(() => void 0);
  }, [fotos]);

  const setHoofdfoto = useCallback(async (objectId: string, fotoId: string) => {
    // Alleen één hoofdfoto per object — eerst allen op false zetten
    const { error: e1 } = await supabase.from('object_fotos' as any).update({ is_hoofdfoto: false } as any).eq('object_id', objectId);
    throwIfError(e1);
    const { error: e2 } = await supabase.from('object_fotos' as any).update({ is_hoofdfoto: true } as any).eq('id', fotoId);
    throwIfError(e2);
    setFotos(prev => prev.map(f =>
      f.objectId === objectId ? { ...f, isHoofdfoto: f.id === fotoId } : f
    ));
  }, []);

  // -------- DEALS --------
  const addDeal = useCallback(async (d: Omit<Deal, 'id'>) => {
    const { data, error } = await supabase.from('deals').insert(dealToDb(d) as any).select().single();
    throwIfError(error);
    const nieuw = dealFromDb(data);
    setDeals(prev => [nieuw, ...prev]);
    if (nieuw.objectId) {
      await supabase.from('deal_objecten' as any).insert({ deal_id: nieuw.id, object_id: nieuw.objectId, is_primair: true } as any);
    }
    if (nieuw.relatieId) {
      await supabase.from('deal_kandidaten' as any).insert({ deal_id: nieuw.id, relatie_id: nieuw.relatieId, status: 'geinteresseerd' } as any);
    }
    await refresh();
    return nieuw;
  }, [refresh]);

  const updateDeal = useCallback(async (id: string, d: Partial<Deal>) => {
    const payload: Partial<Deal> = { ...d };
    const huidig = deals.find(x => x.id === id);
    if (d.fase === 'afgerond') {
      // Bij succesvol afgerond: zet closedAt indien nog leeg, default archief-reden = "Succesvol afgerond".
      if (payload.closedAt === undefined && !huidig?.closedAt) {
        payload.closedAt = new Date().toISOString();
      }
      if (payload.isArchived === undefined) payload.isArchived = true;
      if (payload.archivedAt === undefined) payload.archivedAt = new Date().toISOString();
      if (payload.archivedReason === undefined) {
        payload.archivedReason = 'Succesvol afgerond';
      }
    } else if (d.fase === 'afgevallen') {
      // Afgevallen: archief defaults, maar NOOIT closedAt zetten en bestaande wissen.
      if (payload.isArchived === undefined) payload.isArchived = true;
      if (payload.archivedAt === undefined) payload.archivedAt = new Date().toISOString();
      if (payload.archivedReason === undefined) {
        payload.archivedReason = 'Afgevallen';
      }
      if (huidig?.closedAt) payload.closedAt = null as any;
    } else if (d.fase !== undefined && huidig?.closedAt) {
      // Teruggezet naar actieve fase: closedAt wissen zodat hij niet meer in YTD telt.
      payload.closedAt = null as any;
    }
    const { data, error } = await supabase.from('deals').update(dealToDb(payload) as any).eq('id', id).select().single();
    throwIfError(error);
    setDeals(prev => prev.map(x => x.id === id ? dealFromDb(data) : x));
  }, [deals]);

  const archiveDeal = useCallback(async (id: string, reason?: string, note?: string) => {
    const huidig = deals.find(x => x.id === id);
    const update: any = {
      is_archived: true,
      archived_at: new Date().toISOString(),
      archived_reason: reason ?? 'Handmatig gearchiveerd',
      archived_note: note ?? null,
    };
    // Bij archief met reden "Succesvol afgerond": ook closedAt zetten als die nog leeg is.
    if (reason === 'Succesvol afgerond' && !huidig?.closedAt) {
      update.closed_at = new Date().toISOString();
    }
    const { data, error } = await supabase.from('deals').update(update).eq('id', id).select().single();
    throwIfError(error);
    setDeals(prev => prev.map(x => x.id === id ? dealFromDb(data) : x));
  }, [deals]);

  const unarchiveDeal = useCallback(async (id: string) => {
    const { data, error } = await supabase.from('deals').update({
      is_archived: false,
      archived_at: null,
      archived_reason: null,
    } as any).eq('id', id).select().single();
    throwIfError(error);
    setDeals(prev => prev.map(x => x.id === id ? dealFromDb(data) : x));
  }, []);


  const deleteDeal = useCallback(async (id: string) => {
    const { error } = await supabase.from('deals').update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setDeals(prev => prev.filter(x => x.id !== id));
    setDealObjecten(prev => prev.filter(x => x.dealId !== id));
    setDealKandidaten(prev => prev.filter(x => x.dealId !== id));
  }, []);

  // -------- TAKEN --------
  const addTaak = useCallback(async (t: Omit<Taak, 'id'>) => {
    const { data, error } = await supabase.from('taken').insert(taakToDb(t) as any).select().single();
    throwIfError(error);
    const nieuw = taakFromDb(data);
    setTaken(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const updateTaak = useCallback(async (id: string, t: Partial<Taak>) => {
    const { data, error } = await supabase.from('taken').update(taakToDb(t) as any).eq('id', id).select().single();
    throwIfError(error);
    setTaken(prev => prev.map(x => x.id === id ? taakFromDb(data) : x));
  }, []);

  const deleteTaak = useCallback(async (id: string) => {
    const { error } = await supabase.from('taken').update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setTaken(prev => prev.filter(x => x.id !== id));
  }, []);

  // -------- ZOEKPROFIELEN --------
  const addZoekprofiel = useCallback(async (z: Omit<Zoekprofiel, 'id'>) => {
    const { data, error } = await supabase.from('zoekprofielen').insert(zoekprofielToDb(z) as any).select().single();
    throwIfError(error);
    const nieuw = zoekprofielFromDb(data);
    setZoekprofielen(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const updateZoekprofiel = useCallback(async (id: string, z: Partial<Zoekprofiel>) => {
    const { data, error } = await supabase.from('zoekprofielen').update(zoekprofielToDb(z) as any).eq('id', id).select().single();
    throwIfError(error);
    setZoekprofielen(prev => prev.map(x => x.id === id ? zoekprofielFromDb(data) : x));
  }, []);

  const deleteZoekprofiel = useCallback(async (id: string) => {
    const { error } = await supabase.from('zoekprofielen').delete().eq('id', id);
    throwIfError(error);
    setZoekprofielen(prev => prev.filter(x => x.id !== id));
  }, []);

  // -------- DEAL-KOPPELINGEN --------
  const addDealObject = useCallback(async (dealId: string, objectId: string, isPrimair = false) => {
    const { data, error } = await supabase.from('deal_objecten' as any)
      .insert({ deal_id: dealId, object_id: objectId, is_primair: isPrimair } as any)
      .select().single();
    throwIfError(error);
    setDealObjecten(prev => [...prev, dealObjectFromDb(data)]);
  }, []);

  const removeDealObject = useCallback(async (id: string) => {
    const { error } = await supabase.from('deal_objecten' as any).delete().eq('id', id);
    throwIfError(error);
    setDealObjecten(prev => prev.filter(x => x.id !== id));
  }, []);

  const setPrimairDealObject = useCallback(async (dealId: string, koppelingId: string) => {
    const { error: e1 } = await supabase.from('deal_objecten' as any).update({ is_primair: false } as any).eq('deal_id', dealId);
    throwIfError(e1);
    const { error: e2 } = await supabase.from('deal_objecten' as any).update({ is_primair: true } as any).eq('id', koppelingId);
    throwIfError(e2);
    const koppeling = dealObjecten.find(x => x.id === koppelingId);
    if (koppeling) {
      await supabase.from('deals').update({ object_id: koppeling.objectId }).eq('id', dealId);
    }
    await refresh();
  }, [dealObjecten, refresh]);

  const addDealKandidaat = useCallback(async (dealId: string, relatieId: string, status: KandidaatStatus = 'geinteresseerd') => {
    const { data, error } = await supabase.from('deal_kandidaten' as any)
      .insert({ deal_id: dealId, relatie_id: relatieId, status } as any)
      .select().single();
    throwIfError(error);
    setDealKandidaten(prev => [...prev, dealKandidaatFromDb(data)]);
  }, []);

  const updateDealKandidaat = useCallback(async (id: string, patch: { status?: KandidaatStatus; notities?: string }) => {
    const { data, error } = await supabase.from('deal_kandidaten' as any)
      .update(cleanPayload(patch) as any).eq('id', id).select().single();
    throwIfError(error);
    setDealKandidaten(prev => prev.map(x => x.id === id ? dealKandidaatFromDb(data) : x));
  }, []);

  const removeDealKandidaat = useCallback(async (id: string) => {
    const { error } = await supabase.from('deal_kandidaten' as any).delete().eq('id', id);
    throwIfError(error);
    setDealKandidaten(prev => prev.filter(x => x.id !== id));
  }, []);

  // -------- PIPELINE (object × relatie) --------
  // `object_pipeline` heeft UNIQUE (object_id, relatie_id) en verwijdert soft.
  // Daarom eerst een soft-deleted rij reactiveren, anders pas invoegen.
  const addPipelineKandidaat = useCallback(async (input: Omit<PipelineKandidaat, 'id' | 'createdAt' | 'updatedAt'>) => {
    const payload = pipelineToDb(input) as Record<string, unknown>;

    const { rij } = await voerKandidaatToevoegingUit<PipelineKandidaat | null>({
      vindBestaande: async () => {
        const { data, error } = await supabase.from('object_pipeline' as any)
          .select('id, soft_deleted_at')
          .eq('object_id', input.objectId)
          .eq('relatie_id', input.relatieId)
          .limit(1)
          .maybeSingle();
        throwIfError(error);
        return (data as any) ?? null;
      },
      reactiveer: async (id: string) => {
        const { data, error } = await supabase.from('object_pipeline' as any)
          .update(bouwReactivatiePayload(payload) as any)
          .eq('id', id).select().single();
        throwIfError(error);
        return data ? pipelineFromDb(data) : null;
      },
      insert: async () => {
        const { data, error } = await supabase.from('object_pipeline' as any)
          .insert(payload as any).select().single();
        throwIfError(error);
        return data ? pipelineFromDb(data) : null;
      },
    });

    if (!rij) return null;
    setPipelineKandidaten(prev => mergeKandidaatInState(prev, rij));
    return rij;
  }, []);


  const updatePipelineKandidaat = useCallback(async (id: string, patch: Partial<PipelineKandidaat>) => {
    if (patch.pipelineFase === 'afgevallen') {
      // Never silently withdraw an accepted buyer from an existing transaction.
      const current=await supabase.from('object_pipeline' as any)
        .select('object_id,relatie_id,pipeline_fase').eq('id',id).single();
      throwIfError(current.error);
      const row=current.data as unknown as {object_id:string;relatie_id:string;pipeline_fase:string}|null;
      if(!row)throw new Error('Kandidaat niet gevonden.');
      if(['koopovereenkomst_getekend','transport_closing','afgerond'].includes(row.pipeline_fase))
        throw new Error('Definitieve transactiefase: behandel de afwijzing in het transactiedossier.');
      const accepted=await supabase.from('biedingen').select('id')
        .eq('object_id',row.object_id).eq('relatie_id',row.relatie_id).eq('status','geaccepteerd').limit(1);
      throwIfError(accepted.error);
      if(accepted.data?.length)
        throw new Error('Deze koper heeft een geaccepteerd bod. Behandel de beëindiging eerst in het transactiedossier.');
    }
    const { data, error } = await supabase.from('object_pipeline' as any)
      .update(pipelineToDb(patch) as any).eq('id', id).select().single();
    throwIfError(error);
    if (!data) return;
    const updated = pipelineFromDb(data);
    setPipelineKandidaten(prev => prev.map(x => x.id === id ? updated : x));

    // A candidate withdrawal may roll back only the pre-exclusive sales stage.
    // Read the other candidates and the object from the database, not stale UI state.
    if (patch.pipelineFase === 'afgevallen') {
      try {
        const { KANDIDAAT_NAAR_OBJECT_STAGE } = await import('@/data/mock-data');
        const { candidateFallbackStage } = await import('@/lib/lifecycle/trajectory');
        const [objectResult,candidatesResult,bidsResult] = await Promise.all([
          supabase.from('objecten').select('id,status,is_archived,soft_deleted_at,pipeline_id,pipeline_stage_id,pipeline_stage_locked,pipeline_updated_at').eq('id',updated.objectId).single(),
          supabase.from('object_pipeline' as any).select('pipeline_fase').eq('object_id',updated.objectId).is('soft_deleted_at',null).not('pipeline_fase','in','(afgevallen,afgerond)'),
          supabase.from('biedingen').select('id').eq('object_id',updated.objectId).eq('status','geaccepteerd').limit(1),
        ]);
        throwIfError(objectResult.error || candidatesResult.error || bidsResult.error);
        const live = objectResult.data;
        if (!live || live.status !== 'beschikbaar' || live.is_archived || live.soft_deleted_at ||
          live.pipeline_stage_locked || bidsResult.data?.length || !live.pipeline_stage_id) return;
        const stages = pipelineStages.filter(stage=>stage.pipelineId===live.pipeline_id);
        const slugs=(candidatesResult.data as unknown as {pipeline_fase:PipelineKandidaat['pipelineFase']}[] ?? [])
          .map(row=>KANDIDAAT_NAAR_OBJECT_STAGE[row.pipeline_fase] ?? 'onbekend');
        const target=candidateFallbackStage(stages,live.pipeline_stage_id,slugs);
        if(!target)return;
        // Compare-and-set prevents overwriting concurrent stage changes/locks.
        const now=new Date().toISOString();
        let query=supabase.from('objecten').update({
          pipeline_stage_id:target.id,pipeline_updated_at:now,
        }).eq('id',updated.objectId).eq('pipeline_stage_id',live.pipeline_stage_id)
          .eq('pipeline_stage_locked',false).eq('status','beschikbaar').eq('is_archived',false).is('soft_deleted_at',null);
        query=live.pipeline_updated_at
          ?query.eq('pipeline_updated_at',live.pipeline_updated_at)
          :query.is('pipeline_updated_at',null);
        const result=await query.select('id').maybeSingle();
        throwIfError(result.error);
        if(result.data)setObjecten(prev=>prev.map(x=>x.id===updated.objectId
          ?{...x,pipelineStageId:target.id,pipelineUpdatedAt:now}:x));
      } catch(e) {
        console.warn('Herberekening objectfase mislukt:',e);
        toast.warning('Kandidaat afgewezen; controleer de trajectfase van het object.');
      } finally {
        // Existing DB trigger cancels the exact candidate's canonical next-action task.
        // Reload so the task list and object phase show the authoritative state.
        await refresh();
      }
      return;
    }

    // -- AUTOMATION: kandidaat kan het Object vooruit helpen, nooit afsluiten --
    if (patch.pipelineFase) {
      try {
        if (updated.pipelineFase === 'afgevallen' || updated.pipelineFase === 'afgerond') return;

        const { KANDIDAAT_NAAR_OBJECT_STAGE } = await import('@/data/mock-data');
        const targetSlug = KANDIDAAT_NAAR_OBJECT_STAGE[updated.pipelineFase];
        const obj = objecten.find(o => o.id === updated.objectId);
        if (!targetSlug || !obj) return;

        // Lees live DB-state: event-driven transitions zoals Preferred bidder
        // mogen nooit door een stale clientstate worden teruggezet.
        const { data: liveObject, error: liveError } = await supabase.from('objecten')
          .select('pipeline_id, pipeline_stage_id, pipeline_stage_locked')
          .eq('id', updated.objectId)
          .single();
        if (liveError || !liveObject || (liveObject as any).pipeline_stage_locked) return;

        const defaultPipeline = pipelines.find(p => p.entityType === 'object' && p.isDefault) ?? pipelines.find(p => p.entityType === 'object');
        const pipelineIdForLookup = (liveObject as any).pipeline_id ?? obj.pipelineId ?? defaultPipeline?.id;
        if (!pipelineIdForLookup) return;

        const targetStage = pipelineStages.find(s => s.slug === targetSlug && s.pipelineId === pipelineIdForLookup);
        const huidig = pipelineStages.find(s => s.id === (liveObject as any).pipeline_stage_id);
        if (!targetStage) return;
        if (huidig && targetStage.sortOrder <= huidig.sortOrder) return;

        const now = new Date().toISOString();
        const { error: e2 } = await supabase.from('objecten').update({
          pipeline_stage_id: targetStage.id,
          pipeline_id: targetStage.pipelineId,
          pipeline_updated_at: now,
        }).eq('id', obj.id);
        if (!e2) {
          setObjecten(prev => prev.map(x => x.id === obj.id
            ? { ...x, pipelineStageId: targetStage.id, pipelineId: targetStage.pipelineId, pipelineUpdatedAt: now }
            : x));
        }
      } catch (e) {
        console.warn('Object pipeline-automation overgeslagen:', e);
      }
    }
  }, [objecten, pipelineStages, pipelines, refresh]);


  const removePipelineKandidaat = useCallback(async (id: string) => {
    const { error } = await supabase.from('object_pipeline' as any)
      .update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setPipelineKandidaten(prev => prev.filter(x => x.id !== id));
  }, []);

  const upsertJaarDoel = useCallback(async (doel: Omit<JaarDoel, 'id'>) => {
    const { data, error } = await supabase
      .from('jaar_doelen' as any)
      .upsert(jaarDoelToDb(doel) as any, { onConflict: 'jaar' })
      .select().single();
    throwIfError(error);
    const nieuw = jaarDoelFromDb(data);
    setJaarDoelen(prev => {
      const zonder = prev.filter(x => x.jaar !== nieuw.jaar);
      return [nieuw, ...zonder].sort((a, b) => b.jaar - a.jaar);
    });
    return nieuw;
  }, []);

  const deleteJaarDoel = useCallback(async (id: string) => {
    const { error } = await supabase.from('jaar_doelen' as any).delete().eq('id', id);
    throwIfError(error);
    setJaarDoelen(prev => prev.filter(x => x.id !== id));
  }, []);

  // -------- REFERENTIE-OBJECTEN --------
  const addReferentieObject = useCallback(async (r: Omit<ReferentieObject, 'id' | 'prijsPerM2'>) => {
    const { data, error } = await supabase.from('referentie_objecten' as any)
      .insert(referentieObjectToDb(r) as any).select().single();
    throwIfError(error);
    const nieuw = referentieObjectFromDb(data);
    setReferentieObjecten(prev => [nieuw, ...prev]);
    return nieuw;
  }, []);

  const updateReferentieObject = useCallback(async (id: string, r: Partial<ReferentieObject>) => {
    const { data, error } = await supabase.from('referentie_objecten' as any)
      .update(referentieObjectToDb(r) as any).eq('id', id).select().single();
    throwIfError(error);
    setReferentieObjecten(prev => prev.map(x => x.id === id ? referentieObjectFromDb(data) : x));
  }, []);

  const deleteReferentieObject = useCallback(async (id: string) => {
    // Soft delete — ON DELETE CASCADE op deal_referenties zou anders losse koppelingen wegvegen.
    const { error } = await supabase.from('referentie_objecten' as any)
      .update({ soft_deleted_at: new Date().toISOString() } as any).eq('id', id);
    throwIfError(error);
    setReferentieObjecten(prev => prev.filter(x => x.id !== id));
  }, []);

  const koppelReferentieAanDeal = useCallback(async (dealId: string, referentieObjectId: string) => {
    const { data, error } = await supabase.from('deal_referenties' as any)
      .insert({ deal_id: dealId, referentie_object_id: referentieObjectId } as any)
      .select().single();
    throwIfError(error);
    setDealReferenties(prev => [...prev, dealReferentieFromDb(data)]);
  }, []);

  const ontkoppelReferentieVanDeal = useCallback(async (koppelingId: string) => {
    const { error } = await supabase.from('deal_referenties' as any).delete().eq('id', koppelingId);
    throwIfError(error);
    setDealReferenties(prev => prev.filter(x => x.id !== koppelingId));
  }, []);

  // -------- OBJECT-REFERENTIES --------
  const getReferentiesVoorObject = useCallback((objectId: string): ReferentieObject[] => {
    const refIds = objectReferenties
      .filter(or => or.objectId === objectId)
      .map(or => or.referentieObjectId);
    return referentieObjecten.filter(r => refIds.includes(r.id));
  }, [objectReferenties, referentieObjecten]);

  const koppelReferentieAanObject = useCallback(async (objectId: string, referentieObjectId: string) => {
    const { data, error } = await supabase.from('object_referenties' as any)
      .insert({ object_id: objectId, referentie_object_id: referentieObjectId } as any)
      .select().single();
    throwIfError(error);
    if (!data) throw new Error('Koppeling niet aangemaakt');
    setObjectReferenties(prev => [...prev, objectReferentieFromDb(data)]);
  }, []);

  const ontkoppelReferentieVanObject = useCallback(async (koppelingId: string) => {
    const { error } = await supabase.from('object_referenties' as any).delete().eq('id', koppelingId);
    throwIfError(error);
    setObjectReferenties(prev => prev.filter(x => x.id !== koppelingId));
  }, []);

  // -------- RPC: refnummer generator --------
  const genereerRefnummer = useCallback(async (): Promise<string> => {
    const { data, error } = await supabase.rpc('generate_refnummer' as any);
    if (error) {
      console.error('generate_refnummer RPC mislukt:', error);
      // Fallback client-side
      const jaar = new Date().getFullYear();
      return `BITO-${jaar}-${Date.now().toString().slice(-4)}`;
    }
    return (data as string) ?? `BITO-${new Date().getFullYear()}-001`;
  }, []);

  // -------- OBJECT PIPELINE (Pipedrive-stijl) --------
  const setObjectPipelineStage = useCallback(async (
    objectId: string,
    stageId: string,
    opts: { manual?: boolean } = {},
  ) => {
    const obj = objecten.find(o => o.id === objectId);
    if (!obj) throw new Error('Object niet gevonden');

    // Automatische voortgang mag handmatige lock niet overschrijven
    if (!opts.manual && obj.pipelineStageLocked) return;

    const stage = pipelineStages.find(s => s.id === stageId);
    if (!stage) throw new Error('Pipeline-fase niet gevonden');

    const patch: any = {
      pipeline_stage_id: stageId,
      pipeline_id: stage.pipelineId,
      pipeline_updated_at: new Date().toISOString(),
    };
    if (opts.manual) patch.pipeline_stage_locked = true;

    const { data, error } = await supabase.from('objecten')
      .update(patch).eq('id', objectId).select().single();
    throwIfError(error);
    setObjecten(prev => prev.map(x => x.id === objectId ? objectFromDb(data) : x));
  }, [objecten, pipelineStages]);

  // ============= Contactmomenten =============
  const addContactMoment = useCallback(async (c: Omit<ContactMoment, 'id' | 'createdAt' | 'updatedAt' | 'isSystem'>) => {
    const { data, error } = await supabase
      .from('contact_moments' as any)
      .insert(contactMomentToDb({ ...c, isSystem: false }) as any)
      .select().single();
    throwIfError(error);
    const cm = contactMomentFromDb(data);
    setContactMoments(prev => [cm, ...prev]);
    return cm;
  }, []);

  const updateContactMoment = useCallback(async (id: string, c: Partial<ContactMoment>) => {
    const { data, error } = await supabase
      .from('contact_moments' as any)
      .update(contactMomentToDb(c) as any)
      .eq('id', id).select().single();
    throwIfError(error);
    const cm = contactMomentFromDb(data);
    setContactMoments(prev => prev.map(x => x.id === id ? cm : x));
  }, []);

  const deleteContactMoment = useCallback(async (id: string) => {
    const { error } = await supabase.from('contact_moments' as any).delete().eq('id', id);
    throwIfError(error);
    setContactMoments(prev => prev.filter(x => x.id !== id));
  }, []);

  const getContactMomentsFor = useCallback((filter: { relatieId?: string; objectId?: string; dealId?: string; acquisitieTargetId?: string; offMarketSignaalId?: string }) => {
    return contactMoments.filter(cm =>
      (filter.relatieId && cm.relatieId === filter.relatieId) ||
      (filter.objectId && cm.objectId === filter.objectId) ||
      (filter.dealId && cm.dealId === filter.dealId) ||
      (filter.acquisitieTargetId && cm.acquisitieTargetId === filter.acquisitieTargetId) ||
      (filter.offMarketSignaalId && cm.offMarketSignaalId === filter.offMarketSignaalId)
    );
  }, [contactMoments]);

  const store: DataStore = {
    relaties, contactpersonen, objecten, huurders, documenten, fotos, huurMetrics,
    deals, taken, zoekprofielen, dealObjecten, dealKandidaten, jaarDoelen, loading, aiAttentionSourceReady:heeftToegang&&aiAttentionSourceReady, dashboardActionSourceReady:heeftToegang&&aiAttentionSourceReady&&!!actionProof&&[relaties,contactpersonen,objecten,deals,taken,zoekprofielen,pipelineKandidaten,contactMoments].every((rows,i)=>rows.length===actionProof[i].length&&new Set(rows.map(r=>r.id)).size===rows.length&&rows.every(r=>actionProof[i].includes(r.id))), refresh,

    contactMoments, addContactMoment, updateContactMoment, deleteContactMoment, getContactMomentsFor,


    addRelatie, updateRelatie, deleteRelatie, bulkInsertRelaties,
    addContactpersoon, updateContactpersoon, deleteContactpersoon,
    getContactpersonenVoorRelatie: (rid) => contactpersonen.filter(c => c.relatieId === rid),

    addObject, updateObject, deleteObject, archiveObject, unarchiveObject,
    addHuurder, updateHuurder, deleteHuurder,
    getHuurdersVoorObject: (oid) => huurders.filter(h => h.objectId === oid),
    getHuurMetrics: (oid) => huurMetrics[oid],

    addDocument, deleteDocument,
    getDocumentenVoorObject: (oid) => documenten.filter(d => d.objectId === oid),

    addFoto, updateFoto, deleteFoto, setHoofdfoto,
    getFotosVoorObject: (oid) => fotos.filter(f => f.objectId === oid).sort((a, b) => a.volgorde - b.volgorde),

    addDeal, updateDeal, deleteDeal, archiveDeal, unarchiveDeal,
    addTaak, updateTaak, deleteTaak,
    addZoekprofiel, updateZoekprofiel, deleteZoekprofiel,

    addDealObject, removeDealObject, setPrimairDealObject,
    getObjectenVoorDeal: (dealId) => dealObjecten.filter(x => x.dealId === dealId),

    addDealKandidaat, updateDealKandidaat, removeDealKandidaat,
    getKandidatenVoorDeal: (dealId) => dealKandidaten.filter(x => x.dealId === dealId),

    pipelineKandidaten,
    addPipelineKandidaat, updatePipelineKandidaat, removePipelineKandidaat,
    getPipelineVoorObject: (objectId) => pipelineKandidaten.filter(x => x.objectId === objectId),
    getPipelineVoorRelatie: (relatieId) => pipelineKandidaten.filter(x => x.relatieId === relatieId),

    pipelines, pipelineStages,
    getDefaultObjectPipeline: () => pipelines.find(p => p.entityType === 'object' && p.isDefault) ?? pipelines.find(p => p.entityType === 'object'),
    getStagesVoorPipeline: (pipelineId: string) =>
      pipelineStages.filter(s => s.pipelineId === pipelineId).sort((a, b) => a.sortOrder - b.sortOrder),
    setObjectPipelineStage,

    upsertJaarDoel, deleteJaarDoel,
    getJaarDoel: (jaar) => jaarDoelen.find(j => j.jaar === jaar),

    referentieObjecten, dealReferenties, objectReferenties,
    addReferentieObject, updateReferentieObject, deleteReferentieObject,
    koppelReferentieAanDeal, ontkoppelReferentieVanDeal,
    getReferentiesVoorDeal: (dealId) => {
      const ids = new Set(dealReferenties.filter(x => x.dealId === dealId).map(x => x.referentieObjectId));
      return referentieObjecten.filter(r => ids.has(r.id));
    },
    getReferentiesVoorObject,
    koppelReferentieAanObject,
    ontkoppelReferentieVanObject,

    genereerRefnummer,

    getRelatieById: (id) => relaties.find(r => r.id === id),
    getObjectById: (id) => objecten.find(o => o.id === id),
    getDealById: (id) => deals.find(d => d.id === id),
    getDealsByRelatie: (rid) => {
      const directIds = new Set(deals.filter(d => d.relatieId === rid).map(d => d.id));
      dealKandidaten.filter(k => k.relatieId === rid).forEach(k => directIds.add(k.dealId));
      return deals.filter(d => directIds.has(d.id));
    },
    getDealsByObject: (oid) => {
      const ids = new Set(deals.filter(d => d.objectId === oid).map(d => d.id));
      dealObjecten.filter(k => k.objectId === oid).forEach(k => ids.add(k.dealId));
      return deals.filter(d => ids.has(d.id));
    },
    getTakenByRelatie: (rid) => taken.filter(t => t.relatieId === rid),
    getTakenByDeal: (did) => taken.filter(t => t.dealId === did),
    getTakenByObject: (oid) => taken.filter(t => t.objectId === oid),
    getZoekprofielenByRelatie: (rid) => zoekprofielen.filter(z => z.relatieId === rid),
  };

  return <DataStoreContext.Provider value={store}>{children}</DataStoreContext.Provider>;
}

export function useDataStore() {
  const ctx = useContext(DataStoreContext);
  if (!ctx) throw new Error('useDataStore must be used within DataStoreProvider');
  return ctx;
}
