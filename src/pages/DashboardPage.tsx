import {BEZICHTIGINGEN_V1_ENABLED} from '@/lib/bezichtigingen/feature';
import DashboardBezichtigingen from '@/components/dashboard/DashboardBezichtigingen';
import { effectieveCommercielePrioriteit, vergelijkCommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { useEffect, useMemo, useState } from 'react';
import TaskRow from '@/components/tasks/TaskRow';
import TaakAfrondenDialog from '@/components/forms/TaakAfrondenDialog';
import TaakFormDialog from '@/components/forms/TaakFormDialog';
import DashboardCockpitSignals from '@/components/dashboard/DashboardCockpitSignals';
import DashboardCockpitCharts from '@/components/dashboard/DashboardCockpitCharts';
import { komendeBodGeldigheid, gerealiseerdeCourtagePerMaand, lopendeFaseVerdeling } from '@/lib/dashboard/cockpit';
import DashboardKengetallen from '@/components/dashboard/DashboardKengetallen';
import DashboardWerklijst from '@/components/dashboard/DashboardWerklijst';
import ConnectSellerFollowup from '@/components/portal/ConnectSellerFollowup';
import { toast } from 'sonner';
import ContactMomentFormDialog from '@/components/forms/ContactMomentFormDialog';
import AandachtReviewDialog from '@/components/dashboard/AandachtReviewDialog';
import { useAandachtReview } from '@/hooks/useAandachtReview';
import { reviewDatumGeldig, verdeelAandacht, type AandachtReview } from '@/lib/dashboard/aandachtReview';
import DashboardAandacht from '@/components/dashboard/DashboardAandacht';
import OpvolgingPlannenDialog from '@/components/dashboard/OpvolgingPlannenDialog';
import DashboardLopendeTransacties from '@/components/dashboard/DashboardLopendeTransacties';
import { bepaalLopendeTransacties, MAX_LOPENDE_TRANSACTIES } from '@/lib/dashboard/lopendeTransacties';
import { useBiedingen } from '@/hooks/useBiedingen';
import { bepaalAandacht, type AandachtItem } from '@/lib/dashboard/aandacht';
import { useTaskRowActions } from '@/hooks/useTaskRowActions';
import { buildCockpitMetrics } from '@/lib/dashboard/cockpitMetrics';
import { useDataStore } from '@/hooks/useDataStore';
import { useUnifiedFeeReporting } from '@/hooks/useUnifiedFeeReporting';
import {
  getAllMatchesFromData,
  VOLGENDE_ACTIE_LABELS,
} from '@/data/mock-data';
import type { Taak } from '@/data/mock-data';
import PageHeader from '@/components/PageHeader';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import {
  listTaskPlanning,
  getTaskPlanning,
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
  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{const tick=()=>setClock(new Date());const timer=window.setInterval(tick,15000);window.addEventListener('focus',tick);return()=>{window.clearInterval(timer);window.removeEventListener('focus',tick);};},[]);
  const nu = clock;
  const reviews=useAandachtReview();
  const [contactVoor,setContactVoor]=useState<AandachtItem|null>(null);
  const [reviewVoor,setReviewVoor]=useState<{item:AandachtItem;mode:'wachten'|'uitgesteld'}|null>(null);
  const unifiedFees = useUnifiedFeeReporting(nu.getFullYear());
  const [planningRows, setPlanningRows] = useState<TaskPlanningMeta[]>([]);
  const [nieuweTaakOpen, setNieuweTaakOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listTaskPlanning()
      .then(rows => { if (!cancelled) setPlanningRows(rows); })
      .catch(error => console.error('Dashboard taakplanning laden mislukt', error));
    return () => { cancelled = true; };
  }, [taken.length]);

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
  }, [taken, planningRows, objecten, deals, store.pipelineKandidaten,nu]);
  const { actions: taakActies, afrondenTaak, setAfrondenTaak } = useTaskRowActions({
    planningFor,
    setPlanningRows,
    returnTo: { path: '/', label: 'Dashboard', source: 'dashboard-werklijst' },
  });
  const vandaagKey = localDateKey(nu);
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
        compact
      />
    );
  };

  const actieveObjecten = useMemo(() => objecten.filter(o => !o.isArchived), [objecten]);


  const matches = useMemo(() => getAllMatchesFromData(store.zoekprofielen, store.objecten, store.pipelineKandidaten), [store.zoekprofielen, store.objecten, store.pipelineKandidaten]);

  const biedingen = useBiedingen({ all: true });
  const [opvolgingVoor, setOpvolgingVoor] = useState<AandachtItem | null>(null);
  const rawAandacht = useMemo(() => bepaalAandacht({
    objecten,
    kandidaten: store.pipelineKandidaten,
    biedingen: biedingen.items,
    contactMoments: store.contactMoments,
    taken,
    deals,
    matches,
    aantalZoekprofielen: store.zoekprofielen.filter(z => z.status === 'actief').length,
    toonGepland:reviews.ready,
    planDatumVoor: taak => planningById.get(taak.id)?.planDatum ?? null,
    relatieNaam: id => {
      const rel = store.getRelatieById(id);
      return rel ? getRelatieNaamCompact(rel, store.contactpersonen) : null;
    },
  }, nu), [store.relaties, store.contactpersonen, objecten, store.pipelineKandidaten, biedingen.items, store.contactMoments, taken, deals, matches, store.zoekprofielen, planningById, nu, reviews.ready]);
  const aandacht=verdeelAandacht(rawAandacht,reviews.rows,nu);
  const saveReview=async(r:AandachtReview)=>{
    const item=rawAandacht.items.find(i=>i.objectId===r.objectId);
    if(!item||item.beoordeling?.sleutel!==r.sleutel||!r.reviewOn||!reviewDatumGeldig(item,r.reviewOn,new Date())||biedingen.loading||biedingen.error||store.loading)throw Error('Signaal gewijzigd');
    await reviews.save(r);toast.success('Beoordeling opgeslagen');
  };

  const alleLopendeTransacties = useMemo(() => bepaalLopendeTransacties({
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
  }, nu, Number.POSITIVE_INFINITY), [store.relaties, store.contactpersonen, objecten, store.pipelineKandidaten, biedingen.items, store.contactMoments, taken, planningById, vandaagKey]);
  const lopendeTransacties = {...alleLopendeTransacties, items: alleLopendeTransacties.items.slice(0,MAX_LOPENDE_TRANSACTIES)};
  const geldigheid = komendeBodGeldigheid(biedingen.items,objecten,nu);

  const cockpit=buildCockpitMetrics({
    objects:store.loading?null:actieveObjecten,
    fees:unifiedFees.loading||unifiedFees.error?null:unifiedFees.rows,
    year:nu.getFullYear(),
    overdueTasks:store.loading?null:werklijst.achterstallig.length,
    taskScope:'visible',
    attention:store.loading||biedingen.loading||biedingen.error?null:{required:aandacht.items.length,managed:reviews.ready?aandacht.beheerst:null},
  });
  const euro=(v:number|null)=>v===null?null:v/100;

  const feeByObject = new Map(unifiedFees.rows.map(row => [row.objectId, row.pipelineFee]));
  const objectenZonderFee = unifiedFees.error || unifiedFees.loading
    ? null
    : actieveObjecten.filter(object => !((feeByObject.get(object.id) ?? 0) > 0)).length;

  return (
    <div className="page-shell-wide">
      <PageHeader
        title="Dashboard"
        subtitle={<span className="capitalize">{nu.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
      />

      <DashboardKengetallen
        aanbodvolume={cockpit.activeOfferCents===null?null:{totaal:cockpit.activeOfferCents/100,zonderVraagprijs:cockpit.unpricedEntries??0}}
        courtage={euro(cockpit.expectedFeeCents)}
        gerealiseerdeCourtage={euro(cockpit.realizedFeeCents)}
        gerealiseerdJaar={nu.getFullYear()}
        objectenZonderFee={objectenZonderFee}
        actieveObjecten={cockpit.activeObjects}
        achterstallig={cockpit.overdueTasks}
      />

      <nav aria-label="Commerciële werkvoorraad" className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
        <a href="#dashboard-aandacht" className="section-card p-3 flex items-center justify-between gap-2 hover:border-accent/50">
          <span className="text-sm">Objecten met aandacht</span>
          <strong className="text-lg tabular-nums text-accent">{cockpit.attentionRequired??'—'}</strong>
        </a>
        <a href="#dashboard-transacties" className="section-card p-3 flex items-center justify-between gap-2 hover:border-accent/50">
          <span className="text-sm">Lopende transacties</span>
          <strong className="text-lg tabular-nums">{lopendeTransacties.totaal}</strong>
        </a>
        <a href="#dashboard-bodgeldigheid" className="section-card p-3 flex items-center justify-between gap-2 hover:border-accent/50">
          <span className="text-sm">Geldigheid biedingen · 7 dagen</span>
          <strong className="text-lg tabular-nums text-accent">{store.loading || biedingen.loading || biedingen.error ? '—' : geldigheid.items.length}</strong>
        </a>
      </nav>
      <div className="grid gap-4 lg:gap-6 lg:grid-cols-2 items-start">
        <DashboardWerklijst groups={werklijst} renderTask={renderWerklijstTaak}
          onNewTask={()=>setNieuweTaakOpen(true)} />
        <div className="min-w-0 space-y-3"><div id="dashboard-bodgeldigheid" className="scroll-mt-4"><DashboardCockpitSignals overzicht={geldigheid} status={store.loading || biedingen.loading ? 'laden' : biedingen.error ? 'fout' : 'klaar'} relatieNaam={id=>{const rel=store.getRelatieById(id);return rel?getRelatieNaamCompact(rel,store.contactpersonen):null;}}/></div>
        <div id="dashboard-aandacht" className="min-w-0 scroll-mt-4">
          <DashboardAandacht
            overzicht={aandacht}
            status={biedingen.loading ? 'laden' : biedingen.error ? 'fout' : 'klaar'}
            onPlanOpvolging={setOpvolgingVoor}
            onContact={setContactVoor}
            onReview={reviews.ready&&!biedingen.loading&&!biedingen.error&&!store.loading?(item,mode)=>setReviewVoor({item,mode}):undefined}
            beheerst={aandacht.beheerst}
            reviewError={reviews.error}
            onReopen={reviews.ready?item=>{if(item.beoordeling)void reviews.save({objectId:item.objectId,sleutel:item.beoordeling.sleutel,mode:'heropenen',reviewOn:null,reason:''}).catch(()=>toast.error('Heropenen niet bevestigd.'));}:undefined}
          />
        </div></div>
      </div>
      <div id="dashboard-transacties" className="scroll-mt-4">
        <DashboardLopendeTransacties overzicht={lopendeTransacties} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2 items-start">
        <ConnectSellerFollowup/>
        {BEZICHTIGINGEN_V1_ENABLED&&<DashboardBezichtigingen/>}
      </div>

      <DashboardCockpitCharts
        courtage={unifiedFees.loading || unifiedFees.error ? null : gerealiseerdeCourtagePerMaand(unifiedFees.rows,nu.getFullYear())}
        jaar={nu.getFullYear()} maand={nu.getMonth()}
        fases={store.loading || biedingen.loading || biedingen.error ? null : lopendeFaseVerdeling(alleLopendeTransacties.items)}
      />
      {contactVoor&&<ContactMomentFormDialog open onOpenChange={v=>{if(!v)setContactVoor(null);}} defaultObjectId={contactVoor.objectId} defaultRelatieId={contactVoor.bod?.relatieId??undefined}/>}
      {reviewVoor&&reviews.ready&&<AandachtReviewDialog key={reviewVoor.item.objectId+reviewVoor.mode} item={rawAandacht.items.find(i=>i.objectId===reviewVoor.item.objectId)??reviewVoor.item} mode={reviewVoor.mode} onClose={()=>setReviewVoor(null)} onSave={saveReview}/>}
      <OpvolgingPlannenDialog
        item={opvolgingVoor}
        onOpenChange={value => { if (!value) setOpvolgingVoor(null); }}
        onGepland={(id) => {
          void getTaskPlanning(id).then(planning => setPlanningRows(rows => [
            ...rows.filter(row => row.id !== id), planning,
          ])).catch(error=>console.error('Dashboard opgeslagen taakplanning laden mislukt',error));
        }}
      />
      <TaakAfrondenDialog open={!!afrondenTaak} onOpenChange={value => { if (!value) setAfrondenTaak(null); }} taak={afrondenTaak} />
      <TaakFormDialog open={nieuweTaakOpen} onOpenChange={setNieuweTaakOpen}
        onSaved={()=>{
          void listTaskPlanning().then(setPlanningRows)
            .catch(error=>console.error('Dashboard taakplanning vernieuwen mislukt',error));
        }} />
    </div>
  );
}
