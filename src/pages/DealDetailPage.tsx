import CommercielePrioriteitSelect from '@/components/CommercielePrioriteitSelect';
import { effectieveCommercielePrioriteit, COMMERCIELE_PRIORITEIT_LABELS } from '@/lib/commercielePrioriteit';
import { useState, ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useDataStore } from '@/hooks/useDataStore';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatEurPerM2,
  DD_STATUS_LABELS,
} from '@/data/mock-data';
import { LeadStatusBadge, ObjectStatusBadge } from '@/components/StatusBadges';
import {
  ArrowLeft, Pencil, Star, Trophy, AlertCircle, Plus,
  Building2, Landmark, Users as UsersIcon, Archive, ArchiveRestore,
} from 'lucide-react';
import DealFormDialog from '@/components/forms/DealFormDialog';
import TaakFormDialog from '@/components/forms/TaakFormDialog';
import {InlineDossierTekst,InlineDossierKeuze} from '@/components/ui/inline-dossier-waarde';
import ArchiveerDialog from '@/components/ArchiveerDialog';
import RelatieNaamDisplay from '@/components/RelatieNaamDisplay';
import { getRelatieNaamCompact } from '@/lib/relatieNaam';
import GeenActieBadge, { isVerlopen } from '@/components/GeenActieBadge';

import DealObjectenSectie from '@/components/deal/DealObjectenSectie';
import BiedingenSection from '@/components/biedingen/BiedingenSection';
import BrokerageLinkedPanel from '@/components/pipeline/BrokerageLinkedPanel';
import DealAcceptedConditions from '@/components/deal/DealAcceptedConditions';

import DealMarktwaardeReadOnly from '@/components/deal/DealMarktwaardeReadOnly';
import { toast } from 'sonner';
import ListNavigator from '@/components/ListNavigator';
import { getListNavigation } from '@/lib/listNavigation';
import TrajectoryStageBadge from '@/components/pipeline/TrajectoryStageBadge';
import { useObjectTrajectoryStage } from '@/hooks/useObjectTrajectoryStage';
import DealDeliveryPlanningPanel from '@/components/deal/DealDeliveryPlanningPanel';
import {PIPELINE_V2_WRITE_ENABLED} from '@/lib/pipeline/pipelineV2Repository';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="field-label">{label}</p>
      <div className="field-value mt-1.5">{children}</div>
    </div>
  );
}

export default function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  const store = useDataStore();
  const deal = store.getDealById(id!);
  const trajectory = useObjectTrajectoryStage(deal?.objectId);
  const [editOpen, setEditOpen] = useState(false);
  const [archiefOpen, setArchiefOpen] = useState(false);
  const [nieuweTaakOpen, setNieuweTaakOpen] = useState(false);

  if (!deal) {
    return (
      <div className="p-8 text-center">
        <p className="text-muted-foreground">Deal niet gevonden.</p>
        <Link to="/deals" className="text-accent hover:underline text-sm mt-2 inline-block">← Terug naar deals</Link>
      </div>
    );
  }

  const relatie = store.getRelatieById(deal.relatieId);
  const object = store.getObjectById(deal.objectId);
  const gekoppeldeKandidaat=store.pipelineKandidaten?.find(k=>k.objectId===deal.objectId&&k.relatieId===deal.relatieId);
  const commercielePrioriteit=effectieveCommercielePrioriteit(gekoppeldeKandidaat?.commercielePrioriteit,object?.commercielePrioriteit);
  const { stage: trajectfase, probability: trajectKans, isTransactionPosition } = trajectory;
  const isAfgerond = deal.fase === 'afgerond';
  const isAfgevallen = deal.fase === 'afgevallen';
  const legacyRelatieIsEigenaar = Boolean(object?.eigenaarRelatieId && deal.relatieId === object.eigenaarRelatieId);
  const gewogenCommissie = deal.commissieBedrag != null
    ? deal.commissieBedrag * trajectKans
    : null;

  return (
    <div className="page-shell-detail">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link to="/deals" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> Deals
        </Link>
        <ListNavigator
          info={getListNavigation('deals', deal.id, store.deals.map(d => d.id))}
          buildHref={(id) => `/deals/${id}`}
          itemLabel="deal"
        />
      </div>

      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={()=>setNieuweTaakOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground hover:bg-accent/90">
            <Plus className="h-4 w-4"/> Taak toevoegen
          </button>
          <button onClick={() => setEditOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
            <Pencil className="h-4 w-4" /> Proces & commissie
          </button>
          {deal.isArchived ? (
            <button
              onClick={async () => {
                try {
                  await store.unarchiveDeal(deal.id);
                  toast.success('Deal teruggezet naar Actief');
                } catch (err: any) {
                  toast.error(`Terugzetten mislukt: ${err.message ?? 'onbekende fout'}`);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground"
            >
              <ArchiveRestore className="h-4 w-4" /> Terugzetten naar actief
            </button>
          ) : (
            <button
              onClick={() => setArchiefOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground"
            >
              <Archive className="h-4 w-4" /> Archiveer deal
            </button>
          )}
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl lg:text-[28px] font-semibold text-foreground tracking-tight leading-tight break-words">
            {object?.titel || 'Deal'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <TrajectoryStageBadge objectId={deal.objectId} showIcon />
            {isTransactionPosition&&!deal.isArchived&&!isAfgerond&&!isAfgevallen&&object&&!object.isArchived&&gekoppeldeKandidaat&&gekoppeldeKandidaat.pipelineFase!=='afgevallen'&&gekoppeldeKandidaat.pipelineFase!=='afgerond' ? (
              <CommercielePrioriteitSelect volgtObject label="Kandidaatprioriteit" waarde={gekoppeldeKandidaat.commercielePrioriteit} objectPrioriteit={object.commercielePrioriteit}
                onSave={commercielePrioriteit=>store.updatePipelineKandidaat(gekoppeldeKandidaat.id,{commercielePrioriteit})}/>
            ) : (
              <span className="text-xs text-muted-foreground">Prioriteit: {COMMERCIELE_PRIORITEIT_LABELS[commercielePrioriteit]}{object&&!gekoppeldeKandidaat&&<Link to={`/objecten/${object.id}`} className="ml-1 text-primary hover:underline">(object)</Link>}</span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1.5 break-words">
            {isTransactionPosition && relatie ? getRelatieNaamCompact(relatie, store.contactpersonen) : 'Legacy Deal-record'} · {object?.plaats}
          </p>
        </div>
      </div>

      {!isTransactionPosition && !isAfgerond && !isAfgevallen && (
        <div className="bg-warning/8 border border-warning/30 rounded-md p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-foreground">Legacy Deal-record</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              Dit record komt uit het oude model. De Object Pipeline is leidend; deze relatie is niet automatisch de koper.
            </p>
          </div>
        </div>
      )}

      {/* Banner: gefeliciteerd of afgevallen */}
      {isAfgerond && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-md p-4 flex items-start gap-3">
          <Trophy className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-foreground">Deal afgerond — gefeliciteerd!</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              {deal.commissieBedrag != null
                ? `Goed voor ${formatCurrency(deal.commissieBedrag)} commissie. Telt mee in je gerealiseerde commissie op het dashboard.`
                : 'Vul de commissie in via Proces & commissie om hem mee te tellen op het dashboard.'}
            </p>
          </div>
        </div>
      )}
      {isAfgevallen && (
        <div className="bg-muted/40 border border-border rounded-md p-4 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-foreground">Deal afgevallen</p>
            {deal.afwijzingsreden ? (
              <p className="text-sm text-muted-foreground mt-0.5">Reden: {deal.afwijzingsreden}</p>
            ) : (
              <p className="text-sm text-muted-foreground mt-0.5">Vul de afwijzingsreden direct in bij Notities — handig voor toekomstige analyse.</p>
            )}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4 lg:gap-6">
        <div className="lg:col-span-2 space-y-4 lg:space-y-6 min-w-0">
          {/* DEAL CORE */}
          <section className="section-card p-5 sm:p-6 space-y-5">
            <h2 className="section-title">Dealgegevens</h2>
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
              <Field label="Trajectfase">{trajectfase?.name ?? 'Niet ingesteld'}</Field>
              <Field label="Interessegraad">
                <InlineDossierKeuze label="Interessegraad" value={String(deal.interessegraad)}
                  options={[1,2,3,4,5].map(n=>({value:String(n),label:`${n} van 5`}))}
                  onSave={value=>store.updateDeal(deal.id,{interessegraad:Number(value)})}>
                  <span className="inline-flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className={`h-3.5 w-3.5 ${i < deal.interessegraad?'fill-accent text-accent':'text-muted-foreground/30'}`}/>
                    ))}
                  </span>
                </InlineDossierKeuze>
              </Field>
              <Field label="Eerste contact">
                <span className="tabular-nums">{formatDate(deal.datumEersteContact)}</span>
              </Field>
              <Field label="Follow-up">
                {deal.datumFollowUp ? (
                  <span className={`tabular-nums ${isVerlopen(deal.datumFollowUp) ? 'text-destructive' : ''}`}>
                    {formatDate(deal.datumFollowUp)}
                    {isVerlopen(deal.datumFollowUp) && <span className="ml-2 text-xs">· verlopen</span>}
                  </span>
                ) : (
                  !isAfgerond && !isAfgevallen ? <GeenActieBadge /> : <span className="text-muted-foreground">—</span>
                )}
              </Field>
              {deal.bezichtigingGepland && (
                <Field label="Bezichtiging">
                  <span className="tabular-nums">{formatDate(deal.bezichtigingGepland)}</span>
                </Field>
              )}
              {deal.verwachteClosingdatum && (
                <Field label="Verwachte closing">
                  <span className="tabular-nums">{formatDate(deal.verwachteClosingdatum)}</span>
                </Field>
              )}
              {deal.indicatiefBod != null && (
                <Field label="Indicatief bod">
                  <div className="space-y-0.5">
                    <span className="font-mono-data">{formatCurrency(deal.indicatiefBod)}</span>
                    {object && (
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        {(object.oppervlakteVvo ?? object.oppervlakte) && (
                          <p>
                            Bod / m²:{' '}
                            <span className="font-mono-data">
                              {formatEurPerM2(deal.indicatiefBod, object.oppervlakteVvo ?? object.oppervlakte)}
                            </span>
                          </p>
                        )}
                        {object.vraagprijs && (
                          <p>
                            <span className="font-mono-data">
                              {Math.round((deal.indicatiefBod / object.vraagprijs - 1) * 100)}%
                            </span>{' '}
                            t.o.v. vraagprijs ({formatCurrency(object.vraagprijs)})
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </Field>
              )}
            </div>
          </section>

          {/* COMMISSIE */}
          {(deal.commissiePct != null || deal.commissieBedrag != null || deal.feeStructuur) && (
            <section className={`section-card p-5 sm:p-6 space-y-4 ${isAfgerond ? 'border-green-500/30' : ''}`}>
              <h2 className="section-title flex items-center gap-2">
                <Landmark className="h-4 w-4 text-accent" /> Commissie
              </h2>
              <div className="grid sm:grid-cols-3 gap-4">
                {deal.commissiePct != null && (
                  <div className="p-3 bg-muted/40 rounded-md">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Percentage</p>
                    <p className="text-base font-semibold font-mono-data mt-0.5">{deal.commissiePct}%</p>
                  </div>
                )}
                {deal.commissieBedrag != null && (
                  <div className={`p-3 rounded-md ${isAfgerond ? 'bg-green-500/10 border border-green-500/30' : 'bg-muted/40'}`}>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {isAfgerond ? 'Gerealiseerd' : 'Bedrag (verwacht)'}
                    </p>
                    <p className={`text-base font-semibold font-mono-data mt-0.5 ${isAfgerond ? 'text-green-700 dark:text-green-400' : ''}`}>
                      {formatCurrency(deal.commissieBedrag)}
                    </p>
                  </div>
                )}
                {gewogenCommissie != null && !isAfgerond && !isAfgevallen && (
                  <div className="p-3 bg-muted/40 rounded-md">
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Gewogen ({Math.round(trajectKans * 100)}%)
                    </p>
                    <p className="text-base font-semibold font-mono-data mt-0.5">
                      {formatCurrencyCompact(gewogenCommissie)}
                    </p>
                  </div>
                )}
              </div>
              {deal.feeStructuur && (
                <Field label="Fee-structuur">{deal.feeStructuur}</Field>
              )}
            </section>
          )}

          {PIPELINE_V2_WRITE_ENABLED&&<DealDeliveryPlanningPanel key={deal.id} deal={deal} object={object} stageSlug={store.pipelineStages.find(s=>s.id===object?.pipelineStageId)?.slug} refresh={store.refresh}/>}
          <BrokerageLinkedPanel scope="deal" targetId={deal.id} objectId={deal.objectId}/>
          {/* PROCES / DD */}
          {(deal.ddStatus || deal.notaris || deal.bank || deal.tegenpartijMakelaar) && (
            <section className="section-card p-5 sm:p-6 space-y-4">
              <h2 className="section-title">Proces & partijen</h2>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                {deal.ddStatus && deal.ddStatus !== 'niet_gestart' && (
                  <Field label="Due diligence status">
                    {DD_STATUS_LABELS[deal.ddStatus]}
                  </Field>
                )}
                {deal.notaris && <Field label="Notaris">
                  <InlineDossierTekst key={deal.id+'-notaris'} label="Notaris"
                    value={deal.notaris} onSave={notaris=>store.updateDeal(deal.id,{notaris})}/>
                </Field>}
                {deal.bank && <Field label="Bank">
                  <InlineDossierTekst key={deal.id+'-bank'} label="Bank" value={deal.bank}
                    onSave={bank=>store.updateDeal(deal.id,{bank})}/>
                </Field>}
                {deal.tegenpartijMakelaar && (
                  <Field label="Tegenpartij makelaar">
                    <InlineDossierTekst key={deal.id+'-makelaar'} label="Tegenpartij makelaar"
                      value={deal.tegenpartijMakelaar}
                      onSave={tegenpartijMakelaar=>store.updateDeal(deal.id,{tegenpartijMakelaar})}/>
                  </Field>
                )}
              </div>
            </section>
          )}

          {/* NOTITIES: gewone tekst zonder het volledige dealformulier */}
          <section className="section-card p-5 sm:p-6 space-y-4">
            <h2 className="section-title">Notities</h2>
            {isAfgevallen&&<Field label="Afwijzingsreden">
              <InlineDossierTekst key={deal.id+'-afwijzingsreden'} label="Afwijzingsreden"
                value={deal.afwijzingsreden} multiline emptyLabel="Klik om afwijzingsreden vast te leggen"
                onSave={afwijzingsreden=>store.updateDeal(deal.id,{afwijzingsreden})}/>
            </Field>}
            <Field label="Algemeen">
              <InlineDossierTekst key={deal.id+'-notities'} label="Dealnotities"
                value={deal.notities} multiline emptyLabel="Klik om notities toe te voegen"
                onSave={notities=>store.updateDeal(deal.id,{notities})}/>
            </Field>
          </section>

          {/* PRIMAIR OBJECT */}
          {object && (
            <Link to={`/objecten/${object.id}`} className="block section-card p-5 sm:p-6 hover:border-accent/40 transition-colors">
              <div className="flex items-center justify-between mb-3 gap-3">
                <h2 className="section-title flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" /> Primair object
                </h2>
                <ObjectStatusBadge status={object.status} />
              </div>
              <p className="text-foreground font-medium truncate">{object.titel}</p>
              <p className="text-sm text-muted-foreground truncate">
                {object.anoniem ? (object.publiekeRegio ?? object.provincie) : `${object.plaats}, ${object.provincie}`}
              </p>
              <div className="grid grid-cols-2 gap-4 mt-4">
                <Field label="Prijs"><span className="font-mono-data">{formatCurrency(object.vraagprijs)}</span></Field>
                <Field label="Oppervlakte"><span className="font-mono-data">{object.oppervlakte?.toLocaleString('nl-NL') ?? '—'} m²</span></Field>
              </div>
            </Link>
          )}

          <DealAcceptedConditions dealId={deal.id} objectId={deal.objectId} relatieId={deal.relatieId} readOnly={Boolean(deal.isArchived || isAfgerond || isAfgevallen)} />
          <DealObjectenSectie dealId={deal.id} primairObjectId={deal.objectId} />
          <BiedingenSection
            scope={{ dealId: deal.id }}
            vraagprijs={object?.vraagprijs ?? null}
            defaults={{ dealId: deal.id, objectId: deal.objectId, relatieId: isTransactionPosition ? deal.relatieId : undefined }}
          />
          {object && <DealMarktwaardeReadOnly object={object} />}

        </div>

        {/* SIDEBAR */}
        <div>
          {relatie && (
            <Link to={`/relaties/${relatie.id}`} className="block section-card p-5 sm:p-6 hover:border-accent/40 transition-colors space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="section-title flex items-center gap-2">
                  <UsersIcon className="h-4 w-4 text-muted-foreground" /> {isTransactionPosition ? 'Koper / preferred bidder' : legacyRelatieIsEigenaar ? 'Verkoper / eigenaar · legacy' : 'Oude Deal-relatie · legacy'}
                </h2>
                <LeadStatusBadge status={relatie.leadStatus} />
              </div>
              <div>
                <RelatieNaamDisplay relatie={relatie} />
                {relatie.investeerderSubtype && (
                  <p className="text-xs text-muted-foreground capitalize mt-1">{relatie.investeerderSubtype.replace('_', ' ')}</p>
                )}
                {!isTransactionPosition && (
                  <p className="text-xs text-warning mt-2 leading-relaxed">
                    Oude Deal-koppeling; niet leidend voor koper of traject. Kandidaten en voortgang worden via het Object beheerd.
                  </p>
                )}
              </div>
              <div className="text-sm space-y-1 hairline pt-3">
                {relatie.telefoon && <p className="text-muted-foreground truncate">{relatie.telefoon}</p>}
                {relatie.email && <p className="text-muted-foreground truncate">{relatie.email}</p>}
                {(relatie.budgetMin || relatie.budgetMax) && (
                  <p className="font-mono-data text-muted-foreground pt-1">
                    Budget: {formatCurrency(relatie.budgetMin)} – {formatCurrency(relatie.budgetMax)}
                  </p>
                )}
                {relatie.ndaGetekend && (
                  <p className="text-xs text-green-600 dark:text-green-400 pt-1">✓ NDA getekend</p>
                )}
              </div>
            </Link>
          )}
        </div>
      </div>

      <DealFormDialog open={editOpen} onOpenChange={setEditOpen} deal={deal} />
      <TaakFormDialog open={nieuweTaakOpen} onOpenChange={setNieuweTaakOpen}
        defaultDealId={deal.id} defaultObjectId={deal.objectId}
        defaultRelatieId={isTransactionPosition?deal.relatieId:undefined}/>
      <ArchiveerDialog
        open={archiefOpen}
        onOpenChange={setArchiefOpen}
        kind="deal"
        onConfirm={async ({ reason, note }) => {
          try {
            await store.archiveDeal(deal.id, reason, note);
            setArchiefOpen(false);
            toast.success('Deal gearchiveerd');
          } catch (err: any) {
            toast.error(`Archiveren mislukt: ${err.message ?? 'onbekende fout'}`);
          }
        }}
      />
    </div>
  );
}
