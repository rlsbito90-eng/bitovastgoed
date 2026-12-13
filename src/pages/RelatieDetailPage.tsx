import { BEZICHTIGINGEN_V1_ENABLED,bezichtigingenHref } from '@/lib/bezichtigingen/feature';
import BrokerageLinkedPanel from '@/components/pipeline/BrokerageLinkedPanel';
import HandelsnamenPanel from '@/components/relatie/HandelsnamenPanel';
import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { leesKandidaatTerugkeer } from '@/lib/matching/kandidaatSelectieTerugkeer';
import { useDataStore } from '@/hooks/useDataStore';
import { useAuth } from '@/hooks/useAuth';
import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';
import PdokLocatieVerifier from '@/components/geo/PdokLocatieVerifier';
import {
  formatCurrency,
  formatDate,
  type Zoekprofiel,
  REGIO_OPTIES,
  INVESTEERDER_SUBTYPE_LABELS,
  KAPITAAL_SITUATIE_LABELS,
  COMMUNICATIE_KANAAL_LABELS,
} from '@/data/mock-data';
import { LeadStatusBadge } from '@/components/StatusBadges';
import {
  ArrowLeft, Phone, Mail, Pencil, Trash2, Plus,
  ShieldCheck, Linkedin, Globe, MessageSquarePlus,
} from 'lucide-react';
import ContactMomentFormDialog from '@/components/forms/ContactMomentFormDialog';
import Timeline from '@/components/contactmoment/Timeline';
import RelatieFormDialog from '@/components/forms/RelatieFormDialog';
import TaakFormDialog from '@/components/forms/TaakFormDialog';
import ZoekprofielFormDialog from '@/components/forms/ZoekprofielFormDialog';
import InlineRelatieClassificatie from '@/components/relatie/InlineRelatieClassificatie';
import {juridischeHoedanigheidLabels} from '@/lib/relaties/juridischeHoedanigheid';
import InlineRelatieSectie, { type InlineRelatieVeld } from '@/components/relatie/InlineRelatieSectie';
import ContactpersonenPanel from '@/components/relatie/ContactpersonenPanel';
import ZoekprofielDetails from '@/components/relatie/ZoekprofielDetails';
import InlineVastgoedVoorkeuren from '@/components/relatie/InlineVastgoedVoorkeuren';
import WebsiteProfielHerkomst from '@/components/relatie/WebsiteProfielHerkomst';
import { GEWENSTE_SITUATIES } from '@/lib/relaties/investeringsprofielOpties';
import { labelPartijprofiel } from '@/lib/relaties/partijprofiel';
import RendementscriteriaPanel from '@/components/relatie/RendementscriteriaPanel';
import KopersprofielCheckPanel from '@/components/relatie/KopersprofielCheckPanel';
import { controleerKopersprofiel } from '@/lib/matching/kopersprofielCheck';
import RisicovoorkeurenPanel from '@/components/relatie/RisicovoorkeurenPanel';
import {useRelatieRisicovoorkeuren} from '@/hooks/useRelatieRisicovoorkeuren';
import ObjectvoorstellenPanel from '@/components/relatie/ObjectvoorstellenPanel';
import { useRelatieMatchingData } from '@/hooks/useRelatieMatchingData';
import RelatiePipelineSectie from '@/components/pipeline/RelatiePipelineSectie';
import OffMarketSignalenSectie from '@/components/offmarket/OffMarketSignalenSectie';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import RelatieNaamDisplay from '@/components/RelatieNaamDisplay';
import { getLaatsteContactDatum, getLaatsteActiviteitDatum } from '@/lib/relatieContact';
import { deadlineLabel } from '@/lib/taakHelpers';
import { verzamelOpenDossierTaken } from '@/lib/tasks/dossierTaken';
import DossierTakenPanel from '@/components/tasks/DossierTakenPanel';
import { getRelatieNamen } from '@/lib/relatieNaam';
import ListNavigator from '@/components/ListNavigator';
import { getListNavigation } from '@/lib/listNavigation';
import TrajectoryStageBadge from '@/components/pipeline/TrajectoryStageBadge';
import { getPreferredBidderStage, getTrajectoryStage, isConcreteTransactionPosition } from '@/lib/lifecycle/trajectory';

import {CONNECT_NAVIGATION_V2} from '@/lib/portal/connectNavigation';
import {ConnectRelationLink} from '@/components/portal/ConnectNavigationLinks';
const ConnectRelationAgreements=lazy(()=>import('@/components/portal/ConnectRelationAgreements'));

const DEALSTRUCTUUR_LABELS: Record<string, string> = {
  direct: 'Direct eigendom',
  jv: 'JV',
  fonds: 'Fonds',
  asset_deal: 'Asset deal',
  share_deal: 'Share deal',
};


const BEDRIJFSVELDEN: readonly InlineRelatieVeld[] = [
  {key:'bedrijfsnaam',label:'Bedrijfsnaam'},
  {key:'juridischeHoedanigheid',label:'Gebruikelijke juridische hoedanigheid',kind:'select',options:Object.entries(juridischeHoedanigheidLabels).map(([value,label])=>({value,label})),note:'Voorstel voor conceptdocumenten; per transactie aanpasbaar.'},
  {key:'kvkNummer',label:'KVK-nummer'},
  {key:'website',label:'Website',kind:'url'},
  {key:'linkedinUrl',label:'LinkedIn',kind:'url'},
  {key:'telefoon',label:'Algemeen telefoonnummer (historisch)',
    note:'Persoonlijke nummers staan bij Contactpersonen.'},
  {key:'email',label:'Algemeen e-mailadres (historisch)',kind:'email'},
  {key:'bronRelatie',label:'Herkomst van de relatie'},
  {key:'leadStatus',label:'Leadstatus',kind:'select',options:[
    {value:'koud',label:'Koud'},{value:'lauw',label:'Lauw'},
    {value:'warm',label:'Warm'},{value:'actief',label:'Actief'}]},
];
const VESTIGINGSVELDEN: readonly InlineRelatieVeld[] = [
  {key:'vestigingsadres',label:'Straat en huisnummer'},
  {key:'vestigingspostcode',label:'Postcode'},
  {key:'vestigingsplaats',label:'Plaats'},
  {key:'vestigingsland',label:'Land'},
];
const BELEGGINGSAANPAKVELDEN: readonly InlineRelatieVeld[] = [
  {key:'beleggingshorizon',label:'Beleggingshorizon',kind:'select',options:[
    {value:'kort',label:'Handel / korte termijn (tot 2 jaar)'},
    {value:'middellang',label:'Middellang (2–5 jaar)'},
    {value:'lang',label:'Langetermijn (5+ jaar)'},
    {value:'flexibel',label:'Afhankelijk van de transactie'},
  ],note:'Houdperiode ná aankoop. Los van de gewenste aankooptermijn.'},
  {key:'investeringsdoel',label:'Primaire rendementsfocus',kind:'select',options:[
    {value:'cashflow',label:'Jaarlijkse cashflow'},
    {value:'waardecreatie',label:'Waardecreatie / verkoopwinst'},
    {value:'beide',label:'Combinatie'},
    {value:'per_object',label:'Afhankelijk van het object'},
  ],note:'Rendementseisen in percentages en methoden staan afzonderlijk bij Rendementscriteria.'},
];
const INVESTERINGSVELDEN: readonly InlineRelatieVeld[] = [
  {key:'regio',label:'Regio’s en provincies',kind:'multi',
    options:REGIO_OPTIES.map(value=>({value,label:value})),
    note:'Selecteer provincies om daaronder gemeenten te kiezen.'},
  {key:'zoekGemeenten',label:'Gemeenten',kind:'gemeenten',
    note:'Gemeente is niet hetzelfde als woonplaats. Zonder geverifieerde objectgemeente blijft matching te controleren.'},
  {key:'zoekPlaatsen',label:'Plaatsen en steden',kind:'plaatsen',
    note:'Meerdere plaatsnamen scheiden met een komma.'},
  {key:'zoekgebiedToelichting',label:'Zoekgebied — letterlijke toelichting',kind:'textarea',
    note:'Bestaande tekst blijft bewaard. Gestructureerde radius wordt apart ingesteld.'},
  {key:'zoekRadiusCentrum',label:'Zoekradius vanaf plaats',note:'Bijvoorbeeld Amersfoort of Ede.'},
  {key:'zoekRadiusEenheid',label:'Radius: afstand of reistijd',kind:'select',options:[
    {value:'km_hemelsbreed',label:'Kilometers hemelsbreed'},
    {value:'minuten_reistijd',label:'Minuten reistijd'}],
    note:'Reistijd vereist een routeberekening; geen automatische afkap op hemelsbrede afstand.'},
  {key:'zoekRadiusWaarde',label:'Maximale afstand (km) of reistijd (min)',kind:'number',
    note:'Alleen bij geverifieerde objectcoördinaten mag de afstand automatisch worden vergeleken.'},
  {key:'gewensteObjectomvang',label:'Gewenste objectomvang'},
  {key:'gewensteSituatie',label:'Gewenste situatie',kind:'multi',
    options:GEWENSTE_SITUATIES.map(value=>({value,label:value}))},
  {key:'aankooptermijn',label:'Gewenste aankooptermijn'},
  {key:'budgetMin',label:'Budget minimum (€)',kind:'number'},
  {key:'budgetMax',label:'Budget maximum (€)',kind:'number'},
  {key:'budgetVoorkeurToelichting',label:'Budgetkeuze(n) volgens formulier',kind:'textarea',
    note:'Letterlijke budgetbanden, ook bij meerdere keuzes. Minimum en maximum worden afzonderlijk voor matching gebruikt.'},
  {key:'kapitaalsituatie',label:'Kapitaalsituatie',kind:'select',
    options:Object.entries(KAPITAAL_SITUATIE_LABELS).map(([value,label])=>({value,label}))},
  {key:'eigenVermogenPct',label:'Eigen vermogen (%)',kind:'number'},
  {key:'financieringsstructuur',label:'Financieringsstructuur'},
  {key:'financieringsstatus',label:'Status financiering'},
  {key:'besluitvorming',label:'Besluitvorming'},
  {key:'voorkeurDealstructuur',label:'Dealstructuur',kind:'multi',
    options:Object.entries(DEALSTRUCTUUR_LABELS).map(([value,label])=>({value,label}))},
];
const COMMUNICATIEVELDEN: readonly InlineRelatieVeld[] = [
  {key:'voorkeurKanaal',label:'Voorkeur kanaal',kind:'select',
    options:Object.entries(COMMUNICATIE_KANAAL_LABELS).map(([value,label])=>({value,label}))},
  {key:'voorkeurTaal',label:'Voorkeurstaal',kind:'select',
    options:[{value:'nl',label:'Nederlands'},{value:'en',label:'Engels'},
      {value:'de',label:'Duits'},{value:'fr',label:'Frans'}]},
  {key:'ndaGetekend',label:'NDA getekend',kind:'checkbox'},
  {key:'ndaDatum',label:'Datum ondertekening',kind:'date'},
  {key:'investeerderSubtype',label:'Historische investeerderscategorie/rechtsvorm',
    kind:'readonly',
    options:Object.entries(INVESTEERDER_SUBTYPE_LABELS).map(([value,label])=>({value,label}))},
];
const MATCHVOORWAARDENVELDEN: readonly InlineRelatieVeld[] = [
  {key:'hardeAankoopvoorwaarden',label:'Harde aankoopvoorwaarden (moet voldoen)',kind:'textarea',
    note:'Bijvoorbeeld minimaal 70% bedrijfsruimte of een aantoonbare rendementseis. Deze tekst blijft te controleren totdat de voorwaarden meetbaar zijn vastgelegd.'},
  {key:'aankoopvoorkeuren',label:'Voorkeuren (mag afwijken)',kind:'textarea',
    note:'Bijvoorbeeld voorkeur voor verhuurd vastgoed of een bepaalde stad. Een voorkeur mag een passende koper niet automatisch uitsluiten.'},
];
const NOTITIEVELDEN: readonly InlineRelatieVeld[] = [
  {key:'aankoopcriteria',label:'Algemene acquisitietoelichting (historisch)',kind:'textarea',
   note:'Deze basiscriteria staan op Relaties; extra zoekprofielen zijn alleen voor afwijkende zoekrichtingen.'},
  {key:'strategieToelichting',label:'Investeringsstrategie (vrije toelichting)',kind:'textarea',
    note:'Bewaar websitekeuzes die niet één-op-één in de CRM-taxonomie passen ook letterlijk.'},
  {key:'uitsluitingen',label:'Overige expliciete uitsluitingen (historisch)',kind:'textarea'},
  {key:'overigeToelichting',label:'Overige toelichting',kind:'textarea'},
  {key:'verkoopintentie',label:'Verkoopintentie',kind:'textarea'},
  {key:'volgendeActie',label:'Losse opvolgnotitie',note:'Taken met deadlines staan bij Taken.'},
  {key:'notities',label:'Interne notities',kind:'textarea'},
];

export default function RelatieDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const store = useDataStore();
  const auth = useAuth();
  const showConnectHistory = import.meta.env.VITE_CONNECT_TEMPLATES_ENABLED === 'true' && !IS_OFFLINE_PREVIEW && !!auth.user && auth.isAdmin && !auth.loading;
  const matchObjectId=new URLSearchParams(location.search).get('matchObject');
  const matchObject=matchObjectId?store.getObjectById(matchObjectId):undefined;
  const relatie = store.getRelatieById(id!);
  const matchingData = useRelatieMatchingData(id ?? '');
  const risicoData = useRelatieRisicovoorkeuren(id ?? '');
  const [editOpen, setEditOpen] = useState(false);
  const [zpOpen, setZpOpen] = useState(false);
  const [zpBewerken, setZpBewerken] = useState<Zoekprofiel | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [nieuweTaakOpen,setNieuweTaakOpen] = useState(false);
  const zoekprofielFormRef = useRef<HTMLDivElement | null>(null);
  useEffect(()=>{
    if(zpOpen && zoekprofielFormRef.current?.scrollIntoView){
      zoekprofielFormRef.current.scrollIntoView({behavior:'smooth',block:'start'});
    }
  },[zpOpen]);

  if (!relatie) {
    return (
      <div className="p-8 text-center">
        <p className="text-muted-foreground">Relatie niet gevonden.</p>
        <Link to="/relaties" className="text-accent hover:underline text-sm mt-2 inline-block">← Terug naar relaties</Link>
      </div>
    );
  }

  const contactpersonen = store.getContactpersonenVoorRelatie(relatie.id);
  const zoekprofielen = store.getZoekprofielenByRelatie(relatie.id);
  const allRelationDeals = store.getDealsByRelatie(relatie.id);
  const defaultPipeline = store.getDefaultObjectPipeline();
  const trajectoryStages = defaultPipeline ? store.getStagesVoorPipeline(defaultPipeline.id) : [];
  const preferredBidderStage = getPreferredBidderStage(trajectoryStages);
  const deals = allRelationDeals.filter(deal => {
    if (deal.fase === 'afgerond' || deal.fase === 'afgevallen') return true;
    const stage = getTrajectoryStage(store.getObjectById(deal.objectId), trajectoryStages);
    return isConcreteTransactionPosition(stage, preferredBidderStage);
  });
  const taken = verzamelOpenDossierTaken([
    store.getTakenByRelatie(relatie.id),
    ...deals.map(deal=>store.getTakenByDeal(deal.id)),
  ]);
  const laatsteContactDatum = getLaatsteContactDatum(relatie.id, store.contactMoments);
  const laatsteActiviteitDatum = getLaatsteActiviteitDatum(relatie.id, store.contactMoments);
  const volgendeOpenTaak = taken.find(t=>t.status!=='wacht_op_reactie')??null;

  const fallbackIds = [...store.relaties]
    .sort((a, b) => (a.bedrijfsnaam || a.contactpersoon || '').localeCompare(b.bedrijfsnaam || b.contactpersoon || '', 'nl'))
    .map(r => r.id);
  const navInfo = getListNavigation('relaties', relatie.id, fallbackIds);

  const handleDelete = async () => {
    try {
      await store.deleteRelatie(relatie.id);
      toast.success('Relatie verwijderd');
      navigate('/relaties');
    } catch (err: any) {
      toast.error(`Verwijderen mislukt: ${err.message ?? 'onbekende fout'}`);
    }
  };


  return (
    <div className="page-shell-detail">
      {matchObject && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-3">
        <div className="min-w-0"><p className="text-xs text-muted-foreground">Kopersprofiel aanpassen vanuit kandidaatselectie</p><p className="break-words text-sm font-medium">{matchObject.titel}</p></div>
        <Link to={`/objecten/${encodeURIComponent(matchObject.id)}?tab=kandidaten&matchRelatie=${encodeURIComponent(relatie.id)}`} state={{kandidaatTerugkeer:leesKandidaatTerugkeer(location.state,matchObject.id,relatie.id)}} className="inline-flex min-h-9 items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"><ArrowLeft className="h-4 w-4 shrink-0"/> Terug naar kandidaatselectie</Link>
      </div>}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link to="/relaties" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> Relaties
        </Link>
        <ListNavigator
          info={navInfo}
          buildHref={(id) => `/relaties/${id}`}
          itemLabel="relatie"
        />
      </div>

      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex flex-wrap justify-end gap-2">
          {relatie.telefoon && (
            <a href={`tel:${relatie.telefoon}`} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
              <Phone className="h-4 w-4" /> Bel
            </a>
          )}
          {relatie.email && (
            <a href={`mailto:${relatie.email}`} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
              <Mail className="h-4 w-4" /> Mail
            </a>
          )}
          {relatie.website && (
            <a href={relatie.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
              <Globe className="h-4 w-4" />
            </a>
          )}
          {relatie.linkedinUrl && (
            <a href={relatie.linkedinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
              <Linkedin className="h-4 w-4" />
            </a>
          )}
          <button type="button" onClick={()=>setNieuweTaakOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md bg-accent text-accent-foreground hover:bg-accent/90">
            <Plus className="h-4 w-4"/> Taak toevoegen
          </button>
          <button onClick={() => setLogOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
            <MessageSquarePlus className="h-4 w-4" /> Log contact
          </button>
          <button onClick={() => setEditOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-md hover:bg-muted transition-colors text-foreground">
            <Pencil className="h-4 w-4" /> Bewerken
          </button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button className="inline-flex items-center justify-center px-2.5 py-2 text-sm border border-destructive/30 rounded-md hover:bg-destructive/10 transition-colors text-destructive" aria-label="Verwijderen">
                <Trash2 className="h-4 w-4" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Relatie verwijderen?</AlertDialogTitle>
                <AlertDialogDescription>Weet je zeker dat je {getRelatieNamen(relatie, store.contactpersonen).primair} wilt verwijderen? De relatie wordt gearchiveerd en is later terug te halen via de database.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuleren</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Verwijderen</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
        <div className="min-w-0">
          <RelatieNaamDisplay relatie={relatie} variant="detail" />
          <div className="flex items-center gap-2 flex-wrap mt-2">
            <LeadStatusBadge status={relatie.leadStatus} />
            {relatie.ndaGetekend && (
              <span className="inline-flex items-center gap-1 text-xs bg-green-500/10 text-green-700 dark:text-green-400 border border-green-500/30 px-2 py-0.5 rounded-full">
                <ShieldCheck className="h-3 w-3" /> NDA getekend
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1.5 capitalize break-words">
            {relatie.partijprofiel ? labelPartijprofiel(relatie.partijprofiel) : relatie.type}
            {relatie.kvkNummer && ` · KVK ${relatie.kvkNummer}`}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 lg:gap-6">
        {zpOpen && <div ref={zoekprofielFormRef} className="lg:col-span-3 min-w-0">
          <ZoekprofielFormDialog inline open={zpOpen}
            onOpenChange={next=>{setZpOpen(next);if(!next)setZpBewerken(null);}}
            defaultRelatieId={relatie.id} zoekprofiel={zpBewerken}/>
        </div>}
        <div className="lg:col-span-2 space-y-4 lg:space-y-6 min-w-0">
          <InlineRelatieClassificatie relatie={relatie}
            onSave={(wijziging)=>store.updateRelatie(relatie.id,wijziging)} />

          <section className="section-card p-5 sm:p-6 space-y-4">
            <h2 className="section-title">Contactpersonen ({contactpersonen.length})</h2>
            <ContactpersonenPanel relatieId={relatie.id}/>
          </section>
          <KopersprofielCheckPanel routes={controleerKopersprofiel(relatie,zoekprofielen,matchingData.criteria,risicoData.voorkeuren)}
            loading={matchingData.loading||risicoData.loading} fout={!!(matchingData.fout||risicoData.fout)}
            onGaNaar={(punt,profielId)=>{
              if(punt.doel==='zoekprofiel'){
                const profiel=zoekprofielen.find(p=>p.id===profielId);
                if(profiel){setZpBewerken(profiel);setZpOpen(true);}
                return;
              }
              document.getElementById('kopersprofiel-'+punt.doel)?.scrollIntoView({behavior:'smooth',block:'start'});
            }}/>
          <div id="kopersprofiel-vastgoed" className="scroll-mt-24"><InlineVastgoedVoorkeuren relatie={relatie}
            onSave={(patch)=>store.updateRelatie(relatie.id,patch)}/></div>
          <div id="kopersprofiel-voorwaarden" className="scroll-mt-24"><InlineRelatieSectie titel="Matchvoorwaarden — hard versus voorkeur"
            relatie={relatie} velden={MATCHVOORWAARDENVELDEN}
            toonAlleVeldenInitieel
            onSave={(p)=>store.updateRelatie(relatie.id,p)}/></div>
          <InlineRelatieSectie titel="Beleggingshorizon en rendementsfocus" relatie={relatie}
            velden={BELEGGINGSAANPAKVELDEN} toonAlleVeldenInitieel
            onSave={(patch)=>store.updateRelatie(relatie.id,patch)}/>
          <div id="kopersprofiel-financiering" className="scroll-mt-24"><InlineRelatieSectie titel="Investering en financiering" relatie={relatie}
            velden={INVESTERINGSVELDEN} onSave={(p)=>store.updateRelatie(relatie.id,p)}/></div>
          {relatie.zoekRadiusCentrum?.trim()&&relatie.zoekRadiusWaarde!=null&&
            <section className="section-card p-5 sm:p-6">
              <PdokLocatieVerifier mode="woonplaats" recordId={relatie.id}
                centrum={relatie.zoekRadiusCentrum}
                latitude={relatie.zoekRadiusLat} longitude={relatie.zoekRadiusLon}
                bron={relatie.zoekRadiusBron}
                onSave={async point=>{
                  await store.updateRelatie(relatie.id,{
                    zoekRadiusLat:point.latitude,zoekRadiusLon:point.longitude,
                    zoekRadiusBron:point.bron,
                    zoekRadiusGeverifieerdOp:point.geverifieerdOp,
                  });
                  toast.success('Zoekcentrum bevestigd voor hemelsbrede matching');
                }}/>
            </section>}
          <InlineRelatieSectie titel="Aankoop, verkoop en notities" relatie={relatie}
            velden={NOTITIEVELDEN} onSave={(p)=>store.updateRelatie(relatie.id,p)}/>
          <section className="section-card p-5 sm:p-6 space-y-3">
            <h2 className="section-title">Activiteit en opvolging</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><p className="field-label">Laatste contact</p><p className="field-value">{laatsteContactDatum?formatDate(laatsteContactDatum):'—'}</p></div>
              <div><p className="field-label">Laatste activiteit</p><p className="field-value">{laatsteActiviteitDatum?formatDate(laatsteActiviteitDatum):'—'}</p></div>
              <div><p className="field-label">Volgende open taak</p><p className="field-value">{volgendeOpenTaak?`${deadlineLabel(volgendeOpenTaak)} · ${volgendeOpenTaak.titel}`:taken.some(t=>t.status==='wacht_op_reactie')?'Wachten op reactie':'—'}</p></div>
              <div><p className="field-label">Aangemaakt op</p><p className="field-value">{relatie.createdAt?formatDate(relatie.createdAt.slice(0,10)):'—'}</p></div>
            </div>
          </section>

          {/* Taken van de relatie en gekoppelde concrete deals, zonder duplicaten. */}
          <DossierTakenPanel taken={taken} defaultRelatieId={relatie.id}/>

                    {/* PIPELINE */}
          <RelatiePipelineSectie relatieId={relatie.id} />
          {BEZICHTIGINGEN_V1_ENABLED&&<Link className="text-sm underline" to={bezichtigingenHref({relatie:relatie.id})}>Bezichtigingen van deze relatie</Link>}
          {showConnectHistory&&(CONNECT_NAVIGATION_V2?<ConnectRelationLink relationId={relatie.id}/>:<Suspense fallback={null}><ConnectRelationAgreements key={relatie.id+':'+auth.user?.id} relationId={relatie.id}/></Suspense>)}

          <BrokerageLinkedPanel scope="relatie" targetId={relatie.id} objectId={null}/>
          {/* OFF-MARKET SIGNALEN */}
          <OffMarketSignalenSectie relatieId={relatie.id} />

          {/* Minder vaak benodigde administratie blijft volledig toegankelijk. */}
          <details className="rounded-lg border border-border bg-card">
            <summary className="cursor-pointer list-item px-5 py-4 text-sm font-medium text-foreground hover:bg-muted/30">
              Administratie en overige gegevens
              <span className="block mt-1 text-xs font-normal text-muted-foreground">
                Bedrijf, vestiging, NDA en herkomst
              </span>
            </summary>
            <div className="space-y-4 border-t border-border p-4">
              <InlineRelatieSectie titel="Bedrijf en algemene contactgegevens" relatie={relatie}
                velden={BEDRIJFSVELDEN} onSave={(p)=>store.updateRelatie(relatie.id,p)}/>
              <HandelsnamenPanel key={relatie.id} relatie={relatie} onSave={p=>store.updateRelatie(relatie.id,p)}/>
              <InlineRelatieSectie titel="Vestigingsgegevens" relatie={relatie}
                velden={VESTIGINGSVELDEN} onSave={(p)=>store.updateRelatie(relatie.id,p)}/>
              <InlineRelatieSectie titel="Communicatie en NDA" relatie={relatie}
                velden={COMMUNICATIEVELDEN} onSave={(p)=>store.updateRelatie(relatie.id,p)}/>
              <WebsiteProfielHerkomst relatieId={relatie.id}/>
            </div>
          </details>

          {/* DEALS */}
          {deals.length > 0 && (
            <section className="section-card">
              <header className="section-header"><h2 className="section-title">Gekoppelde deals ({deals.length})</h2></header>
              <div className="divide-y divide-border/70">
                {deals.map(deal => {
                  const obj = store.getObjectById(deal.objectId);
                  return (
                    <Link key={deal.id} to={`/deals/${deal.id}`} className="block px-5 py-3.5 hover:bg-muted/40 transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm text-foreground truncate">{obj?.titel}</p>
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            {obj?.plaats} · <span className="font-mono-data">{formatCurrency(obj?.vraagprijs)}</span>
                            {deal.commissieBedrag != null && ` · commissie ${formatCurrency(deal.commissieBedrag)}`}
                          </p>
                        </div>
                        <TrajectoryStageBadge objectId={deal.objectId} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}


        </div>

        <div className="space-y-4 lg:space-y-6 min-w-0">
          <div id="kopersprofiel-risico" className="scroll-mt-24"><RisicovoorkeurenPanel relatieId={relatie.id}
            voorkeuren={risicoData.voorkeuren} loading={risicoData.loading} fout={risicoData.fout}
            onSave={risicoData.bewaar} onDelete={risicoData.verwijder}/></div>
          <div id="kopersprofiel-rendement" className="scroll-mt-24"><RendementscriteriaPanel
            criteria={matchingData.criteria}
            zoekprofielen={zoekprofielen}
            loading={matchingData.loading}
            fout={matchingData.fout}
            onSave={matchingData.bewaarCriterium}
            onDelete={matchingData.verwijderCriterium}
          /></div>
          <section className="section-card">
            <header className="section-header">
              <h2 className="section-title">Aanvullende zoekprofielen ({zoekprofielen.length})</h2>
              <button onClick={() => { setZpBewerken(null); setZpOpen(true); }}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent/80">
                <Plus className="h-3 w-3" /> Zoekprofiel toevoegen
              </button>
            </header>
            <div className="divide-y divide-border/70">
              {zoekprofielen.length === 0 && (
                <p className="px-5 py-6 text-xs text-muted-foreground">
                  Geen aanvullende zoekrichtingen.
                </p>
              )}
              {zoekprofielen.map(zp => (
                <div key={zp.id} className="px-5 py-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-foreground truncate flex-1">{zp.naam}</p>
                    <div className="shrink-0 flex items-center gap-2">
                      {zp.status !== 'actief'&&<span className="text-[10px] text-muted-foreground">
                        {zp.status === 'pauze' ? 'Gepauzeerd' : 'Gearchiveerd'}
                      </span>}
                      <button type="button" aria-label={`Bewerk zoekprofiel ${zp.naam}`}
                        onClick={() => { setZpBewerken(zp); setZpOpen(true); }}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-border text-muted-foreground hover:text-accent hover:bg-muted/40"
                        title="Zoekprofiel bewerken">
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <ZoekprofielDetails profiel={zp}/>
                </div>
              ))}
            </div>
          </section>

          <ObjectvoorstellenPanel
            relatie={relatie}
            objecten={store.objecten}
            zoekprofielen={store.zoekprofielen}
            criteria={matchingData.criteria}
            risicovoorkeuren={risicoData.voorkeuren}
            risicoLoading={risicoData.loading}
            risicoFout={risicoData.fout}
            besluiten={matchingData.besluiten}
            loading={matchingData.loading}
            fout={matchingData.fout}
            onBesluit={matchingData.beoordeelObject}
            onWis={matchingData.wisObjectBeoordeling}
          />

          <Timeline relatieId={relatie.id} />
        </div>
      </div>

      <RelatieFormDialog open={editOpen} onOpenChange={setEditOpen} relatie={relatie} />
      <ContactMomentFormDialog open={logOpen} onOpenChange={setLogOpen} defaultRelatieId={relatie.id} />
      <TaakFormDialog open={nieuweTaakOpen} onOpenChange={setNieuweTaakOpen}
        defaultRelatieId={relatie.id}/>
    </div>
  );
}
