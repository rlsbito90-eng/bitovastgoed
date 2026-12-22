// Toont en beheert de centrale Object-lifecycle op ObjectDetailPage.
// - Objectstatus = beschikbaarheid van het object, direct wijzigbaar zonder edit-formulier
// - Trajectfase = commerciële voortgang in de Object Pipeline
// - Feeprognose = Objectniveau tot Preferred bidder / exclusiviteit
// - Deal fee supersedes Object forecast pas vanaf de echte transactiepositie

import { Link } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import { useObjectFeeForecast } from '@/hooks/useObjectFeeForecast';
import type { ObjectVastgoed } from '@/data/mock-data';
import { formatCurrency } from '@/data/mock-data';
import { Lock, Unlock, ExternalLink, GitBranch, Building2, Coins } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BrokerageForecastPlanner from './BrokerageForecastPlanner';
import BrokerageRegister,{type BrokerageRegisterProps} from './BrokerageRegister';
import BrokerageObjectPanel from './BrokerageObjectPanel';
import { NumberField } from '@/components/ui/number-field';
import { Input } from '@/components/ui/input';
import ObjectStatusInline from '@/components/object/ObjectStatusInline';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { nl } from 'date-fns/locale';
import { useState } from 'react';
import { useBiedingen } from '@/hooks/useBiedingen';
import { objectMoveSnapshot,objectMoveOptions,saveObjectBoardMove } from '@/lib/pipeline/objectBoardMove';
import { isObjectLane,objectLaneLabel,numberedLaneLabel } from '@/lib/pipeline/commercialPipelineV2';
import PhaseFollowup from './PhaseFollowup';

interface Props {
  object: ObjectVastgoed;
  // Deliberately absent in production until the reviewed host and session adapter exist.
  commercialRegister?:Omit<BrokerageRegisterProps,'objectId'|'askingPrice'>;
}

export default function ObjectPipelineFaseSectie({ object,commercialRegister }: Props) {
  const {
    getDefaultObjectPipeline, getStagesVoorPipeline,
    setObjectPipelineStage, updateObject, getDealsByObject, refresh, taken,
  } = useDataStore();


  const [bezig, setBezig] = useState(false);
  const [feeDirty, setFeeDirty] = useState(false);

  const pipeline = getDefaultObjectPipeline();
  const stages = pipeline ? getStagesVoorPipeline(pipeline.id) : [];
  const bids=useBiedingen({objectId:object.id});
  const commercial=objectMoveSnapshot(object,stages,{complete:!bids.loading&&!bids.error,offers:bids.items});
  const [commercialBusy,setCommercialBusy]=useState(false);
  async function changeCommercial(target:string){
    if(!commercial||!isObjectLane(target)||commercialBusy)return;
    setCommercialBusy(true);
    try{await saveObjectBoardMove(commercial,target);toast.success('Commerciële fase bijgewerkt');await refresh();}
    catch(error){toast.error(error instanceof Error?error.message:'Fase niet opgeslagen');}
    finally{setCommercialBusy(false);}
  }
  const huidigeStageId = object.pipelineStageId ?? stages[0]?.id;
  const huidigeStage = stages.find(s => s.id === huidigeStageId);
  const preferredBidderStage = stages.find(s => s.slug === 'preferred_bidder');
  const hasTransactionPosition = !!(
    huidigeStage && preferredBidderStage && huidigeStage.sortOrder >= preferredBidderStage.sortOrder
  );

  const {
    forecast,
    setForecast,
    loading: feeLoading,
    saving: feeSaving,
    save: saveFeeForecast,
  } = useObjectFeeForecast(object.id);

  // Oude CRM-Deals zijn vaak kandidaatregistraties. Alleen wanneer het Object
  // daadwerkelijk de transactiegrens heeft bereikt, mag de Deal fee leidend zijn.
  const actieveDealRecords = getDealsByObject(object.id).filter(d => !d.isArchived && !d.softDeletedAt);
  const heeftConcreteDeal = hasTransactionPosition && actieveDealRecords.length > 0;

  const saveFee = async () => {
    try {
      await saveFeeForecast(forecast);
      setFeeDirty(false);
      toast.success('Feeprognose opgeslagen');
    } catch (err: any) {
      toast.error(`Feeprognose opslaan mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };

  const setFeePct = (percentage?: number) => {
    const next = { ...forecast, percentage };
    if (percentage != null && object.vraagprijs != null) {
      next.bedrag = Math.round(object.vraagprijs * (percentage / 100));
    }
    setForecast(next);
    setFeeDirty(true);
  };

  const feeSection = (
    <div className="border-t border-border/50 pt-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <h2 className="section-title flex items-center gap-2">
            <Coins className="h-4 w-4" /> Feeprognose
          </h2>
          <p className="text-xs text-muted-foreground">
            Verwachte fee op Objectniveau tot er een echte transactiepositie ontstaat.
          </p>
        </div>
        {heeftConcreteDeal && (
          <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent">
            Deal fee is nu leidend
          </span>
        )}
      </div>

      {commercialRegister?<BrokerageRegister {...commercialRegister} objectId={object.id} askingPrice={object.vraagprijs} readOnly={!!object.isArchived}/>:<BrokerageObjectPanel objectId={object.id} askingPrice={object.vraagprijs} archived={!!object.isArchived}/>}
      <BrokerageForecastPlanner key={object.id+':'+String(object.vraagprijs??'')} price={object.vraagprijs} disabled={feeLoading||feeSaving||heeftConcreteDeal} hasExisting={forecast.percentage!=null||forecast.bedrag!=null||Boolean(forecast.structuur)} onApply={draft=>{setForecast(draft);setFeeDirty(true);}}/>
      {heeftConcreteDeal&&<p className="text-xs text-muted-foreground">De objectrekenhulp is niet leidend meer; beoordeel de concrete Dealfee afzonderlijk.</p>}
      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className="field-label block mb-1.5">Verwachte Bito-fee (%)</label>
          <NumberField
            decimals={2}
            value={forecast.percentage}
            disabled={feeLoading || feeSaving}
            onChange={setFeePct}
            placeholder="bv. 1,5"
          />
        </div>
        <div>
          <label className="field-label block mb-1.5">Verwachte Bito-fee (€ excl. btw)</label>
          <NumberField
            value={forecast.bedrag}
            disabled={feeLoading || feeSaving}
            onChange={bedrag => {
              setForecast({ ...forecast, bedrag });
              setFeeDirty(true);
            }}
            placeholder="bv. 15.000"
          />
        </div>
        <div>
          <label className="field-label block mb-1.5">Fee-structuur</label>
          <Input
            value={forecast.structuur ?? ''}
            disabled={feeLoading || feeSaving}
            onChange={e => {
              setForecast({ ...forecast, structuur: e.target.value || undefined });
              setFeeDirty(true);
            }}
            placeholder="bv. 1% koper, success fee"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-[11px] text-muted-foreground">
          {heeftConcreteDeal
            ? `Objectprognose ${forecast.bedrag != null ? formatCurrency(forecast.bedrag) : '—'} blijft referentie en telt niet mee; de concrete Deal fee is de rapportagebron.`
            : actieveDealRecords.length > 0
              ? 'Er bestaan nog legacy Deal-records uit het oude kandidaatmodel. Die overschrijven deze Objectfee niet vóór Preferred bidder / exclusiviteit.'
              : 'Rapportage gebruikt deze Objectfee als prognose. Vanaf Preferred bidder / exclusiviteit neemt uitsluitend de Deal fee het over.'}
        </p>
        <Button type="button" size="sm" onClick={saveFee} disabled={!feeDirty || feeSaving || feeLoading}>
          {feeSaving ? 'Opslaan…' : 'Feeprognose opslaan'}
        </Button>
      </div>
    </div>
  );

  if (!pipeline || stages.length === 0) {
    return (
      <>
        <section className="section-card p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="section-title flex items-center gap-2">
              <Building2 className="h-4 w-4" /> Beschikbaarheid
            </h2>
            <p className="text-xs text-muted-foreground">
              Objectstatus staat los van de commerciële trajectfase.
            </p>
          </div>
          <ObjectStatusInline object={object}/>
          <p className="text-sm text-muted-foreground">Geen actieve Object Pipeline geconfigureerd.</p>
          {feeSection}
        </section>
      </>
    );
  }

  const wijzig = async (nieuweStageId: string) => {
    if (!nieuweStageId || nieuweStageId === huidigeStageId) return;
    setBezig(true);
    try {
      await setObjectPipelineStage(object.id, nieuweStageId, { manual: true });
      toast.success('Trajectfase bijgewerkt en handmatig vastgezet');
    } catch (err: any) {
      toast.error(`Bijwerken mislukt: ${err.message ?? 'onbekende fout'}`);
    } finally {
      setBezig(false);
    }
  };

  const ontgrendel = async () => {
    setBezig(true);
    try {
      await updateObject(object.id, { pipelineStageLocked: false });
      toast.success('Automatisch volgen van kandidaatvoortgang hervat');
    } catch (err: any) {
      toast.error(`Ontgrendelen mislukt: ${err.message ?? 'onbekende fout'}`);
    } finally {
      setBezig(false);
    }
  };

  return (
    <>
      <section className="section-card p-5 sm:p-6 space-y-5">
        <div className="grid md:grid-cols-2 gap-5">
          <div className="space-y-3 md:pr-5 md:border-r md:border-border/60">
            <div className="space-y-1">
              <h2 className="section-title flex items-center gap-2">
                <Building2 className="h-4 w-4" /> Beschikbaarheid
              </h2>
              <p className="text-xs text-muted-foreground">
                Staat los van Dealflow en kan hier direct worden gewijzigd.
              </p>
            </div>

            <ObjectStatusInline object={object}/>
          </div>

          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h2 className="section-title flex items-center gap-2">
                  <GitBranch className="h-4 w-4" /> Technische mijlpaal
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pipeline: <span className="font-medium text-foreground">{pipeline.name}</span>
                </p>
              </div>
              <Link
                to="/pipeline"
                className="shrink-0 inline-flex items-center gap-1 text-xs text-accent hover:underline"
              >
                Bekijk in Pipeline <ExternalLink className="h-3 w-3" />
              </Link>
            </div>

            {commercial&&<div className="space-y-2 rounded-lg border border-border p-3">
              <label className="field-label block" htmlFor="commercial-object-phase">Commerciële fase</label>
              <select id="commercial-object-phase" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" disabled={commercialBusy} value={commercial.lane} onChange={e=>void changeCommercial(e.target.value)}>
                <option value={commercial.lane}>{objectLaneLabel(commercial.lane)}</option>
                {objectMoveOptions(commercial).map(l=><option key={l.id} value={l.id}>{numberedLaneLabel('object',l)}</option>)}
              </select>
              {commercial.manualLane===commercial.lane&&<PhaseFollowup key={commercial.lane} snapshot={commercial} tasks={taken.filter(t=>t.objectId===object.id)} refresh={refresh}/>}
            </div>}
            <div className="flex flex-wrap items-center gap-3">
              {huidigeStage ? (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium border rounded-full"
                  style={huidigeStage.color ? { borderColor: huidigeStage.color, color: huidigeStage.color } : undefined}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: huidigeStage.color ?? 'currentColor' }}
                  />
                  {huidigeStage.name}
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">Geen fase ingesteld</span>
              )}

              {object.pipelineStageLocked ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 bg-warning/10 text-warning border border-warning/30 rounded-full">
                  <Lock className="h-3 w-3" /> Handmatig vastgezet
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 bg-muted text-muted-foreground rounded-full">
                  <Unlock className="h-3 w-3" /> Volgt kandidaten automatisch
                </span>
              )}

              {object.pipelineUpdatedAt && (
                <span className="text-xs text-muted-foreground">
                  Laatste fase-update: {format(new Date(object.pipelineUpdatedAt), "d MMM yyyy 'om' HH:mm", { locale: nl })}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
              <div>
                <label className="field-label block mb-1.5">Fase wijzigen</label>
                <select
                  className="h-10 w-full px-3 rounded-md border border-input bg-background text-sm"
                  value={huidigeStageId ?? ''}
                  disabled={bezig}
                  onChange={e => wijzig(e.target.value)}
                >
                  {!huidigeStageId && <option value="">— Kies een fase —</option>}
                  {stages.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              {object.pipelineStageLocked && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bezig}
                  onClick={ontgrendel}
                  className="gap-1.5"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Automatisch volgen hervatten
                </Button>
              )}
            </div>
          </div>
        </div>

        {feeSection}

        <p className="text-[11px] text-muted-foreground border-t border-border/50 pt-3">
          Handmatig wijzigen van de trajectfase vergrendelt alleen de commerciële voortgang. De Objectstatus blijft een afzonderlijke beschikbaarheidsstatus.
        </p>
      </section>
    </>
  );
}
