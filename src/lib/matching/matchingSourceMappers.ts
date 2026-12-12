// V84.3E matching-only projections: expressions extracted from pinned web
// useDataStore.tsx. Do not silently substitute new policy/defaults.
import type {ObjectCandidateReadInput} from './objectCandidateReadModel.js';
import type {CrmRelatieInput,CrmMandaatInput} from './rolMandaatAdapter.js';
import {leesCommercieleRollen} from '../relaties/commercieleRollen.js';
import {leesPartijprofiel} from '../relaties/partijprofiel.js';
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
export const objectFromDb = (o:any):ObjectCandidateReadInput['object'] => ({
  id: o.id,
  type: o.type_vastgoed,
  propertyTypeId: o.property_type_id ?? undefined,
  propertySubtypeIds: o.property_subtype_ids ?? [],
  dealTypeIds: o.deal_type_ids ?? [],
  status: mapDbObjectStatusNaarApp(o.status),
  isArchived: !!o.is_archived,
  softDeletedAt: o.soft_deleted_at ?? undefined,
  isPortefeuille: !!o.is_portefeuille,
  vraagprijs: o.vraagprijs ?? undefined,
  huurinkomsten: o.huurinkomsten ?? undefined,
  brutoAanvangsrendement: o.bruto_aanvangsrendement != null ? Number(o.bruto_aanvangsrendement) : undefined,
  nettoAanvangsrendement: o.netto_aanvangsrendement != null ? Number(o.netto_aanvangsrendement) : undefined,
  leegstandPct: o.leegstand_pct != null ? Number(o.leegstand_pct) : undefined,
  transformatiePotentie: !!o.transformatiepotentie,
  eigenaarRelatieId: (o as any).eigenaar_relatie_id ?? undefined,
  verkoperRelatieId: (o as any).verkoper_relatie_id ?? undefined,
  aanbiederRelatieId: (o as any).aanbieder_relatie_id ?? undefined,
  verkoperNaam: o.verkoper_naam ?? undefined,
  verkoperEmail: o.verkoper_email ?? undefined,
  contactNaam: o.contact_naam ?? undefined,
  contactEmail: o.contact_email ?? undefined,
  plaats: o.plaats ?? '',
  provincie: o.provincie ?? '',
  geoLat: o.geo_lat != null ? Number(o.geo_lat) : undefined,
  geoLon: o.geo_lon != null ? Number(o.geo_lon) : undefined,
  geoBron: o.geo_bron ?? undefined,
});

export const relatieFromDb = (r:any):CrmRelatieInput => ({
  id: r.id,
  bedrijfsnaam: r.bedrijfsnaam ?? '',
  contactpersoon: r.contactpersoon ?? '',
  type: r.type_partij ?? 'belegger',
  commercialRoles: leesCommercieleRollen(r.commercial_roles),
  partijprofiel: leesPartijprofiel(r.partijprofiel),
  email: r.email ?? '',
  regio: r.regio ?? [],
  assetClasses: r.asset_classes ?? [],
  propertyTypeIds: r.property_type_ids ?? [],
  propertySubtypeIds: r.property_subtype_ids ?? [],
  dealTypeIds: r.deal_type_ids ?? [],
  budgetMin: r.budget_min ?? undefined,
  budgetMax: r.budget_max ?? undefined,
  rendementsdoelToelichting: r.rendementsdoel_toelichting ?? undefined,
  zoekGemeenten: r.zoek_gemeenten ?? [],
  zoekPlaatsen: r.zoek_plaatsen ?? [],
  zoekRadiusCentrum: r.zoek_radius_centrum ?? undefined,
  zoekRadiusWaarde: r.zoek_radius_waarde != null ? Number(r.zoek_radius_waarde) : undefined,
  zoekRadiusEenheid: r.zoek_radius_eenheid ?? undefined,
  zoekRadiusLat: r.zoek_radius_lat != null ? Number(r.zoek_radius_lat) : undefined,
  zoekRadiusLon: r.zoek_radius_lon != null ? Number(r.zoek_radius_lon) : undefined,
  zoekRadiusBron: r.zoek_radius_bron ?? undefined,
  gewensteSituatie: r.gewenste_situatie ?? [],
  uitsluitingen: r.uitsluitingen ?? undefined,
  hardeAankoopvoorwaarden: (r as any).harde_aankoopvoorwaarden ?? undefined,
  aankoopvoorkeuren: (r as any).aankoopvoorkeuren ?? undefined,
  strategieToelichting: r.strategie_toelichting ?? undefined,
  aankoopcriteria: r.aankoopcriteria ?? undefined,
  softDeletedAt: r.soft_deleted_at ?? undefined,
});

export const zoekprofielFromDb = (z:any):CrmMandaatInput => ({
  id: z.id,
  naam: z.profielnaam ?? '',
  relatieId: z.relatie_id,
  typeVastgoed: z.type_vastgoed ?? [],
  propertyTypeIds: z.property_type_ids ?? [],
  propertySubtypeIds: z.property_subtype_ids_v2 ?? [],
  dealTypeIds: z.deal_type_ids ?? [],
  regio: z.regio ?? [],
  steden: z.steden ?? [],
  prijsMin: z.prijs_min ?? undefined,
  prijsMax: z.prijs_max ?? undefined,
  aanvullendeCriteria: z.aanvullende_criteria ?? undefined,
  status: z.status === 'gepauzeerd' ? 'pauze' : z.status,
});

export const contactpersoonFromDb = (c:any):{id:string; relatieId:string; naam:string; email?:string; persoonId?:string} => ({
  id: c.id,
  relatieId: c.relatie_id,
  naam: c.naam ?? '',
  email: c.email ?? undefined,
  persoonId: c.persoon_id ?? undefined,
});
