import { RefreshCw } from 'lucide-react';
import { dashboardSourceStatus, findDashboardDeal } from '@/lib/dashboard/liveStatus';
import DashboardSourceNotice from '@/components/dashboard/DashboardSourceNotice';
import { BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import BitoAiProactivePanel from '@/components/bito-ai/BitoAiProactivePanel';
import {BEZICHTIGINGEN_V1_ENABLED} from '@/lib/bezichtigingen/feature';
import DashboardBezichtigingen from '@/components/dashboard/DashboardBezichtigingen';
import { effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { useEffect, useMemo, useState } from 'react';
import TaskRow from '@/components/tasks/TaskRow';
import TaakAfrondenDialog from '@/components/forms/TaakAfrondenDialog';
import TaakFormDialog from '@/components/forms/TaakFormDialog';
import DashboardKengetallen from '@/components/dashboard/DashboardKengetallen';
import DashboardWerklijst from '@/components/dashboard/DashboardWerklijst';
import ConnectSellerFollowup from '@/components/portal/ConnectSellerFollowup';
import DashboardAandacht from '@/components/dashboard/DashboardAandacht';
import DashboardAandachtCentrum from '@/components/dashboard/DashboardAandachtCentrum';
import {projectActionCenter} from '@/lib/dashboard/actionCenter';
import OpvolgingPlannenDialog from '@/components/dashboard/OpvolgingPlannenDialog';
import DashboardLopendeTransacties from '@/components/dashboard/DashboardLopendeTransacties';
import { bepaalLopendeTransacties } from '@/lib/dashboard/lopendeTransacties';
import { useBiedingen } from '@/hooks/useBiedingen';
import { bepaalAandacht, type AandachtItem } from '@/lib/dashboard/aandacht';
import { useTaskRowActions } from '@/hooks/useTaskRowActions';
import { berekenAanbodvolume } from '@/lib/dashboard/aanbodvolume';
import { useDataStore } from '@/hooks/useDataStore';
import { useDashboardV2Sources } from '@/hooks/useDashboardV2Sources';
import { parseDashboardObjects, parseDashboardStages, projectDashboardFees } from '@/lib/dashboard/dashboardV2SourceProof';
import { projectCommercialDashboardPipeline } from '@/lib/dashboard/commercialDashboardPipeline';
import DashboardObjectPipeline from '@/components/dashboard/DashboardObjectPipeline';
import DashboardFeeMonths from '@/components/dashboard/DashboardFeeMonths';
import type { DashboardStatus } from '@/lib/dashboard/liveStatus';
import {
  getAllMatchesFromData,
  VOLGENDE_ACTIE_LABELS,
} from '@/data/mock-data';
import type { Taak } from '@/data/mock-data';
import PageHeader from '@/components/PageHeader';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import {
  listTaskPlanning,
  taskPlanningMap,
  type TaskPlanningMeta,
} from '@/lib/tasks/planning';
import {
  groupTodayWork,
  localDateKey,
  planningForTask,
} from '@/lib/tasks/workView';




/* ------------------------------------------------------------------ */
/* Main page                                                           */
/* ------------------------------------------------------------------ */

export default function DashboardPage() {
  const store = useDataStore();
  const { objecten, deals, taken } = store;
  const [nu, setNu] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNu(new Date());
    const interval = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', update); };
  }, []);
  const vandaagKey = localDateKey(nu);
  const dashboardSources = useDashboardV2Sources();
  const dashboardObjects = useMemo(()=>parseDashboardObjects(dashboardSources.snapshot.objects),[dashboardSources.snapshot.objects]);
  const dashboardStages = useMemo(()=>parseDashboardStages(dashboardSources.snapshot.definitions,dashboardSources.snapshot.stages),[dashboardSources.snapshot.definitions,dashboardSources.snapshot.stages]);
  const biedingen=useBiedingen({all:true});
  const pipeline=useMemo(()=>projectCommercialDashboardPipeline(dashboardObjects,dashboardStages,{complete:!biedingen.loading&&!biedingen.error,offers:biedingen.items}),[dashboardObjects,dashboardStages,biedingen.items,biedingen.loading,biedingen.error]);
  const fees = useMemo(()=>projectDashboardFees(dashboardObjects,dashboardSources.snapshot.fees,nu),[dashboardObjects,dashboardSources.snapshot.fees,nu]);
  const objectStatus:DashboardStatus=dashboardSources.loading?'laden':dashboardObjects?'klaar':'fout';
  const pipelineStatus:DashboardStatus=dashboardSources.loading||biedingen.loading?'laden':pipeline?'klaar':'fout';
  const feeStatus:DashboardStatus=dashboardSources.loading?'laden':fees?'klaar':'fout';
  const [planningRows, setPlanningRows] = useState<TaskPlanningMeta[]>([]);
  const [planningStatus, setPlanningStatus] = useState<'laden' | 'klaar' | 'fout'>('laden');
  const [planningRevision, setPlanningRevision] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const planningReady = planningStatus === 'klaar';
  const [nieuweTaakOpen, setNieuweTaakOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPlanningStatus('laden');
    void listTaskPlanning(true)
      .then(rows => { if (!cancelled) {setPlanningRows(rows);setPlanningStatus('klaar');} })
      .catch(() => { if (!cancelled) setPlanningStatus('fout'); });
    return () => { cancelled = true; };
  }, [taken.length, planningRevision]);

  const planningById = useMemo(() => taskPlanningMap(planningRows), [planningRows]);
  const planningFor = (task: Taak) => planningForTask(task, planningById);
  const werklijst = useMemo(() => {
    const objectById=new Map(objecten.map(o=>[o.id,o]));
    const dealById=new Map(deals.map(d=>[d.id,d]));
    const prioriteit=(task:Taak)=>{
      const deal=task.dealId?dealById.get(task.dealId):undefined;
      const objectId=task.objectId??deal?.objectId;
      const relatieId=task.relatieId??deal?.relatieId;
      const kandidaat=objectId&&relatieId?store.pipelineKandidaten.find(k=>k.objectId===objectId&&k.relatieId===relatieId&&k.pipelineFase!=='afgevallen'&&k.pipelineFase!=='afgerond'):undefined;
      return effectieveCommercielePrioriteit(kandidaat?.commercielePrioriteit,objectId?objectById.get(objectId)?.commercielePrioriteit:undefined);
    };
    return groupTodayWork(taken, planningFor, nu,(a,b)=>vergelijkCommercielePrioriteit(prioriteit(a),prioriteit(b)));
  }, [taken, planningRows, objecten, deals, store.pipelineKandidaten, nu]);
  const { actions: taakActies, afrondenTaak, setAfrondenTaak } = useTaskRowActions({
    planningFor,
    setPlanningRows,
    returnTo: { path: '/', label: 'Dashboard', source: 'dashboard-werklijst' },
  });
  const renderWerklijstTaak = (task: Taak) => {
    const rel = task.relatieId ? store.getRelatieById(task.relatieId) : null;
    const deal = task.dealId ? store.getDealById(task.dealId) : null;
    const obj = task.objectId ? store.getObjectById(task.objectId) : (deal ? store.getObjectById(deal.objectId) : null);
    return (
      <TaskRow
        key={task.id}
        task={task}
        planning={planningFor(task)}
        now={nu}
        today={vandaagKey}
        relatie={rel ?? null}
        relatieNaam={rel ? getRelatieNaamCompact(rel, store.contactpersonen) : null}
        object={obj ?? null}
        deal={deal ?? null}
        actions={taakActies}
      />
    );
  };

  const actieveObjecten = useMemo(() => (dashboardObjects?.rows??[]).filter(o => !o.isArchived), [dashboardObjects]);
  const aanbodvolume = useMemo(() => berekenAanbodvolume(actieveObjecten), [actieveObjecten]);

  const matches = useMemo(() => getAllMatchesFromData(store.zoekprofielen, store.objecten, store.pipelineKandidaten), [store.zoekprofielen, store.objecten, store.pipelineKandidaten]);


  const [opvolgingVoor, setOpvolgingVoor] = useState<AandachtItem | null>(null);
  const aandacht = useMemo(() => bepaalAandacht({
    objecten,
    kandidaten: store.pipelineKandidaten,
    biedingen: biedingen.items,
    contactMoments: store.contactMoments,
    taken,
    deals,
    matches,
    aantalZoekprofielen: store.zoekprofielen.filter(z => z.status === 'actief').length,
    planDatumVoor: taak => planningById.get(taak.id)?.planDatum ?? null,
    relatieNaam: id => {
      const rel = store.getRelatieById(id);
      return rel ? getRelatieNaamCompact(rel, store.contactpersonen) : null;
    },
  }, nu), [store.relaties, store.contactpersonen, objecten, store.pipelineKandidaten, biedingen.items, store.contactMoments, taken, deals, matches, store.zoekprofielen, planningById, nu]);

  const lopendeTransacties = useMemo(() => bepaalLopendeTransacties({
    objecten,
    kandidaten: store.pipelineKandidaten,
    biedingen: biedingen.items,
    contactMoments: store.contactMoments,
    taken,
    planDatumVoor: taak => planningById.get(taak.id)?.planDatum ?? null,
    relatieNaam: id => {
      const rel = store.getRelatieById(id);
      return rel ? getRelatieNaamCompact(rel, store.contactpersonen) : null;
    },
    actieLabel: type => VOLGENDE_ACTIE_LABELS[type as keyof typeof VOLGENDE_ACTIE_LABELS] ?? null,
  }, nu), [store.relaties, store.contactpersonen, objecten, store.pipelineKandidaten, biedingen.items, store.contactMoments, taken, planningById, nu]);

  const source = dashboardSourceStatus({
    coreLoading: store.loading,
    coreReady: store.aiAttentionSourceReady === true,
    planning: planningStatus === 'klaar' && taken.some(task => !planningById.has(task.id)) ? 'fout' : planningStatus,
    bidsLoading: biedingen.loading,
    bidsError: Boolean(biedingen.error),
    feeLoading: dashboardSources.loading,
    feeError: feeStatus === 'fout',
  });

  const actionsReady=source.attention==='klaar'&&store.dashboardActionSourceReady===true&&planningRows.length===taken.length&&taken.every(t=>planningById.has(t.id));
  const actionRows=actionsReady?projectActionCenter({objects:objecten,candidates:store.pipelineKandidaten,bids:biedingen.items,tasks:taken,planning:planningById,workIds:new Set([...werklijst.achterstallig,...werklijst.doorgeschoven,...werklijst.vandaag].map(t=>t.id)),legacy:aandacht,now:nu,party:id=>{const rel=store.getRelatieById(id);return rel?getRelatieNaamCompact(rel,store.contactpersonen):null;}}):[];
  const vernieuw = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setNu(new Date());
    setOpvolgingVoor(null);
    setPlanningStatus('laden');
    setPlanningRevision(n => n + 1);
    try {
      await Promise.allSettled([store.refresh(), biedingen.refresh(), dashboardSources.refresh()]);
    } finally { setRefreshing(false); }
  };

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Dashboard"
        subtitle={<span className="capitalize">{nu.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
        actions={<button type="button" onClick={() => void vernieuw()} disabled={refreshing || store.loading || biedingen.loading || dashboardSources.loading || planningStatus === 'laden'}
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Vernieuwen
        </button>}
      />

      <DashboardKengetallen
        aanbodvolume={objectStatus === 'klaar' ? aanbodvolume : null}
        courtage={feeStatus === 'klaar' && fees ? fees.expectedCents / 100 : null}
        objectenZonderFee={feeStatus === 'klaar' ? fees?.activeWithoutFee ?? null : null}
        actieveObjecten={objectStatus === 'klaar' ? actieveObjecten.length : null}
        gerealiseerdeCourtage={feeStatus === 'klaar' && fees?.realizedCents != null ? fees.realizedCents / 100 : null}
        gerealiseerdOntbrekend={fees?.realizedMissing ?? 0}
        gerealiseerdJaar={fees?.year ?? Number(new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',year:'numeric'}).format(nu))}
        coreStatus={objectStatus}
        feeStatus={feeStatus}
      />

      <div className="grid gap-4 lg:gap-6 lg:grid-cols-2 items-start" data-testid="dashboard-v2-daily-work">
        <div className="min-w-0">
          {source.work === 'klaar'
            ? <DashboardWerklijst groups={werklijst} renderTask={renderWerklijstTaak} onNewTask={()=>setNieuweTaakOpen(true)} />
            : <DashboardSourceNotice title="Mijn werkzaamheden" status={source.work} />}
        </div>
        <div className="min-w-0">
          {source.attention === 'klaar'
            ? actionsReady ? <DashboardAandachtCentrum rows={actionRows} legacy={[...aandacht.items,...aandacht.onHold]} onPlan={setOpvolgingVoor} /> : <><DashboardSourceNotice title="Commercieel actiecentrum" status="fout" /><DashboardAandacht overzicht={aandacht} /></>
            : <DashboardSourceNotice title="Aandacht nodig" status={source.attention} />}
        </div>
      </div>
      <div className="grid gap-4 lg:gap-6 lg:grid-cols-2 items-start" data-testid="dashboard-v2-external-and-ai">
        <div className="space-y-4 min-w-0">
          <ConnectSellerFollowup/>
          {BEZICHTIGINGEN_V1_ENABLED&&<DashboardBezichtigingen/>}
        </div>
        {BITO_AI_V1_ENABLED&&<div className="min-w-0"><BitoAiProactivePanel aandacht={aandacht} work={werklijst} ready={source.attention === 'klaar' && planningReady}/></div>}
      </div>
      <DashboardObjectPipeline projection={pipeline} status={pipelineStatus}/>
      <div className="min-w-0" data-testid="dashboard-v2-trajectories">
        {source.attention === 'klaar'
          ? <DashboardLopendeTransacties overzicht={lopendeTransacties} dealFor={t => findDashboardDeal(t, deals)} />
          : <DashboardSourceNotice title="Lopende trajecten" status={source.attention} />}
      </div>

      <DashboardFeeMonths projection={fees} status={feeStatus}/>

      <OpvolgingPlannenDialog
        item={opvolgingVoor}
        onOpenChange={value => { if (!value) setOpvolgingVoor(null); }}
        onGepland={() => {
          setPlanningStatus('laden');
          setPlanningRevision(n => n + 1);
        }}
      />
      <TaakAfrondenDialog open={!!afrondenTaak} onOpenChange={value => { if (!value) setAfrondenTaak(null); }} taak={afrondenTaak} />
      <TaakFormDialog open={nieuweTaakOpen} onOpenChange={setNieuweTaakOpen}
        onSaved={()=>{
          setPlanningStatus('laden');
          setPlanningRevision(n => n + 1);
        }} />
    </div>
  );
}
