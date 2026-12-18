import { BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import BitoAiContextReview from '@/components/bito-ai/BitoAiContextReview';
import { buildScenarioAnalysis } from '@/lib/bitoAi/analysisContext';
import { lazy, Suspense, useMemo, useState, useEffect, useRef, type ReactNode } from 'react';
import { Card, CardHeader } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { commercialFeePresets } from '@/lib/courtageStaffel';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Trash2, Plus, Save, CheckCircle2, RotateCw, ListChecks } from 'lucide-react';
import BulkFillDialog, { type BulkField } from './BulkFillDialog';
import type { Scenario, ScenarioCost, Component, WwsUnit, TaxSettings } from '@/lib/vastgoedrekenen/types';
import { computeScenario } from '@/lib/vastgoedrekenen/compute';
import { buildScenarioComputeContext } from '@/lib/vastgoedrekenen/computeContext';
import { computeWwsPoints } from '@/lib/vastgoedrekenen/wws';
import { getWwsUnitStatus, WWS_SOURCE_LABEL, WWS_SCHEME_LABEL, WWS_RELIABILITY_LABEL, WWS_MISSING_LABEL } from '@/lib/vastgoedrekenen/wws/source';
import { suggestWwsMode, getEffectiveWwsMode, WWS_MODE_LABEL, WWS_MODE_DESCRIPTION, type WwsMode } from '@/lib/vastgoedrekenen/wws/mode';
import { VR_STRATEGY_LABELS, VR_STATUS_LABELS, VR_OVB_CLASSIFICATION_LABELS, VR_COMPONENT_LABELS } from '@/lib/vastgoedrekenen/defaults';
import { SALE_STRATEGY_LABELS, SALE_FOCUSED_STRATEGIES, SALE_FOCUSED_SALE_STRATEGIES } from '@/lib/vastgoedrekenen/verkoop';
import {
  ASSUMPTION_PROFILE_LABELS, COST_STRUCTURE_LABELS, RENT_SOURCE_LABELS, MJOP_LABELS, RELIABILITY_LABELS,
  mapToAssumptionType, defaultProfileFor, getAssumptionSet,
  type AssumptionProfileKey, type PropertyAssumptionType,
} from '@/lib/vastgoedrekenen/profiles';
import { buildNogTeControleren, buildAannameWaarschuwingen, type ValidationAction } from '@/lib/vastgoedrekenen/validation';
import { assessInputReliability } from '@/lib/vastgoedrekenen/reliabilityAssessment';
import HelpTooltip from './HelpTooltip';
import BerekeningUitleg from './BerekeningUitleg';
import RekenbasisBar from './RekenbasisBar';
import NoiOpbouw from './NoiOpbouw';
import NogTeControleren from './NogTeControleren';
import ResultaatKaart from './ResultaatKaart';
import CockpitHeader from './cockpit/CockpitHeader';
import { SectionRail, type RailItem, type RailStatus } from './cockpit/SectionRail';
import ComponentStrategyTable from './ComponentStrategyTable';
import ComponentenTable from './cockpit/ComponentenTable';
import AcquisitionComponentsTable from './cockpit/AcquisitionComponentsTable';
import WwsUnitsTable from './cockpit/WwsUnitsTable';
import InvesteringsWaterfall from './cockpit/InvesteringsWaterfall';
import AuditSidePanel from './cockpit/AuditSidePanel';
import BetrouwbaarheidsOpbouw from './BetrouwbaarheidsOpbouw';
import { Section, SectionGroup, type SectionRelevance } from './Section';
import { fmtEur, fmtPct, fmtEurPerM2 } from './format';
import { computeCostBreakdown, VAT_TREATMENT_LABELS, type VatTreatment } from '@/lib/vastgoedrekenen/investering';
import { useScenarioChildren } from '@/hooks/useVastgoedrekenen';
import { RawNumberInput, RawTextarea, RawTextInput, numberToRaw, parseRawNumber } from './RawInputs';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
const AuditDialog = lazy(() => import('./audit/AuditDialog'));
import type { AuditInput } from '@/lib/vastgoedrekenen/audit/runAudit';
import ManualZeroToggle from './ManualZeroToggle';
import { readManualZeroFields } from '@/lib/vastgoedrekenen/validation/fieldStatus';
import { buildScenarioSavePatch, type GuardedScenarioPatch } from '@/lib/vastgoedrekenen/saveGuards';
import { Badge } from '@/components/ui/badge';
import { resolveEffectiveBuyerFee, resolveEffectiveNotary, type BuyerFeeMethod, type NotaryCostsMethod } from '@/lib/vastgoedrekenen/fees/feeResolver';
import { NOTARY_PROFILES, NOTARY_PROFILE_KEYS, type NotaryProfileKey } from '@/lib/vastgoedrekenen/fees/notaryProfile';
import {
  CHAPTERS,
  ALL_SUB_SECTION_KEYS,
  chapterNumber,
  subNumber,
  SUB_SECTION_TITLES,
  buildStrategieOpenState,
  buildUniformOpenState,
  type SubSectionKey,
  type SectionKey,
} from '@/lib/vastgoedrekenen/sectionConfig';
import AccordionToolbar from './cockpit/AccordionToolbar';
import SensitivityAnalysis from './SensitivityAnalysis';




type Props = {
  scenario: Scenario;
  taxSettings: TaxSettings | null;
  objectType: 'enkelvoudig' | 'mixed_use';
  objectArea: number | null;
  objectWoz?: number | null;
  objectEnergyLabel?: string | null;
  objectBouwjaar?: number | null;
  objectRawType?: string | null;
  objectVraagprijs?: number | null;
  viewMode: 'begeleid' | 'compact' | 'expert';
  onUpdate: (id: string, patch: GuardedScenarioPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};


type Suffix = '€' | '%' | 'm²' | 'maanden';

function NumInput({ value, onChange, onRawChange, placeholder, suffix }: { value: number | null | undefined; onChange: (n: number | null) => void; onRawChange?: (raw: string) => void; placeholder?: string; suffix?: Suffix }) {
  return (
    <RawNumberInput
      initialValue={numberToRaw(value)}
      placeholder={placeholder}
      suffix={suffix}
      className="h-9 w-full min-w-0"
      onRawChange={onRawChange}
      onCommit={(raw) => onChange(parseRawNumber(raw))}
    />
  );
}

/** Numeriek invoerveld + checkbox "Bewust € 0" voor optionele kostenvelden.
 *  Toont leeg wanneer waarde 0 is zonder "Bewust € 0"-marker, zodat default-0
 *  en bewuste 0 niet door elkaar gehaald worden. */
function NumZero({ value, onChange, onRawChange, placeholder, suffix, zeroActive, onZeroToggle }: { value: number | null | undefined; onChange: (n: number | null) => void; onRawChange?: (raw: string) => void; placeholder?: string; suffix?: Suffix; zeroActive: boolean; onZeroToggle: (next: boolean) => void }) {
  const displayValue = Number(value ?? NaN) === 0 && !zeroActive ? null : value;
  return (
    <div className="space-y-1">
      <NumInput value={displayValue} onChange={onChange} onRawChange={onRawChange} placeholder={placeholder ?? 'bijv. — leeg laten of bewust € 0'} suffix={suffix} />
      <ManualZeroToggle active={zeroActive} value={value} onToggle={onZeroToggle} />
    </div>
  );
}

function TextInput({ value, onChange, onRawChange, placeholder, className }: { value: string | null | undefined; onChange: (value: string | null) => void; onRawChange?: (raw: string) => void; placeholder?: string; className?: string }) {
  return (
    <RawTextInput
      initialValue={value ?? ''}
      placeholder={placeholder}
      className={className}
      onRawChange={onRawChange}
      onCommit={(raw) => onChange(raw || null)}
    />
  );
}

function MobileFieldGroup({ label, children, helper, className }: { label: ReactNode; children: ReactNode; helper?: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 w-full space-y-1.5 ${className ?? ''}`}>
      <Label className="block text-xs font-medium leading-snug text-foreground whitespace-normal break-words">{label}</Label>
      <div className="min-w-0 w-full [&_input]:w-full [&_input]:min-w-0 [&_[role=combobox]]:w-full [&_[role=combobox]]:min-w-0">
        {children}
      </div>
      {helper && <p className="text-[10px] leading-snug text-muted-foreground whitespace-normal break-words">{helper}</p>}
    </div>
  );
}

function isScenarioShallowEqual(a: Scenario, b: Scenario): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Scenario>;
  for (const k of keys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function isTempCostId(id: string): boolean {
  return id.startsWith('temp-cost-');
}

function normalizeCost(cost: ScenarioCost) {
  const rec = cost as unknown as Record<string, unknown>;
  return {
    id: cost.id,
    cost_category: cost.cost_category ?? '',
    description: cost.description ?? null,
    amount: Number(cost.amount ?? 0),
    notes: cost.notes ?? null,
    reliability_status: cost.reliability_status ?? null,
    vat_applicable: cost.vat_applicable ?? null,
    calc_mode: (rec.calc_mode as string | null) ?? 'totaal',
    amount_per_m2: rec.amount_per_m2 != null ? Number(rec.amount_per_m2) : null,
    m2_basis: rec.m2_basis != null ? Number(rec.m2_basis) : null,
    vat_treatment: (rec.vat_treatment as string | null) ?? 'geen',
    vat_percentage: rec.vat_percentage != null ? Number(rec.vat_percentage) : null,
    vat_amount_manual: rec.vat_amount_manual != null ? Number(rec.vat_amount_manual) : null,
  };
}


function areScenarioCostsEqual(a: ScenarioCost[], b: ScenarioCost[]): boolean {
  if (a.length !== b.length) return false;
  return JSON.stringify(a.map(normalizeCost)) === JSON.stringify(b.map(normalizeCost));
}

export default function ScenarioEditor(props: Props) {
  const { scenario, taxSettings, objectType, objectArea, viewMode, onUpdate, onDelete } = props;
  const [s, setS] = useState<Scenario>(scenario);
  const [draftCosts, setDraftCosts] = useState<ScenarioCost[]>([]);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  // Controlled open-state per sub-sectie. Wordt geïnitialiseerd uit
  // de bestaande defaultOpen-heuristieken bij scenario-load.
  const [openSections, setOpenSections] = useState<Record<SubSectionKey, boolean>>(() => buildUniformOpenState(false));
  const openInitRef = useRef<string | null>(null);


  // Baseline = laatst opgeslagen / geladen scenario. Wordt gebruikt om te bepalen
  // of het formulier dirty is na een commit (zo wordt revert naar origineel ook gedetecteerd).
  const baselineRef = useRef<Scenario>(scenario);
  const baselineCostsRef = useRef<ScenarioCost[]>([]);
  const costDraftDirtyRef = useRef(false);
  const deletedCostIdsRef = useRef<string[]>([]);
  const touchedScenarioFieldsRef = useRef<Set<keyof Scenario>>(new Set());
  const lastIdRef = useRef(scenario.id);
  useEffect(() => {
    if (lastIdRef.current !== scenario.id) {
      lastIdRef.current = scenario.id;
      baselineRef.current = scenario;
      setS(scenario);
      baselineCostsRef.current = [];
      costDraftDirtyRef.current = false;
      deletedCostIdsRef.current = [];
      touchedScenarioFieldsRef.current.clear();
      setDraftCosts([]);
      setDirty(false);
    }
  }, [scenario]);

  const {
    components, acquisitionComponents, acquisitionUnitLinks, acquisitionStructureStatus, acquisitionStructureMessage,
    costs, wwsUnits, sellOffUnits,
    loading: childrenLoading, analysisSourceReady, refetch, upsertOutput,
    createAcquisitionComponent, updateAcquisitionComponent, deleteAcquisitionComponent, setAcquisitionComponentLinks,
    createStrategyUnit, updateStrategyUnit, deleteStrategyUnit, importStrategyFromComponents,
  } = useScenarioChildren(s.id);
  const hasSeparateAcquisitionStructure = acquisitionComponents.length > 0;

  // Selectie + bulk-fill state voor WWS-units (UX-helpers, geen rekenlogica).
  const [selectedWwsIds, setSelectedWwsIds] = useState<Set<string>>(new Set());
  const [wwsBulkOpen, setWwsBulkOpen] = useState(false);
  function toggleWwsSelect(id: string) {
    setSelectedWwsIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  useEffect(() => {
    if (childrenLoading || costDraftDirtyRef.current) return;
    baselineCostsRef.current = costs;
    setDraftCosts(costs);
    setDirty(!isScenarioShallowEqual(s, baselineRef.current));
  }, [childrenLoading, costs, s]);

  const propertyType: PropertyAssumptionType = useMemo(
    () => mapToAssumptionType(props.objectRawType ?? null, objectType),
    [props.objectRawType, objectType],
  );

  const outputs = useMemo(() => computeScenario(buildScenarioComputeContext({
    scenario: s,
    components, acquisitionComponents, costs: draftCosts, wwsUnits,
    strategyUnits: sellOffUnits,
    taxSettings,
    objectType,
    objectArea,
    objectWoz: props.objectWoz,
    objectEnergyLabel: props.objectEnergyLabel,
    objectBouwjaar: props.objectBouwjaar,
    propertyType,
  })), [s, components, acquisitionComponents, draftCosts, wwsUnits, sellOffUnits, taxSettings, objectType, objectArea, props.objectWoz, props.objectEnergyLabel, props.objectBouwjaar, propertyType]);

  const nogTeControleren = useMemo(() => buildNogTeControleren({
    scenario: s, components, acquisitionComponents, costs: draftCosts, wwsUnits, sellOffUnits, objectType, propertyType,
    hasWoz: !!props.objectWoz, hasEnergyLabel: !!props.objectEnergyLabel, hasBouwjaar: !!props.objectBouwjaar,
    energyLabel: props.objectEnergyLabel, dirty,
  }), [s, components, acquisitionComponents, draftCosts, wwsUnits, sellOffUnits, objectType, propertyType, props.objectWoz, props.objectEnergyLabel, props.objectBouwjaar, dirty]);

  const reliabilityAssessment = useMemo(() => assessInputReliability({
    scenario: s,
    components,
    costs: draftCosts,
    wwsUnits,
    strategyUnits: sellOffUnits,
    objectType,
    correctedAnnualRent: outputs.correctedAnnualRent,
    saleHasInput: outputs.saleHasInput,
    ovbMissingBasisCount: outputs.ovbMissingBasisCount,
  }), [s, components, draftCosts, wwsUnits, sellOffUnits, objectType, outputs.correctedAnnualRent, outputs.saleHasInput, outputs.ovbMissingBasisCount]);

  const aannameWaarschuwingen = useMemo(() => buildAannameWaarschuwingen({
    scenario: s, components, costs: draftCosts, wwsUnits, objectType, propertyType,
    hasWoz: !!props.objectWoz, hasEnergyLabel: !!props.objectEnergyLabel, hasBouwjaar: !!props.objectBouwjaar,
    energyLabel: props.objectEnergyLabel,
  }, outputs.totalCorrectionPct), [s, components, draftCosts, wwsUnits, objectType, propertyType, props.objectWoz, props.objectEnergyLabel, props.objectBouwjaar, outputs.totalCorrectionPct]);

  // Patch = gecommitte wijziging (na blur / select / switch). Dirty wordt afgeleid
  // van een vergelijking met de baseline, zodat reverten naar origineel dirty wist.
  const patch = (p: Partial<Scenario>) => {
    (Object.keys(p) as (keyof Scenario)[]).forEach((key) => touchedScenarioFieldsRef.current.add(key));
    setS((prev) => {
      const next = { ...prev, ...p } as Scenario;
      setDirty(!isScenarioShallowEqual(next, baselineRef.current) || !areScenarioCostsEqual(draftCosts, baselineCostsRef.current));
      return next;
    });
  };

  // Raw input change (per toetsaanslag): markeer direct als dirty, zodat de
  // Opslaan-knop bij de eerste wijziging actief wordt. Bij blur loopt dezelfde
  // wijziging door patch() en wordt dirty opnieuw correct berekend.
  const markDirtyFromRaw = () => {
    setDirty((prev) => (prev ? prev : true));
  };

  const navigateToValidationAction = (action: ValidationAction) => {
    const sectionKey = action.sectionId as SubSectionKey;
    if (ALL_SUB_SECTION_KEYS.includes(sectionKey)) {
      setOpenSections((prev) => ({ ...prev, [sectionKey]: true }));
    }
    window.setTimeout(() => {
      const target = document.getElementById(action.targetId ?? action.sectionId);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('ring-2', 'ring-amber-500', 'ring-offset-2', 'ring-offset-background');
      const focusable = target.querySelector<HTMLElement>('input, [role=combobox], textarea, button');
      window.setTimeout(() => focusable?.focus({ preventScroll: true }), 250);
      window.setTimeout(() => {
        target.classList.remove('ring-2', 'ring-amber-500', 'ring-offset-2', 'ring-offset-background');
      }, 2200);
    }, 120);
  };

  // Lijst met velden die door de gebruiker bewust op € 0 zijn gezet.
  // Bron: scenario.manual_zero_fields (jsonb-array). Gebruikt voor expliciete
  // statusbepaling (leeg vs. bewust nul) in audit & validatie.
  const manualZeroSet = useMemo(
    () => readManualZeroFields({ manual_zero_fields: (s as unknown as Record<string, unknown>).manual_zero_fields }),
    [s],
  );
  const isZero = (field: string) => manualZeroSet.has(field);
  const toggleZero = (field: keyof Scenario) => (on: boolean) => {
    const cur = new Set(manualZeroSet);
    if (on) cur.add(String(field)); else cur.delete(String(field));
    const next: Record<string, unknown> = {
      manual_zero_fields: Array.from(cur),
      [field]: on ? 0 : null,
    };
    patch(next as Partial<Scenario>);
  };

  const setCostDrafts = (updater: (prev: ScenarioCost[]) => ScenarioCost[], forceDirty = false) => {
    costDraftDirtyRef.current = true;
    setDraftCosts((prev) => {
      const next = updater(prev);
      const costsDirty = !areScenarioCostsEqual(next, baselineCostsRef.current);
      costDraftDirtyRef.current = forceDirty || costsDirty;
      if (!costsDirty) deletedCostIdsRef.current = [];
      setDirty(!isScenarioShallowEqual(s, baselineRef.current) || forceDirty || costsDirty);
      return next;
    });
  };

  // Aannameprofiel default zetten als er nog niets is — niet markeren als dirty.
  useEffect(() => {
    if (!s.assumption_profile) {
      const def = defaultProfileFor(propertyType, s.strategy_type);
      setS((prev) => ({ ...prev, assumption_profile: def }));
      baselineRef.current = { ...baselineRef.current, assumption_profile: def };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyType]);

  // Vraagprijs automatisch overnemen uit objectdata (Financieel-tab) als er nog
  // geen waarde is ingevuld in dit scenario. Wordt niet als dirty gemarkeerd —
  // pas bij volgende save wordt de waarde gepersisteerd.
  const objectVraagprijs = props.objectVraagprijs ?? null;
  useEffect(() => {
    if ((s.asking_price == null || Number(s.asking_price) === 0) && objectVraagprijs != null && objectVraagprijs > 0) {
      setS((prev) => ({ ...prev, asking_price: objectVraagprijs }));
      baselineRef.current = { ...baselineRef.current, asking_price: objectVraagprijs };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objectVraagprijs, s.id]);
  const vraagprijsBron: 'financieel' | 'override' | 'leeg' = (() => {
    if (objectVraagprijs == null || objectVraagprijs <= 0) return 'leeg';
    if (s.asking_price == null) return 'financieel';
    return Number(s.asking_price) === Number(objectVraagprijs) ? 'financieel' : 'override';
  })();
  const resetVraagprijsNaarFinancieel = () => {
    if (objectVraagprijs != null && objectVraagprijs > 0) {
      patch({ asking_price: objectVraagprijs });
    }
  };


  async function save() {
    const savedCosts: ScenarioCost[] = [];
    for (const costId of deletedCostIdsRef.current) {
      if (!isTempCostId(costId)) {
        const { error } = await supabase.from('scenario_costs').delete().eq('id', costId);
        if (error) { toast.error('Kostenpost verwijderen mislukt'); return; }
      }
    }
    for (const cost of draftCosts) {
      const rec = cost as unknown as Record<string, unknown>;
      const payload = {
        scenario_id: s.id,
        cost_category: cost.cost_category || 'Kostenpost',
        description: cost.description,
        amount: Number(cost.amount ?? 0),
        notes: cost.notes,
        reliability_status: cost.reliability_status,
        vat_applicable: cost.vat_applicable,
        calc_mode: ((rec.calc_mode as string | null) ?? 'totaal'),
        amount_per_m2: (rec.amount_per_m2 as number | null) ?? null,
        m2_basis: (rec.m2_basis as number | null) ?? null,
        vat_treatment: ((rec.vat_treatment as string | null) ?? 'geen'),
        vat_percentage: (rec.vat_percentage as number | null) ?? null,
        vat_amount_manual: (rec.vat_amount_manual as number | null) ?? null,
      };

      if (isTempCostId(cost.id)) {
        const { data, error } = await supabase.from('scenario_costs').insert(payload).select('*').single();
        if (error) { toast.error('Kostenpost opslaan mislukt'); return; }
        if (data) savedCosts.push(data as ScenarioCost);
      } else {
        const { error } = await supabase.from('scenario_costs').update(payload).eq('id', cost.id);
        if (error) { toast.error('Kostenpost opslaan mislukt'); return; }
        savedCosts.push(cost);
      }
    }

    await onUpdate(s.id, buildScenarioSavePatch(s, baselineRef.current, touchedScenarioFieldsRef.current));
    await upsertOutput({
      total_transfer_tax: outputs.totalTransferTax,
      total_acquisition_costs: outputs.totalAcquisitionCosts,
      total_costs: outputs.totalCosts,
      total_investment: outputs.totalInvestment,
      current_annual_rent: outputs.currentAnnualRent,
      market_annual_rent: outputs.marketAnnualRent,
      wws_corrected_annual_rent: outputs.wwsCorrectedAnnualRent,
      corrected_annual_rent: outputs.correctedAnnualRent,
      noi: outputs.noi,
      price_per_m2_gbo: outputs.pricePerM2Gbo,
      bar_purchase_price: outputs.barPurchasePrice,
      bar_total_investment: outputs.barTotalInvestment,
      factor_purchase_price: outputs.factorPurchasePrice,
      factor_total_investment: outputs.factorTotalInvestment,
      maximum_all_in_value: outputs.maximumAllInValue,
      maximum_bid: outputs.maximumBid,
      conservative_bid: outputs.conservativeBid,
      realistic_bid: outputs.realisticBid,
      aggressive_bid: outputs.aggressiveBid,
      not_interesting_above: outputs.notInterestingAbove,
      difference_with_asking_price: outputs.differenceWithAskingPrice,
      required_discount: outputs.requiredDiscount,
      deal_score: outputs.dealScore,
      risk_score: outputs.riskScore,
      complexity_score: outputs.complexityScore,
      input_reliability: outputs.inputReliability,
      conclusion: outputs.conclusion,
      recommended_next_step: outputs.recommendedNextStep,
      warnings: outputs.warnings as unknown as never,
      exit_value: outputs.exitValue,
      profit: outputs.netMargin,
      profit_margin: outputs.roi,
    });
    deletedCostIdsRef.current = [];
    costDraftDirtyRef.current = false;
    baselineRef.current = s;
    touchedScenarioFieldsRef.current.clear();
    baselineCostsRef.current = savedCosts;
    setDraftCosts(savedCosts);
    setDirty(false);
    setLastSavedAt(new Date());
    toast.success('Scenario opgeslagen');
    refetch();
  }

  // --- Component CRUD ---
  async function addComponent() {
    await supabase.from('calculation_components').insert({
      scenario_id: s.id, component_name: 'Nieuw component', component_type: 'woning',
    });
    refetch();
  }
  async function updateComponent(id: string, p: Partial<Component>) {
    await supabase.from('calculation_components').update(p).eq('id', id); refetch();
  }
  async function deleteComponent(id: string) {
    await supabase.from('calculation_components').delete().eq('id', id); refetch();
  }
  async function bulkDeleteComponents(ids: string[]) {
    if (ids.length === 0) return;
    // Ruim eerst gekoppelde strategie-units op zodat geen orphan component_id achterblijft.
    await supabase.from('sell_off_units').update({ component_id: null } as never).in('component_id', ids);
    await supabase.from('calculation_components').delete().in('id', ids);
    refetch();
  }

  // --- Cost CRUD ---
  function addCost() {
    const now = new Date().toISOString();
    setCostDrafts((prev) => ([...prev, {
      id: `temp-cost-${crypto.randomUUID()}`,
      scenario_id: s.id,
      cost_category: 'Renovatiekosten',
      description: null,
      amount: 0,
      notes: null,
      reliability_status: null,
      vat_applicable: null,
      created_at: now,
      updated_at: now,
      calc_mode: 'totaal',
      amount_per_m2: null,
      m2_basis: objectArea ?? null,
      // Default behandeling voor NIEUWE posten: 'pct_21' (niet verrekenbaar, 21%).
      // Bestaande posten zonder vat_treatment behouden 'geen' (backwards compat).
      vat_treatment: 'pct_21',
      vat_percentage: 21,
      vat_amount_manual: null,
    } as unknown as ScenarioCost]));

  }
  function updateCost(id: string, p: Partial<ScenarioCost>, forceDirty = false) {
    setCostDrafts((prev) => prev.map((cost) => (cost.id === id ? { ...cost, ...p } as ScenarioCost : cost)), forceDirty);
  }
  function deleteCost(id: string) {
    if (!isTempCostId(id) && !deletedCostIdsRef.current.includes(id)) deletedCostIdsRef.current.push(id);
    setCostDrafts((prev) => prev.filter((cost) => cost.id !== id));
  }

  // --- WWS Unit CRUD ---
  // Helper: bereken WWS-puntenpayload voor een (deels) gevulde unit, zodat
  // geen unit zonder stille NULL-punten in de database belandt.
  function wwsExtras(u: Partial<WwsUnit>): Partial<WwsUnit> {
    const res = computeWwsPoints(u as WwsUnit, Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6));
    return {
      wws_points: res.punten,
      wws_max_monthly_rent: res.maxMonthlyRent,
      wws_max_annual_rent: res.maxAnnualRent,
      rent_segment: res.segment,
    };
  }
  async function addWwsUnit() {
    const base: Partial<WwsUnit> = { scenario_id: s.id, unit_name: 'Nieuwe woonunit', independent_unit: true };
    await supabase.from('residential_wws_units').insert({ ...base, ...wwsExtras(base) } as never);
    refetch();
  }
  async function updateWwsUnit(id: string, p: Partial<WwsUnit>) {
    const unit = wwsUnits.find((u) => u.id === id);
    let extra: Partial<WwsUnit> = {};
    if (unit) {
      const merged = { ...unit, ...p } as WwsUnit;
      const res = computeWwsPoints(merged, Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6));
      extra = {
        wws_points: res.punten,
        wws_max_monthly_rent: res.maxMonthlyRent,
        wws_max_annual_rent: res.maxAnnualRent,
        rent_segment: res.segment,
      };
    }
    await supabase.from('residential_wws_units').update({ ...p, ...extra }).eq('id', id);
    refetch();
  }
  // Veilige bulk-recompute: vult ontbrekende wws_points op basis van V1-logica.
  // Slaat units met handmatig overschreven punten (stored != computed > 1)
  // bewust over zodat geen expliciete keuze van de gebruiker verloren gaat.
  async function recomputeAllWwsUnits() {
    if (wwsUnits.length === 0) { toast.info('Geen WWS-units om te herberekenen.'); return; }
    let recomputed = 0;
    let skippedManual = 0;
    let missingInput = 0;
    const failures: string[] = [];
    for (const u of wwsUnits) {
      const status = getWwsUnitStatus(u, { euroPerPoint: Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6) });
      if (status.source === 'handmatig') { skippedManual += 1; continue; }
      const extras = wwsExtras(u);
      const { error } = await supabase.from('residential_wws_units').update(extras as never).eq('id', u.id);
      if (error) { failures.push(u.unit_name ?? u.id); continue; }
      recomputed += 1;
      // Tel units waarbij ondersteunende velden ontbreken (excl. de "punten" missing zelf).
      const stillMissing = status.missing.filter((m) => m !== 'punten');
      if (stillMissing.length > 0) missingInput += 1;
    }
    const parts = [
      `${recomputed} herberekend`,
      skippedManual > 0 ? `${skippedManual} overgeslagen (handmatig)` : null,
      missingInput > 0 ? `${missingInput} met ontbrekende input` : null,
    ].filter(Boolean).join(' · ');
    if (recomputed > 0) toast.success(`WWS-units bijgewerkt: ${parts}`);
    else toast.info(`Geen units bijgewerkt: ${parts}`);
    for (const f of failures) toast.error(`WWS-unit ${f}: bijwerken mislukt`);
    refetch();
  }

  // Herbereken één specifieke unit. Skipt unit als punten handmatig zijn overschreven.
  async function recomputeWwsUnit(id: string): Promise<'updated' | 'skipped' | 'error'> {
    const u = wwsUnits.find((x) => x.id === id);
    if (!u) return 'error';
    const status = getWwsUnitStatus(u, { euroPerPoint: Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6) });
    if (status.source === 'handmatig') { toast.info(`${u.unit_name}: handmatige punten — niet automatisch overschreven.`); return 'skipped'; }
    const { error } = await supabase.from('residential_wws_units').update(wwsExtras(u) as never).eq('id', id);
    if (error) { toast.error(`${u.unit_name}: bijwerken mislukt`); return 'error'; }
    toast.success(`${u.unit_name} herberekend.`);
    refetch();
    return 'updated';
  }

  // Herbereken alleen geselecteerde units.
  async function recomputeSelectedWwsUnits() {
    if (selectedWwsIds.size === 0) { toast.info('Geen units geselecteerd.'); return; }
    const epp = Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6);
    let updated = 0, skipped = 0, missing = 0, errors = 0;
    for (const id of selectedWwsIds) {
      const u = wwsUnits.find((x) => x.id === id);
      if (!u) continue;
      const status = getWwsUnitStatus(u, { euroPerPoint: epp });
      if (status.source === 'handmatig') { skipped += 1; continue; }
      const { error } = await supabase.from('residential_wws_units').update(wwsExtras(u) as never).eq('id', id);
      if (error) { errors += 1; continue; }
      updated += 1;
      if (status.missing.filter((m) => m !== 'punten').length > 0) missing += 1;
    }
    const parts = [
      `${updated} herberekend`,
      skipped > 0 ? `${skipped} overgeslagen (handmatig)` : null,
      missing > 0 ? `${missing} met ontbrekende input` : null,
      errors > 0 ? `${errors} fout(en)` : null,
    ].filter(Boolean).join(' · ');
    if (updated > 0) toast.success(`Geselecteerd: ${parts}`);
    else toast.info(`Geselecteerd: ${parts}`);
    refetch();
  }

  async function deleteWwsUnit(id: string) {
    await supabase.from('residential_wws_units').delete().eq('id', id); refetch();
  }

  async function createWwsFromComponents() {
    const woon = components.filter((c) => c.component_type === 'woning' || c.component_type === 'appartement');
    if (woon.length === 0) { toast.error('Geen wooncomponenten gevonden om WWS-units uit aan te maken.'); return; }

    // Skip wooncomponenten die al een WWS-unit hebben via component_id, zodat
    // de knop idempotent is en geen duplicaten aanmaakt.
    const reeds = new Set(
      wwsUnits.map((u) => (u as unknown as { component_id?: string | null }).component_id ?? '').filter(Boolean),
    );
    const teImporteren = woon.filter((c) => !reeds.has(c.id));
    if (teImporteren.length === 0) {
      toast.info('Alle wooncomponenten zijn al als WWS-unit aanwezig.');
      return;
    }

    // Fallback-helpers volgens specificatie.
    const pickSurface = (c: Component): { value: number | null; bron: 'gbo' | 'vvo' | 'bvo' | null } => {
      const gbo = Number(c.surface_gbo ?? 0);
      if (gbo > 0) return { value: gbo, bron: 'gbo' };
      const vvo = Number(c.surface_vvo ?? 0);
      if (vvo > 0) return { value: vvo, bron: 'vvo' };
      const bvo = Number(c.surface_bvo ?? 0);
      if (bvo > 0) return { value: bvo, bron: 'bvo' };
      return { value: null, bron: null };
    };
    const pickMonthlyRent = (c: Component): number | null => {
      const cm = Number(c.current_monthly_rent ?? 0);
      if (cm > 0) return cm;
      const ca = Number(c.current_annual_rent ?? 0);
      if (ca > 0) return Math.round(ca / 12);
      const mm = Number(c.market_monthly_rent ?? 0);
      if (mm > 0) return mm;
      const ma = Number(c.market_annual_rent ?? 0);
      if (ma > 0) return Math.round(ma / 12);
      return null;
    };

    const successes: string[] = [];
    const failures: Array<{ name: string; message: string }> = [];
    let missingSurface = 0;
    let missingRent = 0;
    let missingWoz = 0;
    let missingLabel = 0;

    for (const c of teImporteren) {
      const label = c.component_name?.trim() || 'Naamloze wooncomponent';
      const surface = pickSurface(c);
      const monthlyRent = pickMonthlyRent(c);
      const cRec = c as unknown as Record<string, unknown>;
      const energyLabel = (cRec.energy_label as string | null) ?? props.objectEnergyLabel ?? null;
      const woz = (cRec.woz_value as number | null) ?? props.objectWoz ?? null;
      const notes = (cRec.notes as string | null) ?? null;
      const floor = c.floor_or_location ?? null;

      const payload: Record<string, unknown> = {
        scenario_id: s.id,
        component_id: c.id,
        unit_name: label,
        living_area_m2: surface.value,
        current_monthly_rent: monthlyRent,
        woz_value: woz,
        energy_label: energyLabel,
        independent_unit: true,
        floor,
        notes,
      };
      // Bereken meteen WWS-punten zodat de unit niet als stille NULL in de DB belandt.
      Object.assign(payload, wwsExtras(payload as Partial<WwsUnit>));

      const { error } = await supabase.from('residential_wws_units').insert(payload as never);
      if (error) {
        failures.push({ name: label, message: error.message });
        continue;
      }
      successes.push(label);
      if (!surface.value) missingSurface += 1;
      if (!monthlyRent) missingRent += 1;
      if (!woz) missingWoz += 1;
      if (!energyLabel) missingLabel += 1;
    }

    if (successes.length > 0) {
      toast.success(`${successes.length} WWS-unit(s) aangemaakt uit wooncomponenten.`);
    }
    for (const f of failures) {
      toast.error(`WWS-unit ${f.name}: ${f.message}`);
    }
    const aanvullen: string[] = [];
    if (missingSurface > 0) aanvullen.push(`bij ${missingSurface} WWS-unit(s) ontbreekt woonoppervlakte`);
    if (missingRent > 0) aanvullen.push(`bij ${missingRent} WWS-unit(s) ontbreekt huur`);
    if (missingWoz > 0) aanvullen.push(`bij ${missingWoz} WWS-unit(s) ontbreekt WOZ`);
    if (missingLabel > 0) aanvullen.push(`bij ${missingLabel} WWS-unit(s) ontbreekt energielabel`);
    if (aanvullen.length > 0) {
      toast.warning(`Aanvullen aanbevolen:\n• ${aanvullen.join('\n• ')}`);
    }
    refetch();
  }

  function applyProfile(profile: AssumptionProfileKey) {
    const set = getAssumptionSet(propertyType, profile);
    if (set) {
      patch({
        assumption_profile: profile,
        vacancy_percentage: set.vacancy_percentage,
        operating_cost_percentage: set.operating_cost_percentage,
        maintenance_reserve_percentage: set.maintenance_reserve_percentage,
        management_cost_percentage: set.management_cost_percentage,
        assumptions_manual: false,
      });
    } else {
      patch({ assumption_profile: 'handmatig', assumptions_manual: true });
    }
  }

  const showHelp = viewMode === 'begeleid';
  const ovbMode = s.ovb_mode;
  const rentSource = (s.rent_source ?? 'handmatig') as keyof typeof RENT_SOURCE_LABELS;
  const rentFromComponents = rentSource === 'componenten';
  const residualMaxPurchasePrice = Math.max(0, Number(outputs.residual?.maxPurchasePrice ?? 0));
  const currentPurchasePrice = Math.max(0, Number(s.purchase_price ?? 0));
  const purchaseDeltaToResidual = residualMaxPurchasePrice > 0 && currentPurchasePrice > 0
    ? residualMaxPurchasePrice - currentPurchasePrice
    : null;

  return (
    <div className="space-y-4">
      {/* Header + opslagstatus */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
            <div className="flex-1 min-w-0">
              <TextInput value={s.scenario_name} onRawChange={markDirtyFromRaw} onChange={(value) => patch({ scenario_name: value ?? '' })} className="font-semibold text-base w-full" />
              {showHelp && <p className="text-xs text-muted-foreground mt-1">Geef het scenario een korte, herkenbare naam.</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-center gap-2 w-full lg:w-auto min-w-0">
              <Select value={s.strategy_type} onValueChange={(v) => patch({ strategy_type: v as Scenario['strategy_type'] })}>
                <SelectTrigger className="h-9 w-full lg:w-[200px]"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(VR_STRATEGY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={s.status} onValueChange={(v) => patch({ status: v as Scenario['status'] })}>
                <SelectTrigger className="h-9 w-full lg:w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(VR_STATUS_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="default" onClick={save} disabled={!dirty} className="w-full lg:w-auto">
                <Save className="h-4 w-4 mr-1" />Opslaan
              </Button>
              <Suspense fallback={null}>
                <AuditDialog
                  buildInput={(): AuditInput => ({
                    scenario: s, components, costs: draftCosts, wwsUnits, strategyUnits: sellOffUnits,
                    taxSettings, objectType, objectArea,
                    objectWoz: props.objectWoz, objectEnergyLabel: props.objectEnergyLabel, objectBouwjaar: props.objectBouwjaar,
                    objectTitle: null, objectAddress: null, objectAskingPrice: null,
                    propertyType, dirty, hasUnsavedCosts: costDraftDirtyRef.current,
                    uiOutputs: outputs,
                  })}
                />
              </Suspense>
              <Button variant="outline" size="icon" onClick={() => onDelete(s.id)} className="justify-self-end"><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
            {dirty ? (
              <span className="text-amber-700 dark:text-amber-300">● Wijzigingen niet opgeslagen</span>
            ) : (
              <span className="text-muted-foreground flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Opgeslagen</span>
            )}
            {lastSavedAt && <span className="text-muted-foreground">Laatst opgeslagen: {lastSavedAt.toLocaleTimeString('nl-NL')}</span>}
            <span className="text-muted-foreground hidden sm:inline">Berekeningen live bijgewerkt</span>
          </div>
        </CardHeader>

      </Card>

      {/* Rekenbasis */}
      <RekenbasisBar scenario={s} outputs={outputs} />

      <SensitivityAnalysis
        scenario={s}
        components={components}
        acquisitionComponents={acquisitionComponents}
        costs={draftCosts}
        wwsUnits={wwsUnits}
        strategyUnits={sellOffUnits}
        taxSettings={taxSettings}
        objectType={objectType}
        objectArea={objectArea}
        objectWoz={props.objectWoz}
        objectEnergyLabel={props.objectEnergyLabel}
        objectBouwjaar={props.objectBouwjaar}
        propertyType={propertyType}
      />

      {nogTeControleren.length > 0 && (
        <NogTeControleren
          items={nogTeControleren}
          title="Acties om dit scenario te verbeteren"
          onAction={navigateToValidationAction}
        />
      )}

      {/* Strategie-specifieke banner */}
      {(s.strategy_type === 'transformeren' || s.strategy_type === 'buy_transform_hold' || s.strategy_type === 'buy_transform_sell') && (
        <div className="rounded-md border border-orange-500/30 bg-orange-500/5 p-3 text-xs text-orange-900 dark:text-orange-200">
          Bij transformatie is lopende huur vaak niet leidend. De waarde zit vooral in toekomstige huur, verkoopwaarde, vergunning, bouwkosten, fasering en exit.
        </div>
      )}
      {(s.strategy_type === 'uitponden' || s.strategy_type === 'verkoop_per_unit' || s.strategy_type === 'buy_split_sell') && (
        <div className="rounded-md border border-blue-500/30 bg-blue-500/5 p-3 text-xs text-blue-900 dark:text-blue-200">
          Bij uitponden is de netto verkoopopbrengst leidend. NOI is ondersteunend, maar niet de primaire waarderingsmethode.
        </div>
      )}

      {/* ===== Smart accordions ===== */}
      {(() => {
        const exploitatie = outputs.assessmentType === 'exploitatie';
        const verkoop = !exploitatie;
        const isMixed = objectType === 'mixed_use';
        const hasResidential = wwsUnits.length > 0
          || components.some((c) => c.component_type === 'woning' || c.component_type === 'appartement')
          || propertyType === 'residentieel' || propertyType === 'mixed_use';
        

        // === Status- + relevance/source-helpers per sectie (presentatie only) ===
        const rec = s as unknown as Record<string, unknown>;
        const saleStrategyRaw = (rec.sale_strategy as string | null) ?? 'geen_verkoop';
        const scenarioExitActive = saleStrategyRaw !== 'geen_verkoop';
        const strategyActive = sellOffUnits.length > 0;
        const leadingBasis = outputs.leadingMaxBasis; // 'huur' | 'verkoop' | 'strategie'
        const blockerCount = nogTeControleren.filter((i) => i.level === 'blocker').length;
        const warningCount = nogTeControleren.filter((i) => i.level === 'warning').length;

        // Sectie-relevance
        const huurRelevance: SectionRelevance =
          leadingBasis === 'huur' ? 'leidend' : exploitatie ? 'informatief' : 'niet_relevant';
        const verkoopRelevance: SectionRelevance =
          leadingBasis === 'verkoop' ? 'leidend' : scenarioExitActive ? 'informatief' : 'niet_relevant';
        const strategyRelevance: SectionRelevance =
          leadingBasis === 'strategie' ? 'leidend' : strategyActive ? 'informatief' : 'niet_relevant';
        const wwsHasWarnings = wwsUnits.length > 0 && (() => {
          // Tel units waarvan WWS-status indicatief/incompleet is.
          let warn = 0;
          for (const u of wwsUnits) {
            const st = getWwsUnitStatus(u as unknown as WwsUnit);
            if (st.reliability !== 'volledig') warn++;
          }
          return warn;
        })();
        const wwsRelevance: SectionRelevance =
          (hasResidential || wwsUnits.length > 0)
            ? (wwsHasWarnings ? 'aandacht' : 'informatief')
            : 'niet_relevant';
        const compRelevance: SectionRelevance =
          components.length > 0 ? (isMixed ? 'leidend' : 'informatief') : 'niet_relevant';

        // OVB samenvatting voor Aankoop-header
        const ovbPctTxt = (() => {
          const mode = (rec.ovb_mode as string | null) ?? 'auto';
          if (mode === 'per_component') return 'per component';
          if (mode === 'manual') return 'handmatig';
          const pct = Number(s.transfer_tax_percentage ?? 0);
          return pct > 0 ? `${pct.toFixed(1)}%` : '—';
        })();

        // Componenten-samenvatting (woningen vs commercieel)
        const compWonen = components.filter((c) => c.component_type === 'woning' || c.component_type === 'appartement').length;
        const compCommercieel = components.filter((c) => c.component_type && c.component_type !== 'woning' && c.component_type !== 'appartement').length;
        const compWarnings = outputs.ovbPerComponent.filter((p) => (
          p.missingValueBasis
          || p.missingStrategyBasis
          || p.missingManualAmount
          || p.missingPurchaseBasis
          || p.mixedAllocationMethods
          || p.requiresSplit
          || p.usesFutureStrategyAllocation
        )).length;

        // Strategie netto contributie
        const strategyNet = outputs.scenarioValue || 0;

        // Statuses
        const aankoopStatus = `Investering ${fmtEur(outputs.totalInvestment)} · OVB ${fmtEur(outputs.totalTransferTax)} (${ovbPctTxt})`;
        const huurStatus = exploitatie
          ? `NOI ${fmtEur(outputs.noi)} · BAR TI ${fmtPct(outputs.barTotalInvestment)}`
          : 'Niet leidend voor dit verkoopscenario';
        const verkoopStatus = outputs.netSaleProceeds != null
          ? `Netto opbr. ${fmtEur(outputs.netSaleProceeds)}${outputs.roi != null ? ` · ROI ${outputs.roi.toFixed(1)}%` : ''}`
          : (scenarioExitActive ? 'Strategie gekozen, geen bedrag' : 'Geen verkoopdata');
        const kostenStatus = `${fmtEur(outputs.totalCosts)} incl. onvoorzien & btw`;
        const onderbouwingStatus = `${nogTeControleren.length} aandachtspunt(en) · betrouwbaarheid ${outputs.inputReliability}`;
        const compStatus = components.length === 0
          ? 'Geen componenten'
          : `${components.length} unit(s)${compWonen ? ` · ${compWonen} wonen` : ''}${compCommercieel ? ` · ${compCommercieel} commercieel` : ''}${compWarnings ? ` · ${compWarnings} waarschuwing${compWarnings === 1 ? '' : 'en'}` : ''}`;
        const wwsStatus = wwsUnits.length === 0
          ? 'Geen woonunits'
          : `${wwsUnits.length} woonunit(s)${wwsHasWarnings ? ` · ${wwsHasWarnings} indicatief/onvolledig` : ' · volledig'}`;
        const strategyStatus = sellOffUnits.length === 0
          ? 'Geen units'
          : `${sellOffUnits.length} unit(s) · netto ${fmtEur(strategyNet)}${outputs.roundsAtAsking != null ? (outputs.roundsAtAsking ? ' · OK' : ' · tekort') : ''}`;
        const scoreStatus = `${outputs.scoreLabel}`;
        const notitiesStatus = s.notes ? '1 notitie' : 'Geen notities';

        const num = (key: SectionKey) => chapterNumber(key);

        // Rail-status helper: SectionRelevance + tellingen → RailStatus
        const relToRailStatus = (r: SectionRelevance | undefined, extraBlocker = false, extraWarn = false): RailStatus => {
          if (extraBlocker) return 'blocker';
          if (r === 'niet_relevant') return 'niet_relevant';
          if (r === 'aandacht' || extraWarn) return 'aandacht';
          return 'ok';
        };

        // Status/hint/count per sub-sectie — gebruikt om de werkstroomrail op te bouwen.
        const cockpitStatus = `${outputs.assessmentType === 'exploitatie' ? 'Exploitatie' : 'Vraagprijs → marge'} · score ${outputs.scoreLabel}`;
        const waterfallHint = outputs.assessmentType === 'exploitatie' ? 'Opbouw investering' : 'Vraagprijs → nettomarge';
        const resultaatStatus: RailStatus = blockerCount > 0 ? 'blocker' : (warningCount > 0 ? 'aandacht' : 'ok');

        const statusWithActions = (sectionId: SubSectionKey, base: RailStatus): RailStatus => {
          const sectionIssues = nogTeControleren.filter((item) => (
            (item.category ?? 'now') === 'now'
            && item.actions?.some((action) => action.sectionId === sectionId)
          ));
          if (sectionIssues.some((item) => item.level === 'blocker')) return 'blocker';
          if (sectionIssues.some((item) => item.level === 'warning')) return 'aandacht';
          return base;
        };

        const subMeta: Record<SubSectionKey, { status: RailStatus; hint?: string; count?: number | null }> = {
          'sec-resultaat': { status: resultaatStatus, hint: cockpitStatus },
          'sec-waterfall': { status: statusWithActions('sec-waterfall', 'ok'), hint: waterfallHint },
          'sec-aankoop': { status: statusWithActions('sec-aankoop', 'ok'), hint: aankoopStatus },
          'sec-huur': { status: statusWithActions('sec-huur', relToRailStatus(huurRelevance)), hint: huurStatus },
          'sec-verkoop': { status: statusWithActions('sec-verkoop', relToRailStatus(verkoopRelevance)), hint: verkoopStatus },
          'sec-kosten': { status: statusWithActions('sec-kosten', 'ok'), hint: kostenStatus },
          'sec-componenten': { status: statusWithActions('sec-componenten', relToRailStatus(compRelevance, false, compWarnings > 0)), count: components.length, hint: compStatus },
          'sec-strategie': { status: statusWithActions('sec-strategie', relToRailStatus(strategyRelevance)), count: sellOffUnits.length, hint: strategyStatus },
          'sec-wws': { status: statusWithActions('sec-wws', relToRailStatus(wwsRelevance, false, wwsHasWarnings > 0)), count: wwsUnits.length, hint: wwsStatus },
          'sec-onderbouwing': { status: relToRailStatus(undefined, blockerCount > 0, warningCount > 0), count: nogTeControleren.length, hint: onderbouwingStatus },
          'sec-score': { status: statusWithActions('sec-score', 'ok'), hint: scoreStatus },
          'sec-notities': { status: statusWithActions('sec-notities', 'ok'), hint: notitiesStatus },
        };

        // Start rustig: standaard precies één relevante sectie open. Een eerder
        // handmatig geopende sectie wordt per scenario onthouden.
        const firstNowIssue = [
          ...nogTeControleren.filter((item) => (item.category ?? 'now') === 'now' && item.level === 'blocker'),
          ...nogTeControleren.filter((item) => (item.category ?? 'now') === 'now' && item.level === 'warning'),
        ].find((item) => item.actions?.some((action) => ALL_SUB_SECTION_KEYS.includes(action.sectionId as SubSectionKey)));
        const firstIssueSection = firstNowIssue?.actions?.find((action) => ALL_SUB_SECTION_KEYS.includes(action.sectionId as SubSectionKey))?.sectionId as SubSectionKey | undefined;
        const storageKey = `vastgoedrekenen:last-open-section:${s.id}`;
        const storedSection = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey) as SubSectionKey | null : null;
        const preferredSection = storedSection && ALL_SUB_SECTION_KEYS.includes(storedSection) && subMeta[storedSection].status !== 'niet_relevant'
          ? storedSection
          : firstIssueSection ?? 'sec-resultaat';
        const defaultOpenMap = buildUniformOpenState(false);
        defaultOpenMap[preferredSection] = true;
        if (openInitRef.current !== s.id) {
          openInitRef.current = s.id;
          setOpenSections(defaultOpenMap);
        }
        const sectionProps = (key: SubSectionKey) => ({
          open: openSections[key] ?? defaultOpenMap[key] ?? false,
          onOpenChange: (next: boolean) => {
            if (next && typeof window !== 'undefined') window.localStorage.setItem(storageKey, key);
            setOpenSections((prev) => ({ ...prev, [key]: next }));
          },
          numberLabel: subNumber(key),
        });

        // Rail items: per hoofdstuk een chapter-header + ingesprongen sub-items.
        const railItems: RailItem[] = [];
        for (const ch of CHAPTERS) {
          railItems.push({
            id: ch.subs[0] ?? `chapter-${ch.key}`,
            number: num(ch.key),
            level: 'chapter',
            title: ch.title,
            status: 'ok',
            hint: ch.hint,
          });
          for (const sk of ch.subs) {
            const meta = subMeta[sk];
            railItems.push({
              id: sk,
              number: subNumber(sk),
              level: 'sub',
              title: SUB_SECTION_TITLES[sk],
              status: meta.status,
              hint: meta.hint,
              count: meta.count ?? null,
            });
          }
        }






        return (
          <div className="space-y-3">
            {/* Scenario-cockpit (4A): header + KPI-strip + globale spoor-selector. */}
            {(() => {
              const sr = s as unknown as Record<string, unknown>;
              const trackChoice = (sr.leading_valuation_track as string | null) ?? 'auto';
              const strategyActive = sellOffUnits.length > 0;
              const saleStrategyRaw = (sr.sale_strategy as string | null) ?? 'geen_verkoop';
              const scenarioExitActive = saleStrategyRaw !== 'geen_verkoop';

              const sellStrats = new Set(['verkopen_leeg', 'verkopen_verhuurd', 'renoveren_verkopen', 'splitsen_verkopen', 'transformeren_verkopen']);
              const holdStrats = new Set(['aanhouden', 'renoveren_aanhouden', 'transformeren_aanhouden']);
              let hasSell = false, hasHold = false;
              for (const u of sellOffUnits) {
                const st = String((u as unknown as Record<string, unknown>).strategy ?? '');
                if (sellStrats.has(st)) hasSell = true;
                if (holdStrats.has(st)) hasHold = true;
              }
              const trackMode: 'scenario' | 'component' | 'hybride' =
                !strategyActive ? 'scenario' : (hasSell && hasHold) ? 'hybride' : 'component';
              const conflictUnresolved = trackChoice === 'auto' && strategyActive && scenarioExitActive;

              return (
                <CockpitHeader
                  scenario={s}
                  outputs={outputs}
                  scenarioName={s.scenario_name}
                  trackMode={trackMode}
                  conflictUnresolved={conflictUnresolved}
                  scenarioExitActive={scenarioExitActive}
                  strategyActive={strategyActive}
                  onPatch={patch}
                />
              );
            })()}

            <div className="grid grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] gap-3 xl:gap-4 items-start">
              <SectionRail items={railItems} />
              <div className="space-y-3 min-w-0">

            {/* Accordion-toolbar: snel alle secties open/dicht of strategie-focus. */}
            <AccordionToolbar
              onExpandAll={() => setOpenSections(buildUniformOpenState(true))}
              onCollapseAll={() => setOpenSections(buildUniformOpenState(false))}
              onStrategieView={() => setOpenSections(buildStrategieOpenState())}
            />

            {/* 1. Scenario-cockpit / resultaat (detailkaart — onder de cockpit) */}
            <SectionGroup step={num('cockpit')} title="Scenario-cockpit / resultaat" hint="Detail: conclusie, aandachtspunten en €/m²-kengetallen" />
            <div id="sec-resultaat" className="scroll-mt-32 lg:scroll-mt-36">
              <ResultaatKaart o={outputs} s={s} compact />
              {BITO_AI_V1_ENABLED&&<BitoAiContextReview scopeKey={s.id} title="AI-vastgoedanalyse" description={dirty?'Analyseer de huidige, nog niet opgeslagen scenario-invoer.':'Beoordeel de uitkomsten van de bestaande vastgoedberekening.'} notice="De getoonde bedragen, rekenuitkomsten en controlecategorieën worden verzonden; namen, adressen, dossier-ID’s en vrije tekst niet." ready={analysisSourceReady && !childrenLoading && s.id===scenario.id && !!taxSettings && (costDraftDirtyRef.current || areScenarioCostsEqual(draftCosts,costs))} text={analysisSourceReady?buildScenarioAnalysis(s,outputs,dirty):null}/>}
            </div>

            {/* 4D: Investerings-waterfall — pure SVG, geen rekenlogica */}
            <Section
              id="sec-waterfall"
              title="Investerings-waterfall"
              status={outputs.assessmentType === 'exploitatie' ? 'Opbouw investering' : 'Vraagprijs → nettomarge'}
              {...sectionProps('sec-waterfall')}
              source="Berekening"
              relevance="informatief"
            >
              <div className="pt-3">
                <InvesteringsWaterfall scenario={s} outputs={outputs} />
              </div>
            </Section>



            {/* 2. Aankoop & investering */}
            <SectionGroup step={num('aankoop')} title="Aankoop & uitgangspunten" hint="Vraagprijs, beoogde aankoop, OVB, financiering" />
            <Section id="sec-aankoop" title="Aankoop & investering" status={aankoopStatus} {...sectionProps('sec-aankoop')} source="Scenario" relevance="leidend">

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0 pt-3">
                <MobileFieldGroup
                  label="Vraagprijs (€)"
                  helper={
                    vraagprijsBron === 'financieel' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Bron: Financieel — automatisch overgenomen uit objectgegevens
                      </span>
                    ) : vraagprijsBron === 'override' ? (
                      <span className="inline-flex flex-wrap items-center gap-1.5 text-[10px] text-amber-700 dark:text-amber-300">
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" />
                        Handmatig overschreven (Financieel: {fmtEur(objectVraagprijs)})
                        <button type="button" onClick={resetVraagprijsNaarFinancieel} className="underline underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200">
                          Herstel uit Financieel
                        </button>
                      </span>
                    ) : undefined
                  }
                >
                  <NumInput onRawChange={markDirtyFromRaw} value={s.asking_price} onChange={(v) => patch({ asking_price: v })} placeholder="bijv. 1625000" suffix="€" />
                </MobileFieldGroup>

                <MobileFieldGroup
                  label="Beoogde aankoopprijs (€)"
                  helper={residualMaxPurchasePrice > 0 ? (
                    <div className="space-y-1 text-[10px]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-muted-foreground">
                          {outputs.residual?.status === 'voor_bieding' ? 'Residuele maximale aankoopprijs' : 'Indicatieve residuele maximale aankoopprijs'}: <span className="font-medium font-mono-data text-foreground">{fmtEur(residualMaxPurchasePrice)}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => patch({ purchase_price: residualMaxPurchasePrice })}
                          className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                        >
                          Neem residuele waarde over
                        </button>
                      </div>
                      {purchaseDeltaToResidual != null && (
                        <p className={purchaseDeltaToResidual < 0 ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground'}>
                          {purchaseDeltaToResidual > 0
                            ? `${fmtEur(purchaseDeltaToResidual)} onder de residuele bovengrens`
                            : purchaseDeltaToResidual < 0
                              ? `${fmtEur(Math.abs(purchaseDeltaToResidual))} boven de residuele bovengrens`
                              : 'Gelijk aan de residuele bovengrens'}
                        </p>
                      )}
                    </div>
                  ) : undefined}
                >
                  <NumInput onRawChange={markDirtyFromRaw} value={s.purchase_price} onChange={(v) => patch({ purchase_price: v })} placeholder="bijv. 1500000" suffix="€" />
                </MobileFieldGroup>
                <MobileFieldGroup label="Veiligheidsmarge (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.safety_margin} onChange={(v) => patch({ safety_margin: v })} placeholder="bijv. 25000" suffix="€" zeroActive={isZero('safety_margin')} onZeroToggle={toggleZero('safety_margin')} /></MobileFieldGroup>

                <MobileFieldGroup label={<span className="inline-flex flex-wrap items-center gap-1 min-w-0">OVB-classificatie {showHelp && <HelpTooltip text="Bij woningen die niet als hoofdverblijf worden gebruikt geldt standaard 8%. Bij niet-woningen 10,4%. Mixed-use: kies per component." />}</span>}>
                  <Select value={s.ovb_classification} onValueChange={(v) => patch({ ovb_classification: v as Scenario['ovb_classification'] })}>
                    <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(VR_OVB_CLASSIFICATION_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                  </Select>
                </MobileFieldGroup>
                <MobileFieldGroup label="OVB-modus">
                  <Select value={s.ovb_mode} onValueChange={(v) => patch({ ovb_mode: v as Scenario['ovb_mode'] })}>
                    <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Automatisch</SelectItem>
                      <SelectItem value="per_component">Per component</SelectItem>
                      <SelectItem value="manual">Handmatig</SelectItem>
                    </SelectContent>
                  </Select>
                </MobileFieldGroup>
                <div className="rounded-md border bg-muted/30 p-2">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Totale berekende OVB</p>
                  <p className="text-sm font-semibold font-mono-data">{fmtEur(outputs.totalTransferTax)}</p>
                </div>

                {ovbMode === 'manual' && (
                  <>
                    <MobileFieldGroup label="OVB-percentage handmatig (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.transfer_tax_percentage} onChange={(v) => patch({ transfer_tax_percentage: v })} placeholder="bijv. 8" suffix="%" /></MobileFieldGroup>
                    <MobileFieldGroup label="OVB-bedrag handmatig (€)"><NumInput onRawChange={markDirtyFromRaw} value={s.transfer_tax_amount} onChange={(v) => patch({ transfer_tax_amount: v })} placeholder="bijv. 130000" suffix="€" /></MobileFieldGroup>
                    <div className="col-span-full text-xs text-amber-700 dark:text-amber-300">⚠ OVB is handmatig overschreven. Controleer dit bij twijfel met notaris/fiscalist.</div>
                  </>
                )}
                {ovbMode === 'per_component' && (
                  <div className="col-span-full rounded-md border border-blue-500/30 bg-blue-500/5 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
                    OVB wordt over de actuele aankoopprijs bij verkrijging berekend. {hasSeparateAcquisitionStructure
                      ? `De aparte verkrijgingsstructuur met ${acquisitionComponents.length} huidig(e) deel/delen is leidend; toekomstige strategie-units bepalen de OVB niet.`
                      : 'Er is nog geen aparte verkrijgingsstructuur. OVB valt daarom tijdelijk terug op de bestaande projectcomponenten.'}
                  </div>
                )}

                {(() => {
                  const rec = s as unknown as Record<string, unknown>;
                  const feeMethod = ((rec.buyer_fee_method as string) ?? 'manual') as BuyerFeeMethod;
                  const fee = resolveEffectiveBuyerFee(s);
                  const setFeeMethod = (m: BuyerFeeMethod) => {
                    const next: Record<string, unknown> = { buyer_fee_method: m };
                    if (m === 'zero') {
                      next.buyer_fee_percentage = 0;
                      next.buyer_fee_amount = 0;
                      const cur = new Set(manualZeroSet);
                      cur.add('buyer_fee_percentage');
                      next.manual_zero_fields = Array.from(cur);
                    }
                    if (m === 'staffel') {
                      next.buyer_fee_amount = null;
                    }
                    patch(next as Partial<Scenario>);
                  };
                  return (
                    <div className="col-span-full rounded-md border bg-card p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium">Aankoopfee</span>
                        <Badge variant="secondary" className="text-[10px]">{fee.sourceLabel}</Badge>
                        {fee.method === 'staffel' && fee.staffel.tier && (
                          <span className="text-[10px] text-muted-foreground">{fee.staffel.tier.label}</span>
                        )}
                        <span className="text-[10px] text-muted-foreground">Basis: {fee.basisLabel}</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <MobileFieldGroup label="Methode">
                          <Select value={feeMethod} onValueChange={(v) => setFeeMethod(v as BuyerFeeMethod)}>
                            <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="staffel">Automatische Bito-staffel</SelectItem>
                              <SelectItem value="manual">Handmatig (% of €)</SelectItem>
                              <SelectItem value="zero">Bewust € 0</SelectItem>
                            </SelectContent>
                          </Select>
                        </MobileFieldGroup>
                        {feeMethod === 'staffel' ? (
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div className="rounded bg-muted/40 p-2"><div className="text-[10px] uppercase text-muted-foreground">Ex. btw</div><div className="font-mono-data">{fmtEur(fee.amountExVat)}</div></div>
                            <div className="rounded bg-muted/40 p-2"><div className="text-[10px] uppercase text-muted-foreground">Btw {fee.vatPct}%</div><div className="font-mono-data">{fmtEur(fee.vatAmount)}</div></div>
                            <div className="rounded bg-muted/40 p-2"><div className="text-[10px] uppercase text-muted-foreground">Incl. btw</div><div className="font-mono-data font-semibold">{fmtEur(fee.amountInclVat)}</div></div>
                          </div>
                        ) : feeMethod === 'manual' ? (
                          <>
                            <MobileFieldGroup label="Aankoopfee (%) excl. btw"><NumZero onRawChange={markDirtyFromRaw} value={s.buyer_fee_percentage} onChange={(v) => patch({ buyer_fee_percentage: v })} placeholder="bijv. 2" suffix="%" zeroActive={isZero('buyer_fee_percentage')} onZeroToggle={toggleZero('buyer_fee_percentage')} /></MobileFieldGroup>
                            <MobileFieldGroup label="of vast bedrag (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.buyer_fee_amount} onChange={(v) => patch({ buyer_fee_amount: v })} suffix="€" zeroActive={isZero('buyer_fee_amount')} onZeroToggle={toggleZero('buyer_fee_amount')} /></MobileFieldGroup>
                          </>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-muted-foreground">Automatische staffel (10-12-2026): onder € 1 mln 2%, vanaf € 1 mln tot onder € 5 mln 1,5%, vanaf € 5 mln 1%. Automatische scenario’s herberekenen met de actuele staffel. Handmatige afspraken blijven leidend.</p>
                      <div className="flex flex-wrap gap-1" aria-label="Aankoopfee snelkeuzes">{commercialFeePresets.map(({bp})=><Button key={bp} type="button" size="sm" variant={feeMethod==='manual'&&s.buyer_fee_amount==null&&s.buyer_fee_percentage===bp/100?'default':'outline'} onClick={()=>{const zeros=new Set(manualZeroSet);zeros.delete('buyer_fee_percentage');zeros.delete('buyer_fee_amount');patch({buyer_fee_method:'manual',buyer_fee_percentage:bp/100,buyer_fee_amount:null,manual_zero_fields:Array.from(zeros)} as Partial<Scenario>);}}>{(bp/100).toLocaleString('nl-NL')}%</Button>)}</div>
                      {feeMethod !== 'staffel' && (
                        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setFeeMethod('staffel')}>
                          Herstel Bito-staffel
                        </Button>
                      )}
                      {fee.warnings.length > 0 && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">⚠ {fee.warnings.join(' • ')}</div>
                      )}
                    </div>
                  );
                })()}
                {(() => {
                  const rec = s as unknown as Record<string, unknown>;
                  const notaryMethod = ((rec.notary_costs_method as string) ?? 'manual') as NotaryCostsMethod;
                  const profileKey = (rec.notary_costs_profile as NotaryProfileKey | null) ?? 'woning_belegging';
                  const notary = resolveEffectiveNotary(s);
                  const setMethod = (m: NotaryCostsMethod) => {
                    const next: Record<string, unknown> = { notary_costs_method: m };
                    if (m === 'profile' && !rec.notary_costs_profile) next.notary_costs_profile = 'woning_belegging';
                    if (m === 'zero') {
                      next.notary_costs = 0;
                      const cur = new Set(manualZeroSet);
                      cur.add('notary_costs');
                      next.manual_zero_fields = Array.from(cur);
                    }
                    patch(next as Partial<Scenario>);
                  };
                  return (
                    <div className="col-span-full rounded-md border bg-card p-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium">Notariskosten</span>
                        <Badge variant="secondary" className="text-[10px]">{notary.sourceLabel}</Badge>
                        {notary.method === 'profile' && notary.profile && (
                          <span className="text-[10px] text-muted-foreground">{notary.profile.profile.label}</span>
                        )}
                        <span className="text-[10px] text-muted-foreground">Basis: {notary.basisLabel}</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <MobileFieldGroup label="Methode">
                          <Select value={notaryMethod} onValueChange={(v) => setMethod(v as NotaryCostsMethod)}>
                            <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="profile">Automatisch profiel</SelectItem>
                              <SelectItem value="manual">Handmatig bedrag</SelectItem>
                              <SelectItem value="zero">Bewust € 0</SelectItem>
                            </SelectContent>
                          </Select>
                        </MobileFieldGroup>
                        {notaryMethod === 'profile' ? (
                          <>
                            <MobileFieldGroup label="Profiel">
                              <Select value={profileKey} onValueChange={(v) => patch({ notary_costs_profile: v } as Partial<Scenario>)}>
                                <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {NOTARY_PROFILE_KEYS.map((k) => (
                                    <SelectItem key={k} value={k}>{NOTARY_PROFILES[k].label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </MobileFieldGroup>
                            <div className="md:col-span-2 grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded bg-muted/40 p-2"><div className="text-[10px] uppercase text-muted-foreground">Formule</div><div className="text-[11px]">{notary.profile?.formula ?? '—'}</div></div>
                              <div className="rounded bg-muted/40 p-2"><div className="text-[10px] uppercase text-muted-foreground">Bedrag</div><div className="font-mono-data font-semibold">{fmtEur(notary.amount)}</div></div>
                            </div>
                          </>
                        ) : notaryMethod === 'manual' ? (
                          <MobileFieldGroup label="Notariskosten (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.notary_costs} onChange={(v) => patch({ notary_costs: v })} suffix="€" zeroActive={isZero('notary_costs')} onZeroToggle={toggleZero('notary_costs')} /></MobileFieldGroup>
                        ) : null}
                      </div>
                      {notaryMethod !== 'profile' && (
                        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setMethod('profile')}>
                          Herstel automatische default
                        </Button>
                      )}
                      <div className="text-[11px] text-muted-foreground">Quickscan-default; controleer bij notaris/offerte vóór harde bieding.</div>
                      {notary.warnings.length > 0 && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">⚠ {notary.warnings.join(' • ')}</div>
                      )}
                    </div>
                  );
                })()}
                <MobileFieldGroup label="Advieskosten (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.advisory_costs} onChange={(v) => patch({ advisory_costs: v })} suffix="€" zeroActive={isZero('advisory_costs')} onZeroToggle={toggleZero('advisory_costs')} /></MobileFieldGroup>
                <MobileFieldGroup label="Due diligence (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.due_diligence_costs} onChange={(v) => patch({ due_diligence_costs: v })} suffix="€" zeroActive={isZero('due_diligence_costs')} onZeroToggle={toggleZero('due_diligence_costs')} /></MobileFieldGroup>
                <MobileFieldGroup label="Overige aankoopkosten (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.other_acquisition_costs} onChange={(v) => patch({ other_acquisition_costs: v })} suffix="€" zeroActive={isZero('other_acquisition_costs')} onZeroToggle={toggleZero('other_acquisition_costs')} /></MobileFieldGroup>
                <MobileFieldGroup label="Financieringskosten (€)"><NumZero onRawChange={markDirtyFromRaw} value={s.financing_costs} onChange={(v) => patch({ financing_costs: v })} suffix="€" zeroActive={isZero('financing_costs')} onZeroToggle={toggleZero('financing_costs')} /></MobileFieldGroup>
              </div>
              {showHelp && (
                <div className="pt-3">
                  <BerekeningUitleg>
                    OVB = aankoopprijs (of componentwaarde) × OVB-percentage. Bij mixed-use wordt de OVB bij voorkeur per component toegerekend op basis van waarde.
                    Standaardtarieven OVB 2026: hoofdverblijf 2%, woning-belegging 8%, niet-woning 10,4%. Aanpasbaar via Gebruikersbeheer → Vastgoedrekenen-instellingen.
                  </BerekeningUitleg>
                </div>
              )}
            </Section>

            {/* 3. Huur & exploitatie */}
            <SectionGroup step={num('opbrengsten')} title="Opbrengsten" hint="Huur, exploitatie en verkoop / exit" />
            <Section id="sec-huur" title="Huur & exploitatie" status={huurStatus} {...sectionProps('sec-huur')} source={rentFromComponents ? 'Componenten' : 'Scenario (handmatig)'} relevance={huurRelevance}>

              <div className="pt-3 space-y-3">
                {(() => {
                  const hasComponentRent = components.some((cc) => Number(cc.current_annual_rent ?? 0) > 0 || Number(cc.current_monthly_rent ?? 0) > 0);
                  const hasScenarioRent = Number(s.current_monthly_rent ?? 0) > 0 || Number(s.market_monthly_rent ?? 0) > 0;
                  const conflict = hasComponentRent && rentSource === 'handmatig' && hasScenarioRent;
                  return (
                    <div className={`rounded-md border px-3 py-2 text-xs ${conflict ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200' : 'border-border bg-muted/30 text-muted-foreground'}`}>
                      <strong className="font-medium">Actieve huurbron:</strong> {RENT_SOURCE_LABELS[rentSource] ?? rentSource}
                      {conflict && <div className="mt-1">⚠ Zowel componenthuren als handmatige huur ingevuld. Kies welke huurbron leidend is om dubbele telling te voorkomen.</div>}
                    </div>
                  );
                })()}
                <NoiOpbouw scenario={s} o={outputs} />
                <p className="text-xs text-muted-foreground">
                  Deze percentages zijn quickscan-aannames. Controleer ze vóór bieding op basis van huurcontracten, onderhoudsstaat, servicekosten, VvE, objecttype, locatie en marktdata.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                  <MobileFieldGroup label={<span className="inline-flex flex-wrap items-center gap-1 min-w-0">Huurbron {showHelp && <HelpTooltip text="Bepaalt welke huur leidend is voor de berekening." />}</span>}>
                    <Select value={rentSource} onValueChange={(v) => patch({ rent_source: v })}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(RENT_SOURCE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Aannameprofiel">
                    <Select value={s.assumption_profile ?? defaultProfileFor(propertyType, s.strategy_type)} onValueChange={(v) => applyProfile(v as AssumptionProfileKey)}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(ASSUMPTION_PROFILE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Kostenstructuur / servicekosten">
                    <Select value={s.cost_structure ?? 'onbekend'} onValueChange={(v) => patch({ cost_structure: v })}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(COST_STRUCTURE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </MobileFieldGroup>

                  <MobileFieldGroup label="Huidige maandhuur (€)" helper={rentFromComponents ? 'Opgeteld uit componenten' : undefined}>
                    <NumInput onRawChange={markDirtyFromRaw} value={rentFromComponents ? Math.round(outputs.currentAnnualRent / 12) : s.current_monthly_rent} onChange={(v) => patch({ current_monthly_rent: v })} suffix="€" />
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Markthuur per maand (€)" helper={rentFromComponents ? 'Opgeteld uit componenten' : undefined}>
                    <NumInput onRawChange={markDirtyFromRaw} value={rentFromComponents ? Math.round(outputs.marketAnnualRent / 12) : s.market_monthly_rent} onChange={(v) => patch({ market_monthly_rent: v })} suffix="€" />
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Handmatige gecorrigeerde maandhuur (€)"><NumInput onRawChange={markDirtyFromRaw} value={s.manual_corrected_monthly_rent} onChange={(v) => patch({ manual_corrected_monthly_rent: v })} suffix="€" /></MobileFieldGroup>

                  <MobileFieldGroup label="Huur voor berekening">
                    <Select value={s.rent_choice ?? 'huidig'} onValueChange={(v) => patch({ rent_choice: v as Scenario['rent_choice'] })}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="huidig">Huidige huur</SelectItem>
                        <SelectItem value="markt">Markthuur</SelectItem>
                        <SelectItem value="wws">WWS-gecorrigeerd</SelectItem>
                        <SelectItem value="handmatig">Handmatig</SelectItem>
                      </SelectContent>
                    </Select>
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Leegstand (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.vacancy_percentage} onChange={(v) => patch({ vacancy_percentage: v, assumption_profile: 'handmatig', assumptions_manual: true })} suffix="%" /></MobileFieldGroup>
                  <MobileFieldGroup label="Exploitatie (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.operating_cost_percentage} onChange={(v) => patch({ operating_cost_percentage: v, assumption_profile: 'handmatig', assumptions_manual: true })} suffix="%" /></MobileFieldGroup>
                  <MobileFieldGroup label="Onderhoud (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.maintenance_reserve_percentage} onChange={(v) => patch({ maintenance_reserve_percentage: v, assumption_profile: 'handmatig', assumptions_manual: true })} suffix="%" /></MobileFieldGroup>
                  <MobileFieldGroup label="Beheer (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.management_cost_percentage} onChange={(v) => patch({ management_cost_percentage: v, assumption_profile: 'handmatig', assumptions_manual: true })} suffix="%" /></MobileFieldGroup>
                  <MobileFieldGroup label="Overige jaarlijkse kosten (€)"><NumInput onRawChange={markDirtyFromRaw} value={s.other_annual_costs} onChange={(v) => patch({ other_annual_costs: v })} suffix="€" /></MobileFieldGroup>
                </div>
                {aannameWaarschuwingen.length > 0 && (
                  <NogTeControleren items={aannameWaarschuwingen} title="Aanname-waarschuwingen" />
                )}
                {showHelp && (
                  <MobileFieldGroup label={<span className="inline-flex flex-wrap items-center gap-1 min-w-0">Gewenste BAR (%) {showHelp && <HelpTooltip text="Bruto aanvangsrendement op totale investering. Hoger = strenger bieden." />}</span>}>
                    <NumInput onRawChange={markDirtyFromRaw} value={s.target_bar} onChange={(v) => patch({ target_bar: v })} suffix="%" />
                  </MobileFieldGroup>
                )}
                {!showHelp && (
                  <MobileFieldGroup label="Gewenste BAR (%)"><NumInput onRawChange={markDirtyFromRaw} value={s.target_bar} onChange={(v) => patch({ target_bar: v })} suffix="%" /></MobileFieldGroup>
                )}
              </div>
            </Section>

            {/* 4. Verkoop / exit */}
            {(() => {
              const sr = s as unknown as Record<string, unknown>;
              const saleStrategy = (sr.sale_strategy as string | null) ?? 'geen_verkoop';
              const bidBasis = (sr.bid_basis as string | null) ?? 'huur';
              const trackChoice = (sr.leading_valuation_track as string | null) ?? 'auto';
              const setSale = (key: string, value: unknown) => patch({ [key]: value } as unknown as Partial<Scenario>);
              const strategyActive = sellOffUnits.length > 0;
              const scenarioExitActive = saleStrategy !== 'geen_verkoop';
              const dualTrackConflict = strategyActive && scenarioExitActive && trackChoice === 'auto';
              const TRACK_LABELS: Record<string, string> = {
                auto: 'Automatisch bepalen',
                huur_bar: 'Huur / BAR',
                scenario_exit: 'Scenario-level verkoop / exit',
                componentstrategie: 'Componentstrategie (per unit)',
              };
              return (
                <Section id="sec-verkoop" title="Verkoop / exit" status={verkoopStatus} {...sectionProps('sec-verkoop')} source="Scenario-level verkoop" relevance={verkoopRelevance}>
                  <div className="pt-3 space-y-4">
                    <p className="text-xs text-muted-foreground">
                      Vul hier verkoopopbrengst en exit-aannames in. Bij verkoopgerichte strategieën kan "Maximale bieding" worden gebaseerd op doelwinst op GDV of op kosten in plaats van BAR.
                    </p>

                    {/* Leidend waarderingsspoor — compact op mobiel (toelichting achter "Meer info") */}
                    <div className={`rounded-md border px-3 py-2 text-xs space-y-2 ${
                      dualTrackConflict
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        : 'border-primary/30 bg-primary/5'
                    }`}>
                      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-2">
                        <span className="font-medium shrink-0">Leidend spoor</span>
                        <Select value={trackChoice} onValueChange={(v) => setSale('leading_valuation_track', v)}>
                          <SelectTrigger className="h-8 w-full sm:w-auto sm:min-w-[220px] text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Automatisch (heuristiek)</SelectItem>
                            <SelectItem value="huur_bar">Huur / BAR</SelectItem>
                            <SelectItem value="scenario_exit">Scenario-level verkoop / exit</SelectItem>
                            <SelectItem value="componentstrategie" disabled={!strategyActive}>
                              Componentstrategie (per unit){!strategyActive ? ' — geen units' : ''}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        <span className="text-[11px] opacity-80 sm:ml-auto truncate">
                          Huidig: <span className="font-medium">{outputs.leadingMaxBasisLabel}</span>
                        </span>
                      </div>
                      {dualTrackConflict && (
                        <p className="text-[11px] leading-snug">
                          ⚠ Scenario-exit én componentstrategie zijn beide actief. Kies expliciet welk spoor leidend is — of zet de verkoopstrategie op "Geen verkoop".
                        </p>
                      )}
                      <details className="group/info">
                        <summary className="cursor-pointer text-[11px] opacity-80 hover:opacity-100 select-none list-none [&::-webkit-details-marker]:hidden">
                          <span className="underline decoration-dotted underline-offset-2">Meer info</span>
                        </summary>
                        <div className="mt-1.5 space-y-1 text-[11px] opacity-90 leading-snug">
                          <p>Bepaalt welke waarde leidend is voor "maximale aankoopprijs" en "rond te rekenen". Andere sporen blijven informatief zichtbaar.</p>
                          {trackChoice !== 'auto' && (
                            <p>Handmatige keuze actief: {TRACK_LABELS[trackChoice]}. Zet op "Automatisch" om de heuristiek te herstellen.</p>
                          )}
                        </div>
                      </details>
                    </div>



                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                      <MobileFieldGroup label="Verkoopstrategie">
                        <Select value={saleStrategy} onValueChange={(v) => setSale('sale_strategy', v)}>
                          <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>{Object.entries(SALE_STRATEGY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                        </Select>
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Verwachte verkooptermijn (maanden)">
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_expected_period_months as number | null} onChange={(v) => setSale('sale_expected_period_months', v)} suffix="maanden" />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Bid-basis voor maximale bieding" helper={bidBasis === 'verkoop' ? 'Max bieding wordt afgeleid van netto verkoopopbrengst minus gewenste marge.' : 'Max bieding wordt afgeleid van gecorrigeerde jaarhuur via BAR.'}>
                        <Select value={bidBasis} onValueChange={(v) => setSale('bid_basis', v)}>
                          <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="huur">Huur / BAR (standaard)</SelectItem>
                            <SelectItem value="verkoop">Verkoop / exit</SelectItem>
                          </SelectContent>
                        </Select>
                      </MobileFieldGroup>

                      <MobileFieldGroup label="Verkoopprijs totaal (€)" helper={(sr.sale_price_source ?? null) === 'total' ? 'Handmatig totaal' : ((sr.sale_price_source ?? null) === 'per_m2' ? 'Automatisch berekend uit €/m² × m²' : undefined)}>
                        <NumInput
                          onRawChange={markDirtyFromRaw}
                          value={(sr.sale_price_source as string | null) === 'per_m2' && outputs.grossSaleProceeds != null
                            ? outputs.grossSaleProceeds
                            : (sr.sale_price_total as number | null)}
                          onChange={(v) => patch({ sale_price_total: v, sale_price_source: v != null && v > 0 ? 'total' : null } as unknown as Partial<Scenario>)}
                          placeholder="bijv. 2200000"
                          suffix="€"
                        />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Verkoopprijs per m² (€)" helper={(sr.sale_price_source ?? null) === 'per_m2' ? 'Handmatig €/m²' : (outputs.salePricePerM2 != null ? 'Automatisch berekend' : undefined)}>
                        <NumInput
                          onRawChange={markDirtyFromRaw}
                          value={(sr.sale_price_source as string | null) === 'per_m2'
                            ? (sr.sale_price_per_m2 as number | null)
                            : (outputs.salePricePerM2 ?? (sr.sale_price_per_m2 as number | null))}
                          onChange={(v) => patch({ sale_price_per_m2: v, sale_price_source: v != null && v > 0 ? 'per_m2' : null } as unknown as Partial<Scenario>)}
                          placeholder="bijv. 5500"
                          suffix="€"
                        />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Verkoopbare m²" helper={outputs.salePricePerM2 == null && (sr.sale_sellable_m2 == null || Number(sr.sale_sellable_m2) <= 0) ? 'Vul m² in voor €/m²-berekening' : undefined}>
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_sellable_m2 as number | null} onChange={(v) => setSale('sale_sellable_m2', v)} suffix="m²" />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Verkoopprijs per unit (€)">
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_price_per_unit as number | null} onChange={(v) => setSale('sale_price_per_unit', v)} placeholder="bijv. 350000" suffix="€" />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Aantal verkoopbare units">
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_units_count as number | null} onChange={(v) => setSale('sale_units_count', v)} />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Handmatige exitwaarde (€)" helper="Optioneel — overschrijft afgeleide netto verkoopopbrengst voor de exitwaarde-output.">
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_exit_value_manual as number | null} onChange={(v) => setSale('sale_exit_value_manual', v)} suffix="€" />
                      </MobileFieldGroup>

                      <MobileFieldGroup label="Verkoopkosten (%)" helper="Makelaars-/verkoopkosten als % van bruto opbrengst.">
                        <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_costs_percentage as number | null} onChange={(v) => setSale('sale_costs_percentage', v)} placeholder="bijv. 1.5" suffix="%" />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Overige verkoopkosten (€)">
                        <div className="space-y-1">
                          <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_other_costs as number | null} onChange={(v) => setSale('sale_other_costs', v)} suffix="€" />
                          <ManualZeroToggle
                            active={isZero('sale_other_costs')}
                            value={sr.sale_other_costs as number | null}
                            onToggle={(on) => {
                              const cur = new Set(manualZeroSet);
                              if (on) cur.add('sale_other_costs'); else cur.delete('sale_other_costs');
                              setSale('sale_other_costs', on ? 0 : null);
                              patch({ ...({ manual_zero_fields: Array.from(cur) } as unknown as Partial<Scenario>) });
                            }}
                          />
                        </div>
                      </MobileFieldGroup>

                    </div>

                    <div className="border-t pt-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Doelstelling voor maximale bieding</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
                        <MobileFieldGroup label="Vaste doelwinst (€)" helper="Een absoluut minimaal winstbedrag. Bij meerdere doelen is het strengste doel bindend.">
                          <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_target_margin_amount as number | null} onChange={(v) => setSale('sale_target_margin_amount', v)} suffix="€" />
                        </MobileFieldGroup>
                        <MobileFieldGroup label="Doelwinst op GDV (%)" helper="Projectwinst als percentage van de bruto opbrengstwaarde/GDV.">
                          <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_target_margin_percentage as number | null} onChange={(v) => setSale('sale_target_margin_percentage', v)} suffix="%" />
                        </MobileFieldGroup>
                        <MobileFieldGroup label="Doelwinst op kosten (%)" helper="Projectwinst gedeeld door de totale investering.">
                          <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_target_roi_percentage as number | null} onChange={(v) => setSale('sale_target_roi_percentage', v)} suffix="%" />
                        </MobileFieldGroup>
                        <MobileFieldGroup label="Target exitwaarde (€)">
                          <NumInput onRawChange={markDirtyFromRaw} value={sr.sale_target_exit_value as number | null} onChange={(v) => setSale('sale_target_exit_value', v)} suffix="€" />
                        </MobileFieldGroup>
                      </div>
                    </div>

                    <div className="rounded-md border bg-muted/30 p-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      <div>
                        <p className="text-muted-foreground">Bruto verkoopopbrengst</p>
                        <p className="font-mono-data font-semibold">{outputs.grossSaleProceeds != null ? fmtEur(outputs.grossSaleProceeds) : 'Onvoldoende gegevens'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Verkoopprijs /m²</p>
                        <p className="font-mono-data font-semibold">{outputs.salePricePerM2 != null ? fmtEurPerM2(outputs.salePricePerM2) : 'Onvoldoende gegevens'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Verkoopkosten</p>
                        <p className="font-mono-data">{outputs.saleCostsTotal != null ? fmtEur(outputs.saleCostsTotal) : '—'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Netto verkoop /m²</p>
                        <p className="font-mono-data">{outputs.netSaleProceedsPerM2 != null ? fmtEurPerM2(outputs.netSaleProceedsPerM2) : '—'}</p>
                      </div>

                      <div>
                        <p className="text-muted-foreground">Netto verkoopopbrengst</p>
                        <p className="font-mono-data font-semibold">{outputs.netSaleProceeds != null ? fmtEur(outputs.netSaleProceeds) : 'Onvoldoende gegevens'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Exitwaarde</p>
                        <p className="font-mono-data">{outputs.exitValue != null ? fmtEur(outputs.exitValue) : '—'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Bruto marge</p>
                        <p className="font-mono-data">{outputs.grossMargin != null ? fmtEur(outputs.grossMargin) : '—'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Netto marge</p>
                        <p className={`font-mono-data font-semibold ${outputs.netMargin != null && outputs.netMargin < 0 ? 'text-destructive' : ''}`}>{outputs.netMargin != null ? fmtEur(outputs.netMargin) : '—'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">ROI op totale investering</p>
                        <p className={`font-mono-data font-semibold ${outputs.roi != null && outputs.roi < 0 ? 'text-destructive' : ''}`}>{outputs.roi != null ? `${outputs.roi.toFixed(2)}%` : '—'}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Verschil met aankoopprijs</p>
                        <p className="font-mono-data">{outputs.saleVsPurchase != null ? fmtEur(outputs.saleVsPurchase) : '—'}</p>
                      </div>
                    </div>

                    {outputs.bidBasisUsed === 'verkoop' && outputs.exitBasedMaxBid != null && (
                      <div className="rounded-md border border-primary/40 bg-primary/5 p-3 text-xs">
                        <p className="font-semibold text-sm">Maximale bieding op basis van exit: {fmtEur(outputs.exitBasedMaxBid)}</p>
                        <p className="text-muted-foreground mt-1">
                          Berekend als: verkoopopbrengst − doelwinst op GDV/kosten − aankoopkosten − OVB − bouw-/renovatiekosten − financiering − veiligheidsmarge.
                          Bindende doelstelling: <span className="font-medium">{
                            outputs.exitBidBindingTarget === 'marge_euro' ? 'gewenste winst (€)' :
                            outputs.exitBidBindingTarget === 'marge_pct' ? 'doelwinst op GDV (%)' :
                            outputs.exitBidBindingTarget === 'roi' ? 'doelwinst op kosten (%)' :
                            outputs.exitBidBindingTarget === 'target_exit' ? 'target exitwaarde' : '—'
                          }</span>.
                        </p>
                      </div>
                    )}
                  </div>
                </Section>
              );
            })()}

            {/* 5. Kosten & bouwkosten */}
            <SectionGroup step={num('bouwkosten')} title="Bouw-/renovatiekosten" hint="Bouwkosten, onvoorzien, btw en overdrachtsbelasting" />
            <Section id="sec-kosten" title="Bouw-/renovatiekosten" status={kostenStatus} {...sectionProps('sec-kosten')} source="Kostenposten" relevance="informatief">

              <div className="pt-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                  <div className="w-full sm:w-48">
                    <MobileFieldGroup label="Onvoorzien (%)">
                      <NumInput onRawChange={markDirtyFromRaw} value={s.unforeseen_percentage} onChange={(v) => patch({ unforeseen_percentage: v })} suffix="%" />
                    </MobileFieldGroup>
                  </div>
                  <Button size="sm" variant="outline" onClick={addCost} className="w-full sm:w-auto"><Plus className="h-3.5 w-3.5 mr-1" /> Kostenpost</Button>
                </div>
                {draftCosts.length === 0 && <p className="text-xs text-muted-foreground">Voeg handmatige kostenposten toe (renovatie, transformatie, splitsing, verkoopkosten, etc.).</p>}
                {draftCosts.map((c) => {
                  const cr = c as unknown as Record<string, unknown>;
                  const mode = ((cr.calc_mode as string | null) ?? 'totaal');
                  const perM2 = (cr.amount_per_m2 as number | null) ?? null;
                  const basis = (cr.m2_basis as number | null) ?? null;
                  const effective = mode === 'per_m2' && perM2 && basis ? Math.round(perM2 * basis) : Number(c.amount ?? 0);
                  const derivedPerM2 = mode === 'totaal' && basis && basis > 0 && Number(c.amount ?? 0) > 0
                    ? Math.round(Number(c.amount) / basis)
                    : null;
                  const vatTreatment = (((cr.vat_treatment as string | null) ?? 'geen') as VatTreatment);
                  const vatPctField = (cr.vat_percentage as number | null) ?? null;
                  const vatManual = (cr.vat_amount_manual as number | null) ?? null;
                  const unforeseenPct = Number(s.unforeseen_percentage ?? 0);
                  const bd = computeCostBreakdown(c, unforeseenPct);
                  return (
                  <div key={c.id} id={`cost-${c.id}`} className="border rounded-md p-3 sm:p-4 space-y-4 min-w-0 overflow-hidden scroll-mt-32 transition-shadow">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-medium text-muted-foreground">Kostenpost</p>
                      <Button size="sm" variant="ghost" onClick={() => deleteCost(c.id)} className="h-8 shrink-0 px-2 text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Kostenpost verwijderen</span>
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 min-w-0">
                      <MobileFieldGroup label="Categorie" className="lg:col-span-2">
                        <RawTextInput className="h-9" initialValue={c.cost_category} onRawChange={(raw) => updateCost(c.id, { cost_category: raw.trim() || 'Kostenpost' }, true)} onCommit={(raw) => updateCost(c.id, { cost_category: raw.trim() || 'Kostenpost' })} />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Omschrijving" className="lg:col-span-2">
                        <RawTextInput className="h-9" initialValue={c.description ?? ''} onRawChange={(raw) => updateCost(c.id, { description: raw.trim() || null }, true)} onCommit={(raw) => updateCost(c.id, { description: raw.trim() || null })} />
                      </MobileFieldGroup>
                      <MobileFieldGroup label="Berekeningswijze">
                        <Select value={mode} onValueChange={(v) => updateCost(c.id, { calc_mode: v } as unknown as Partial<ScenarioCost>, true)}>
                          <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="totaal">Totaalbedrag</SelectItem>
                            <SelectItem value="per_m2">Per m²</SelectItem>
                          </SelectContent>
                        </Select>
                      </MobileFieldGroup>
                      <MobileFieldGroup label="m²-basis">
                        <RawNumberInput className="h-9" format="area" initialValue={numberToRaw(basis)} onRawChange={(raw) => updateCost(c.id, { m2_basis: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>, true)} onCommit={(raw) => updateCost(c.id, { m2_basis: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>)} />
                      </MobileFieldGroup>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                      {mode === 'totaal' ? (
                        <>
                          <MobileFieldGroup label="Bedrag totaal excl. btw (€)">
                            <RawNumberInput className="h-9" format="currency" initialValue={numberToRaw(c.amount)} onRawChange={(raw) => updateCost(c.id, { amount: parseRawNumber(raw) ?? 0 }, true)} onCommit={(raw) => updateCost(c.id, { amount: parseRawNumber(raw) ?? 0 })} />
                          </MobileFieldGroup>
                          <MobileFieldGroup label="€/m² (afgeleid)">
                            <div className="min-h-9 flex items-center rounded-md border bg-muted/30 px-3 py-2 text-sm font-mono-data">
                              {derivedPerM2 != null ? fmtEurPerM2(derivedPerM2) : 'Vul m²-basis in'}
                            </div>
                          </MobileFieldGroup>
                        </>
                      ) : (
                        <>
                          <MobileFieldGroup label="Bouwkosten per m² excl. btw (€)">
                            <RawNumberInput className="h-9" format="currency" initialValue={numberToRaw(perM2)} onRawChange={(raw) => updateCost(c.id, { amount_per_m2: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>, true)} onCommit={(raw) => updateCost(c.id, { amount_per_m2: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>)} />
                          </MobileFieldGroup>
                          <MobileFieldGroup label="Totaal excl. btw (afgeleid)">
                            <div className="min-h-9 flex items-center rounded-md border bg-muted/30 px-3 py-2 text-sm font-mono-data font-semibold">
                              {effective > 0 ? fmtEur(effective) : 'Vul €/m² en m²-basis in'}
                            </div>
                          </MobileFieldGroup>
                        </>
                      )}
                    </div>

                    {/* Btw-behandeling per kostenpost */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0 border-t pt-3">
                      <MobileFieldGroup label={<span className="inline-flex flex-wrap items-center gap-1 min-w-0">Btw-behandeling {showHelp && <HelpTooltip text="Btw wordt altijd informatief getoond. De behandeling bepaalt of btw als kosten meetelt in de totale investering. Niet verrekenbaar = incl. btw; volledig verrekenbaar = excl. btw; deels = handmatig deel; geen = geen btw van toepassing." />}</span>}>
                        <Select
                          value={vatTreatment}
                          onValueChange={(v) => updateCost(c.id, {
                            vat_treatment: v,
                            vat_applicable: v !== 'geen' && v !== 'verrekenbaar',
                            vat_percentage: v === 'pct_21' ? 21 : v === 'pct_9' ? 9 : (v === 'handmatig' ? (vatPctField ?? 21) : (vatPctField ?? null)),
                          } as unknown as Partial<ScenarioCost>, true)}
                        >
                          <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pct_21">{VAT_TREATMENT_LABELS.pct_21}</SelectItem>
                            <SelectItem value="pct_9">{VAT_TREATMENT_LABELS.pct_9}</SelectItem>
                            <SelectItem value="verrekenbaar">{VAT_TREATMENT_LABELS.verrekenbaar}</SelectItem>
                            <SelectItem value="handmatig">{VAT_TREATMENT_LABELS.handmatig}</SelectItem>
                            <SelectItem value="geen">{VAT_TREATMENT_LABELS.geen}</SelectItem>
                          </SelectContent>
                        </Select>
                      </MobileFieldGroup>
                      {vatTreatment === 'handmatig' && (
                        <>
                          <MobileFieldGroup label="Btw-percentage handmatig (%)">
                            <RawNumberInput className="h-9" initialValue={numberToRaw(vatPctField)} onRawChange={(raw) => updateCost(c.id, { vat_percentage: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>, true)} onCommit={(raw) => updateCost(c.id, { vat_percentage: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>)} />
                          </MobileFieldGroup>
                          <MobileFieldGroup label="Btw-bedrag handmatig (€)" helper="Overschrijft het percentage als ingevuld.">
                            <RawNumberInput className="h-9" format="currency" initialValue={numberToRaw(vatManual)} onRawChange={(raw) => updateCost(c.id, { vat_amount_manual: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>, true)} onCommit={(raw) => updateCost(c.id, { vat_amount_manual: parseRawNumber(raw) } as unknown as Partial<ScenarioCost>)} />
                          </MobileFieldGroup>
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0 border-t pt-3">
                      <MobileFieldGroup
                        label="Betrouwbaarheid kostenpost"
                        helper="Hoog = projectspecifieke begroting, offerte of contract gecontroleerd. Leg de bron en datum in het veld hiernaast vast."
                      >
                        <Select
                          value={c.reliability_status ?? '__niet_beoordeeld__'}
                          onValueChange={(v) => updateCost(c.id, {
                            reliability_status: v === '__niet_beoordeeld__' ? null : v,
                          } as Partial<ScenarioCost>, true)}
                        >
                          <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__niet_beoordeeld__">Niet beoordeeld</SelectItem>
                            <SelectItem value="laag">Laag — globale werkhypothese</SelectItem>
                            <SelectItem value="middel">Middel — onderbouwde referentie</SelectItem>
                            <SelectItem value="hoog">Hoog — projectspecifiek gecontroleerd</SelectItem>
                          </SelectContent>
                        </Select>
                      </MobileFieldGroup>
                      <MobileFieldGroup
                        label="Bron / onderbouwing"
                        helper="Bijvoorbeeld: aannemersbegroting d.d. 15-07-2026, offerte X of eigen raming met uitgangspunten."
                        className="md:col-span-2"
                      >
                        <RawTextInput
                          className="h-9"
                          initialValue={c.notes ?? ''}
                          placeholder="Bron, datum en korte scope van deze kostenpost"
                          onRawChange={(raw) => updateCost(c.id, { notes: raw.trim() || null }, true)}
                          onCommit={(raw) => updateCost(c.id, { notes: raw.trim() || null })}
                        />
                      </MobileFieldGroup>
                    </div>

                    {/* Btw-opbouw per kostenpost — altijd zichtbaar */}
                    <div className="rounded-md border bg-muted/20 p-3 text-xs space-y-1">
                      <div className="flex justify-between"><span className="text-muted-foreground">Bouwkosten excl. btw</span><span className="font-mono-data">{fmtEur(bd.exVat)}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">+ Onvoorzien ({unforeseenPct}%)</span><span className="font-mono-data">{fmtEur(bd.unforeseen)}</span></div>
                      <div className="flex justify-between border-t pt-1"><span>Subtotaal excl. btw, incl. onvoorzien</span><span className="font-mono-data">{fmtEur(bd.subtotalExVat)}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Btw {bd.vatRate}% (informatief)</span><span className="font-mono-data">{fmtEur(bd.vatAmountInformational)}</span></div>
                      <div className="flex justify-between border-t pt-1"><span>Bouwkosten incl. btw (informatief)</span><span className="font-mono-data">{fmtEur(bd.totalInclVat)}</span></div>
                      <div className="flex justify-between pt-1"><span className="text-muted-foreground">Btw-behandeling</span><span>{VAT_TREATMENT_LABELS[bd.treatment]}</span></div>
                      <div className="flex justify-between border-t pt-1 font-semibold"><span>Meegenomen in investering</span><span className="font-mono-data">{fmtEur(bd.includedInInvestment)}</span></div>
                    </div>
                  </div>
                  );
                })}

                {/* Totaaloverzicht alle kostenposten */}
                {(() => {
                  const unforeseenPct = Number(s.unforeseen_percentage ?? 0);
                  let totalDirect = 0, totalInformationalVat = 0, totalInclVatInformational = 0, includedVat = 0;
                  for (const cost of draftCosts) {
                    const b = computeCostBreakdown(cost, unforeseenPct);
                    totalDirect += b.exVat;
                    totalInformationalVat += b.vatAmountInformational;
                    totalInclVatInformational += b.totalInclVat;
                    includedVat += b.vatAmountIncluded;
                  }
                  const unforeseenEur = Math.round((totalDirect * unforeseenPct) / 100);
                  const subtotalExVat = totalDirect + unforeseenEur;
                  return (
                    <div className="rounded-md border bg-card p-3 text-xs space-y-1">
                      <div className="flex justify-between"><span className="text-muted-foreground">Subtotaal bouwkosten excl. btw</span><span className="font-mono-data">{fmtEur(totalDirect)}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">+ Onvoorzien ({unforeseenPct}%)</span><span className="font-mono-data">{fmtEur(unforeseenEur)}</span></div>
                      <div className="flex justify-between border-t pt-1"><span>Subtotaal incl. onvoorzien, excl. btw</span><span className="font-mono-data">{fmtEur(subtotalExVat)}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Btw totaal (informatief)</span><span className="font-mono-data">{fmtEur(totalInformationalVat)}</span></div>
                      <div className="flex justify-between"><span>Bouwkosten incl. btw (informatief)</span><span className="font-mono-data">{fmtEur(totalInclVatInformational)}</span></div>
                      <div className="flex justify-between border-t pt-1"><span className="text-muted-foreground">Btw meegenomen als kosten</span><span className="font-mono-data">{fmtEur(includedVat)}</span></div>
                      <div className="flex justify-between border-t pt-1 font-semibold"><span>Meegenomen in totale investering</span><span className="font-mono-data">{fmtEur(outputs.totalCosts)}</span></div>
                    </div>
                  );
                })()}

                {showHelp && (
                  <BerekeningUitleg>
                    Bouwkosten worden standaard <strong>exclusief btw</strong> ingevoerd. Onvoorzien wordt over de exclusieve bouwkosten berekend. Btw kan per kostenpost worden meegenomen (21%, 9%, handmatig of verrekenbaar). De gekozen behandeling werkt door in totale investering, maximale bieding, ROI, nettomarge, scenariovergelijking en auditrapport.
                    Bij btw-belaste exploitatie of verrekenbare btw kan btw mogelijk niet als kostenpost worden meegenomen — controleer dit bij twijfel fiscaal.
                  </BerekeningUitleg>
                )}
              </div>
            </Section>

            {/* 6. Componenten / units */}
            <SectionGroup step={num('componenten')} title="Componenten & strategie" hint="Per-unit invoer + verkoop-/houdstrategie" />
            <Section id="sec-componenten" title={`Componenten / units (${components.length})`} status={compStatus} {...sectionProps('sec-componenten')} source="Componenten" relevance={compRelevance}>

              <div className="pt-3 space-y-3">
                 {ovbMode === 'per_component' && (
                   <AcquisitionComponentsTable
                     components={acquisitionComponents}
                     links={acquisitionUnitLinks}
                     strategyUnits={sellOffUnits}
                     ovbPerComponent={outputs.ovbPerComponent}
                     purchasePrice={Number(s.purchase_price ?? 0)}
                     availability={acquisitionStructureStatus}
                     unavailableMessage={acquisitionStructureMessage}
                     onCreate={createAcquisitionComponent}
                     onUpdate={updateAcquisitionComponent}
                     onDelete={deleteAcquisitionComponent}
                     onSetLinks={setAcquisitionComponentLinks}
                   />
                 )}
                 <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t pt-3">
                   <p className="text-xs text-muted-foreground max-w-xl">
                     Projectcomponenten/rekenunits werken door in huur, WWS, toekomstige strategie, ontwikkelkosten en prijs per m². Zodra een aparte verkrijgingsstructuur bestaat, worden deze units niet meer voor OVB gebruikt.
                   </p>
                   <Button size="sm" variant="outline" onClick={addComponent} className="w-full sm:w-auto"><Plus className="h-3.5 w-3.5 mr-1" /> Projectcomponent</Button>
                 </div>
                {components.length === 0 && <p className="text-xs text-muted-foreground">Nog geen componenten.</p>}
                <ComponentenTable
                  components={components}
                   ovbPerComponent={hasSeparateAcquisitionStructure ? [] : outputs.ovbPerComponent}
                   ovbMode={hasSeparateAcquisitionStructure ? 'auto' : ovbMode}
                  sellOffUnitsCount={sellOffUnits.length}
                  updateComponent={updateComponent}
                  deleteComponent={deleteComponent}
                  bulkDeleteComponents={bulkDeleteComponents}
                />

              </div>
            </Section>


            {/* Componentstrategie per scenario — onderdeel van het Componenten-hoofdstuk */}
            <Section id="sec-strategie" title={`Componentstrategie (${sellOffUnits.length})`} status={strategyStatus} {...sectionProps('sec-strategie')} source="Componentstrategie" relevance={strategyRelevance}>
              <ComponentStrategyTable
                units={sellOffUnits}
                components={components}
                 onCreate={createStrategyUnit}
                onUpdate={updateStrategyUnit}
                onDelete={deleteStrategyUnit}
                onImport={importStrategyFromComponents}
              />
            </Section>



            {/* 7. WWS / huursegmentanalyse */}
            <SectionGroup step={num('wws')} title="WWS / huursegment" hint="Puntentelling en huursegment per woonunit" />
            <Section id="sec-wws" title={`WWS / huursegmentanalyse (${wwsUnits.length})`} status={wwsStatus} {...sectionProps('sec-wws')} hidden={!hasResidential && wwsUnits.length === 0} source="WWS" relevance={wwsRelevance}>

              <div className="pt-3 space-y-3">
                {(() => {
                  const wwsModeCtx = { scenario: s, components, strategyUnits: sellOffUnits, wwsUnits };
                  const suggestion = suggestWwsMode(wwsModeCtx);
                  const scenarioOverride = (s as unknown as { wws_mode_default?: WwsMode | null }).wws_mode_default ?? null;
                  const effective = scenarioOverride ?? suggestion.mode;
                  const tone =
                    effective === 'volledig_vereist' ? 'border-destructive/40 bg-destructive/5 text-destructive'
                    : effective === 'indicatief' ? 'border-amber-500/40 bg-amber-500/5 text-amber-800 dark:text-amber-200'
                    : 'border-muted bg-muted/40 text-muted-foreground';
                  return (
                    <div className={`rounded-md border px-3 py-2 text-xs space-y-2 ${tone}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">Scenario-modus WWS:</span>
                        <Select
                          value={scenarioOverride ?? '__auto__'}
                          onValueChange={(v) => patch({ wws_mode_default: v === '__auto__' ? null : v } as unknown as Partial<Scenario>)}
                        >
                          <SelectTrigger className="h-7 w-auto min-w-[180px] text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__auto__">Auto — {WWS_MODE_LABEL[suggestion.mode]}</SelectItem>
                            <SelectItem value="niet_nodig">{WWS_MODE_LABEL.niet_nodig}</SelectItem>
                            <SelectItem value="indicatief">{WWS_MODE_LABEL.indicatief}</SelectItem>
                            <SelectItem value="volledig_vereist">{WWS_MODE_LABEL.volledig_vereist}</SelectItem>
                          </SelectContent>
                        </Select>
                        <span className="text-[11px] opacity-80">({scenarioOverride ? 'handmatig' : 'voorgesteld'})</span>
                      </div>
                      <div className="opacity-90">{WWS_MODE_DESCRIPTION[effective]}</div>
                      {suggestion.reasons.length > 0 && (
                        <div className="text-[11px] opacity-80">Reden voorstel: {suggestion.reasons.join(' ')}</div>
                      )}
                      {effective !== 'volledig_vereist' && (
                        <div className="text-[11px] opacity-80">De huidige WWS V1-berekening is altijd indicatief. Voor harde biedingen op verhuur is een Huurcommissie-check vereist.</div>
                      )}
                    </div>
                  );
                })()}
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto sm:justify-end flex-wrap">

                  {components.some((c) => c.component_type === 'woning' || c.component_type === 'appartement') && wwsUnits.length === 0 && (
                    <Button size="sm" variant="outline" onClick={createWwsFromComponents} className="w-full sm:w-auto">Maak WWS-units uit wooncomponenten</Button>
                  )}
                  {wwsUnits.length > 0 && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setWwsBulkOpen(true)} className="w-full sm:w-auto">
                        <ListChecks className="h-3.5 w-3.5 mr-1" /> Bulk invullen
                      </Button>
                      <Button size="sm" variant="outline" onClick={recomputeSelectedWwsUnits} disabled={selectedWwsIds.size === 0} className="w-full sm:w-auto">
                        <RotateCw className="h-3.5 w-3.5 mr-1" /> Herbereken geselecteerd ({selectedWwsIds.size})
                      </Button>
                      <Button size="sm" variant="outline" onClick={recomputeAllWwsUnits} className="w-full sm:w-auto">Herbereken WWS-units</Button>
                    </>
                  )}
                  <Button size="sm" variant="outline" onClick={addWwsUnit} className="w-full sm:w-auto"><Plus className="h-3.5 w-3.5 mr-1" /> Woonunit</Button>
                </div>
                {wwsUnits.length === 0 && <p className="text-xs text-muted-foreground">Voeg een woonunit toe om indicatieve WWS-punten en het huursegment te bepalen.</p>}
                <WwsUnitsTable
                  scenario={s}
                  components={components}
                  strategyUnits={sellOffUnits}
                  wwsUnits={wwsUnits}
                  euroPerPoint={Number((taxSettings as { wws_euro_per_point?: number } | null)?.wws_euro_per_point ?? 6)}
                  selectedIds={selectedWwsIds}
                  toggleSelect={toggleWwsSelect}
                  updateWwsUnit={updateWwsUnit}
                  deleteWwsUnit={deleteWwsUnit}
                  recomputeWwsUnit={recomputeWwsUnit}
                />

                {showHelp && (
                  <BerekeningUitleg>
                    WWS-puntenberekening is in V1 indicatief. Officiële WWS-toetsing blijft nodig. Segmenten: ≤143 punten sociaal, 144–186 middenhuur, ≥187 vrije sector.
                  </BerekeningUitleg>
                )}

                <BulkFillDialog
                  open={wwsBulkOpen}
                  onOpenChange={setWwsBulkOpen}
                  title="Bulk invullen — WWS-units"
                  fields={[
                    { key: 'energy_label', label: 'Energielabel', kind: 'select', options: ['A++++','A+++','A++','A+','A','B','C','D','E','F','G'].map((v) => ({ value: v, label: v })) },
                    { key: 'independent_unit', label: 'Stelsel', kind: 'select', options: [{ value: 'zelfstandig', label: 'Zelfstandig' }, { value: 'onzelfstandig', label: 'Onzelfstandig (kamer)' }] },
                    { key: 'woz_value', label: 'WOZ-waarde (€)', kind: 'number', suffix: '€' },
                    { key: 'current_monthly_rent', label: 'Maandhuur (€)', kind: 'number', suffix: '€' },
                    { key: 'living_area_m2', label: 'Woonoppervlakte (m²)', kind: 'number', suffix: 'm²' },
                  ] as BulkField[]}
                  units={wwsUnits.map((u) => ({ id: u.id, label: u.unit_name || 'Woonunit' }))}
                  selectedIds={selectedWwsIds}
                  scopes={['all', 'selected', 'empty']}
                  getValue={(unitId, key) => {
                    const u = wwsUnits.find((x) => x.id === unitId);
                    if (!u) return null;
                    return (u as unknown as Record<string, unknown>)[key];
                  }}
                  apply={async (unitId, key, value) => {
                    let patch: Partial<WwsUnit> = {};
                    if (key === 'independent_unit') patch = { independent_unit: value === 'zelfstandig' } as Partial<WwsUnit>;
                    else patch = { [key]: value } as Partial<WwsUnit>;
                    await updateWwsUnit(unitId, patch);
                  }}
                />
              </div>
            </Section>




            {/* 8. Onderbouwing & betrouwbaarheid */}
            <SectionGroup step={num('onderbouwing')} title="Onderbouwing & audit" hint="Aannames, score-uitleg en notities" />

            {/* 4D: Audit-zijpaneel — compacte samenvatting + bronnen */}
            <AuditSidePanel
              outputs={outputs}
              items={nogTeControleren}
              sources={{
                componenten: components.length,
                strategie: sellOffUnits.length,
                wws: wwsUnits.length,
                handmatig: manualZeroSet.size,
                scenario: 1,
              }}
            />
            <Section id="sec-onderbouwing" title="Onderbouwing & betrouwbaarheid" status={onderbouwingStatus} {...sectionProps('sec-onderbouwing')} source="Scenario" relevance={blockerCount + warningCount > 0 ? 'aandacht' : 'informatief'}>
              <div className="pt-3 space-y-3">
                <BetrouwbaarheidsOpbouw assessment={reliabilityAssessment} onAction={navigateToValidationAction} />
                <p className="text-xs text-muted-foreground">De concrete herstelacties staan bovenaan het scenario. Gebruik daar “Ga naar…” om direct naar de juiste invoer te springen.</p>
                {manualZeroSet.size > 0 && (
                  <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{manualZeroSet.size}</span> veld(en) bewust op € 0 gezet: <span className="font-mono">{Array.from(manualZeroSet).join(', ')}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                  <MobileFieldGroup label="MJOP aanwezig">
                    <Select value={s.mjop_present ?? 'onbekend'} onValueChange={(v) => patch({ mjop_present: v })}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(MJOP_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Betrouwbaarheid aannames">
                    <Select value={s.assumptions_reliability ?? 'middel'} onValueChange={(v) => patch({ assumptions_reliability: v })}>
                      <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(RELIABILITY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                    </Select>
                  </MobileFieldGroup>
                  <div className="flex items-center gap-3 min-w-0 rounded-md border bg-muted/20 p-3 md:pt-6 md:border-0 md:bg-transparent md:p-0">
                    <Switch checked={!!s.contract_checked} onCheckedChange={(v) => patch({ contract_checked: v })} />
                    <Label className="cursor-pointer leading-snug whitespace-normal break-words">Contractduur gecontroleerd</Label>
                  </div>
                  <div className="flex items-center gap-3 min-w-0 rounded-md border bg-muted/20 p-3 md:pt-6 md:border-0 md:bg-transparent md:p-0">
                    <Switch checked={!!s.service_costs_checked} onCheckedChange={(v) => patch({ service_costs_checked: v })} />
                    <Label className="cursor-pointer leading-snug whitespace-normal break-words">Servicekosten gecontroleerd</Label>
                  </div>
                  <div className="flex items-center gap-3 min-w-0 rounded-md border bg-muted/20 p-3 md:pt-6 md:border-0 md:bg-transparent md:p-0">
                    <Switch checked={!!s.incentive_reserve} onCheckedChange={(v) => patch({ incentive_reserve: v })} />
                    <Label className="cursor-pointer leading-snug whitespace-normal break-words">Incentive-reserve meegenomen</Label>
                  </div>
                  <MobileFieldGroup label="Bron / onderbouwing aannames" className="md:col-span-2 lg:col-span-3">
                    <TextInput value={s.assumptions_source} onRawChange={markDirtyFromRaw} onChange={(value) => patch({ assumptions_source: value })} placeholder="bv. huurcontracten, MJOP, marktreport, ..." />
                  </MobileFieldGroup>
                  <MobileFieldGroup label="Reden profielkeuze" className="md:col-span-2 lg:col-span-3">
                    <TextInput value={s.assumption_profile_reason} onRawChange={markDirtyFromRaw} onChange={(value) => patch({ assumption_profile_reason: value })} placeholder="Waarom dit profiel?" />
                  </MobileFieldGroup>
                </div>
              </div>
            </Section>

            {/* 9. Score-uitleg */}
            <Section id="sec-score" title="Score-uitleg" status={scoreStatus} {...sectionProps('sec-score')} source="Berekening" relevance="informatief">
              <div className="pt-3 text-xs leading-relaxed space-y-3">
                <div>
                  <p className="font-medium text-foreground">{outputs.scoreLabel}</p>
                  <p className="text-muted-foreground">{outputs.scoreReason}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="font-medium text-foreground mb-1">Positief</p>
                    <ul className="space-y-1 text-muted-foreground">
                      {outputs.scorePositivePoints.length > 0
                        ? outputs.scorePositivePoints.map((p, i) => <li key={i}>• {p}</li>)
                        : <li>• Nog geen positief punt berekend.</li>}
                    </ul>
                  </div>
                  <div>
                    <p className="font-medium text-foreground mb-1">Aandachtspunten</p>
                    <ul className="space-y-1 text-muted-foreground">
                      {outputs.scoreAttentionPoints.length > 0
                        ? outputs.scoreAttentionPoints.map((p, i) => <li key={i}>• {p}</li>)
                        : <li>• Geen directe aandachtspunten.</li>}
                    </ul>
                  </div>
                </div>
                {outputs.warnings.length > 0 && (
                  <div className="text-amber-700 dark:text-amber-300 space-y-1">
                    {outputs.warnings.map((w, i) => <p key={i}>⚠ {w}</p>)}
                  </div>
                )}
              </div>
            </Section>

            {/* 10. Notities */}
            <Section id="sec-notities" title="Notities" status={notitiesStatus} {...sectionProps('sec-notities')} source="Handmatig" relevance="informatief">
              <div className="pt-3">
                <RawTextarea
                  initialValue={s.notes ?? ''}
                  onRawChange={markDirtyFromRaw}
                  onCommit={(value) => patch({ notes: value || null })}
                  placeholder="Eigen aantekeningen bij dit scenario..."
                  rows={8}
                  className="min-h-[200px] resize-y leading-relaxed"

                />
              </div>

            </Section>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
