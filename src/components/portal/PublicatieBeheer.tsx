import { useState,useRef,useCallback,useId,type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PropositiePresentatie from '../../../portal/PropositiePresentatie';
import DossierVoorstelLijst from './DossierVoorstelLijst';
import type {DossierVoorstellen} from '@/lib/portal/dossierVoorstellen';
import type {Presentatie} from '../../../portal/presentatie';
import ConnectVersionedObjectSettings from './ConnectVersionedObjectSettings';
import ConnectTypedObjectSettingsReview from './ConnectTypedObjectSettingsReview';
import type {maakTypedObjectConfigClient} from '@/lib/portal/typedObjectConfigReview';
import type {maakObjectConfigClient} from '@/lib/portal/objectTermsConfigClient';
import ConnectAgreementSettings from './ConnectAgreementSettings';
import {maakAgreementConcept,finaliseerAgreementConcept,type AgreementDraft} from '@/lib/portal/agreementPolicy';
import ConnectCommercialFacts from './ConnectCommercialFacts';
import ConnectMediaSelectie from './ConnectMediaSelectie';
import {commercialFactsSchema,type CommercialFacts} from '@/lib/portal/commercialFacts';
import {valideerMediaSelectie,type MediaSelectieItem,type DossierMediaOptie} from '@/lib/portal/mediaSelectie';
import {projectPresentatie} from '../../../portal/presentatie';
import ConnectDocumentDownload from './ConnectDocumentDownload';
import type { PublicatieConcept, PublicatieInhoud, TeaserInhoud } from '@/lib/portal/publicatieSnapshot';
import type { PublicatieNiveau } from '@/lib/portal/publicatieToegang';

export interface MachtigingOptie { id:string; label:string }
type Wijzigingen = Pick<PublicatieConcept,'niveau'|'inhoud'|'teaser'|'relatieMachtigingen'|'accountMachtigingen'>;
interface Props {
  concept: PublicatieConcept;
  presentatie?:Presentatie;
  voorstellen?:DossierVoorstellen;
  kenmerken?:CommercialFacts;
  voorwaarden?:AgreementDraft|null;
  versionedClient?:ReturnType<typeof maakObjectConfigClient>;
  typedReviewClient?:ReturnType<typeof maakTypedObjectConfigClient>;
  publicationBlocked?:boolean;
  termsBlocked?:boolean;
  mediaSelectie?:MediaSelectieItem[];
  mediaVoorselectie?:MediaSelectieItem[];
  mediaOpties?:DossierMediaOptie[];
  parentBusy?:boolean;
  mandaatGeldig?:boolean;
  onToestemmingKoppelen?:()=>Promise<{ok:boolean}>;
  onOpslaanGeheel?:(input:{id:string;expectedRevision:number;wijzigingen:Wijzigingen;kenmerken:CommercialFacts;voorwaarden?:AgreementDraft;media?:{selectie:MediaSelectieItem[];beoordeeld:true}})=>Promise<{ok:boolean}>;
  relatieOpties: readonly MachtigingOptie[];
  accountOpties: readonly MachtigingOptie[];
  /** Server must check rights, recipient IDs, version and consent independently. */
  onOpslaan: (input:{id:string;expectedRevision:number;wijzigingen:Wijzigingen})=>Promise<{ok:boolean}>;
  onStatus: (input:{id:string;expectedRevision:number;expectedConfigRevision?:number;actie:'publiceren'|'pauzeren'|'archiveren'})=>Promise<{ok:boolean}>;
}
const niveaus:Record<PublicatieNiveau,string>={openbaar:'Openbare teaser',besloten:'Alle goedgekeurde investeerders',geselecteerd:'Geselecteerde relaties',vertrouwelijk:'Individuele accounts'};
const blankTeaser:TeaserInhoud={titel:'',regio:'',vastgoedtype:'',samenvatting:''};
type EditorSection='inhoud'|'doelgroep'|'media'|'voorwaarden'|'controle';
function EditorPanel({title,summary,open,onToggle,children}:{title:string;summary:string;open:boolean;onToggle:()=>void;children:ReactNode}){
 const id=useId();
 return <section className="rounded-lg border min-w-0">
  <h3><button type="button" className="w-full flex items-center justify-between gap-3 p-3 sm:p-4 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={open} aria-controls={id} onClick={onToggle}>
   <span className="min-w-0"><span className="block font-medium text-sm">{title}</span><span className="block text-xs font-normal text-muted-foreground mt-1">{summary}</span></span><ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open?'rotate-180':''}`}/>
  </button></h3>
  <div id={id} hidden={!open}><div className="border-t p-3 sm:p-4 space-y-3 min-w-0">{children}</div></div>
 </section>;
}

/** Isolated editor: mount by object ID and revision. No direct CRM mutation.
 * Parent refreshes the saved server record after every successful command. */
export default function PublicatieBeheer(props:Props){
  return <PublicatieEditor key={props.concept.id+':'+props.concept.revision} {...props}/>;
}
function PublicatieEditor({concept,presentatie,voorstellen,kenmerken,voorwaarden,versionedClient,typedReviewClient,publicationBlocked=false,termsBlocked=false,mediaSelectie,mediaVoorselectie,mediaOpties,parentBusy,mandaatGeldig,onToestemmingKoppelen,onOpslaanGeheel,relatieOpties,accountOpties,onOpslaan,onStatus}:Props){
  const [draft,setDraft]=useState<Wijzigingen>({niveau:concept.niveau,inhoud:{...concept.inhoud},teaser:concept.teaser?{...concept.teaser}:null,relatieMachtigingen:[...concept.relatieMachtigingen],accountMachtigingen:[...concept.accountMachtigingen]});
  const [coreDirty,setDirty]=useState(false);
  const [facts,setFacts]=useState(kenmerken);
  const [agreements,setAgreements]=useState(()=>maakAgreementConcept(voorwaarden));
  const [media,setMedia]=useState(()=>mediaVoorselectie??mediaSelectie??[]);
  const [mediaReviewed,setMediaReviewed]=useState(false);
  const running=useRef(false);
  const integrated=Boolean(onOpslaanGeheel&&kenmerken&&mediaSelectie!==undefined&&mediaOpties);
  const factsDirty=integrated&&JSON.stringify(facts)!==JSON.stringify(kenmerken);
  const pendingReview=integrated&&Boolean(mediaVoorselectie?.length);
  const mediaDirty=integrated&&JSON.stringify(media)!==JSON.stringify(mediaVoorselectie??mediaSelectie);
  const saveMedia=mediaDirty||(pendingReview&&mediaReviewed);
  const [versionedReady,setVersionedReady]=useState<number|null>(null);
  const hasVersioned=!!(versionedClient||typedReviewClient);
  const agreementEnabled=!termsBlocked&&!hasVersioned&&integrated&&voorwaarden!==undefined;
  const agreementDirty=agreementEnabled&&JSON.stringify(agreements)!==JSON.stringify(voorwaarden);
  const agreementReady=termsBlocked?false:hasVersioned?versionedReady!==null:!agreementEnabled||(()=>{try{finaliseerAgreementConcept(agreements);return true;}catch{return false;}})();
  const dirty=coreDirty||factsDirty||saveMedia||agreementDirty;
  const currentPresentation=integrated?projectPresentatie(facts):presentatie;
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState(false);
  const [section,setSection]=useState<EditorSection|null>(null);
  const [termsOpened,setTermsOpened]=useState(false);
  const panel=(id:EditorSection)=>({open:section===id,onToggle:()=>{
    if(id==='voorwaarden')setTermsOpened(true);
    setSection(previous=>previous===id?null:id);
  }});
  const [confirmed,setConfirmed]=useState(false);
  const onVersionedReady=useCallback((revision:number|null)=>{setVersionedReady(revision);setConfirmed(false);},[]);
  const editable=concept.status==='concept'||concept.status==='gepauzeerd';
  const locked=busy||Boolean(parentBusy)||!editable;
  const mediaValid=!integrated||(()=>{try{valideerMediaSelectie(media,mediaOpties??[]);return true;}catch{return false;}})();
  const recipientsReady=draft.niveau==='geselecteerd'?draft.relatieMachtigingen.length>0&&draft.relatieMachtigingen.every(id=>relatieOpties.some(r=>r.id===id)):draft.niveau==='vertrouwelijk'?draft.accountMachtigingen.length>0&&draft.accountMachtigingen.every(id=>accountOpties.some(a=>a.id===id)):true;
  const contentReady=[draft.inhoud.titel,draft.inhoud.regio,draft.inhoud.vastgoedtype,draft.inhoud.samenvatting].every(v=>v.trim().length>0);
  const teaserReady=draft.niveau!=='openbaar'||Boolean(draft.teaser&&Object.values(draft.teaser).every(v=>v.trim()));
  const checks=[
   {label:'Mandaat',ok:mandaatGeldig!==false,detail:mandaatGeldig===undefined?'Servercontrole vereist':mandaatGeldig?'Geldig volgens geladen dossier':'Gecontroleerd mandaat vereist'},
   {label:'Verkoperstoestemming',ok:Boolean(concept.verkoperToestemmingVersie),detail:concept.verkoperToestemmingVersie?'Gekoppeld; actuele servercontrole volgt':'Koppel de bestaande toestemming'},
   {label:'Publicatie-inhoud',ok:contentReady&&teaserReady,detail:contentReady&&teaserReady?'Verplichte inhoud ingevuld':'Vul de ontbrekende object- of teasergegevens in'},
   {label:'Ontvangers',ok:recipientsReady,detail:recipientsReady?'Doelgroep ingevuld':'Selecteer beschikbare ontvangers'},
   {label:'Documentvrijgave',ok:mediaValid&&!pendingReview&&!mediaDirty,detail:!mediaValid?'Verwijder ongeldige of niet beschikbare bestanden':pendingReview||mediaDirty?'Beoordeel en sla de mediaselectie op':'Geen openstaande mediaselectie'},
   {label:'Geheimhouding en koperfee',ok:agreementReady,detail:agreementReady?'Lokale voorwaardencontrole gereed':'Open Commerciële voorwaarden en beoordeel de toepasselijke voorwaarden'},
   {label:'Concept opslaan',ok:!dirty,detail:dirty?'Sla de wijzigingen op':'Geen onopgeslagen wijzigingen'}
  ];
  const publishReady=!publicationBlocked&&editable&&checks.every(c=>c.ok)&&!busy&&!parentBusy;
  const saveBlocked=locked||!dirty||!mediaValid||(mediaDirty&&!mediaReviewed);
  function change(patch:Partial<Wijzigingen>){
    setDraft(d=>({...d,...patch}));setDirty(true);setConfirmed(false);setNotice('');
  }
  function inhoud<K extends keyof PublicatieInhoud>(key:K,value:PublicatieInhoud[K]){
    setDraft(d=>({...d,inhoud:{...d.inhoud,[key]:value}}));setDirty(true);setConfirmed(false);
    if(key==='vraagprijs'||key==='jaarhuur'||key==='oppervlakte')setFacts(f=>f?{...f,rendementsbasisBevestigd:false}:f);
  }
  function teaser(key:keyof TeaserInhoud,value:string){
    setDraft(d=>({...d,teaser:{...(d.teaser??blankTeaser),[key]:value}}));setDirty(true);setConfirmed(false);
  }
  function toggle(id:string,key:'relatieMachtigingen'|'accountMachtigingen'){
    change({[key]:draft[key].includes(id)?draft[key].filter(x=>x!==id):[...draft[key],id]});
  }
  async function run(action:'opslaan'|'publiceren'|'pauzeren'|'archiveren'){
    if(busy||parentBusy||running.current||(action==='opslaan'&&saveBlocked)||(action==='publiceren'&&(!publishReady||!confirmed)))return;
    running.current=true;setBusy(true);setNotice('');
    try{
      const wijzigingen:Wijzigingen={...draft,teaser:draft.niveau==='openbaar'?draft.teaser:null,
        relatieMachtigingen:draft.niveau==='geselecteerd'?draft.relatieMachtigingen:[],
        accountMachtigingen:draft.niveau==='vertrouwelijk'?draft.accountMachtigingen:[]};
      const base={id:concept.id,expectedRevision:concept.revision,wijzigingen};
      const result=action==='opslaan'?(integrated&&onOpslaanGeheel?
        await onOpslaanGeheel({...base,kenmerken:commercialFactsSchema.parse(facts),...(agreementEnabled?{voorwaarden:agreements}:{}),...(saveMedia?{media:{selectie:valideerMediaSelectie(media,mediaOpties??[]),beoordeeld:true as const}}:{})}):
        await onOpslaan(base)):await onStatus({id:concept.id,expectedRevision:concept.revision,actie:action,...(action==='publiceren'&&hasVersioned&&versionedReady!==null?{expectedConfigRevision:versionedReady}:{})});
      setNotice(result.ok?'Opdracht verwerkt. Vernieuw het dossier voor de actuele versie.':'Opdracht niet verwerkt. Controleer de actuele gegevens.');
      if(result.ok)setConfirmed(false);
      // Keep dirty until parent loads new server revision.
    }catch{setNotice('Opdracht niet verwerkt. Probeer opnieuw.');}
    finally{running.current=false;setBusy(false);}
  }
  const choices=draft.niveau==='geselecteerd'?relatieOpties:accountOpties;
  const key=draft.niveau==='geselecteerd'?'relatieMachtigingen':'accountMachtigingen';
  return <section className="space-y-4 min-w-0" aria-label="Publicatiebeheer">
    <header className="space-y-1"><h2 className="text-lg font-semibold">Publicatiebeheer</h2><p className="text-sm text-muted-foreground">Status: {concept.status} · Versie {concept.revision}</p>{editable&&<p className="text-sm font-medium" role="status">{dirty?'Onopgeslagen wijzigingen · ':''}{checks.filter(c=>c.ok).length} van {checks.length} controles gereed</p>}</header>
    <div className="flex flex-wrap gap-2"><Button variant={preview?'outline':'default'} onClick={()=>{setPreview(false);setConfirmed(false);}}>Bewerken</Button><Button variant={preview?'default':'outline'} onClick={()=>setPreview(true)}>Externe preview</Button></div>
    {preview&&<div className="rounded-lg border p-4 space-y-3">
      <PropositiePresentatie inhoud={draft.inhoud} presentatie={currentPresentation}/>
      {draft.niveau==='openbaar'&&<div className="border-t pt-3"><p className="text-xs uppercase text-muted-foreground">Afzonderlijke openbare teaser</p><h3 className="font-semibold">{draft.teaser?.titel}</h3><p>{draft.teaser?.regio} · {draft.teaser?.vastgoedtype}</p><p className="text-sm whitespace-pre-wrap">{draft.teaser?.samenvatting}</p></div>}
      <p className="text-xs text-muted-foreground">Preview van de geselecteerde inhoud; geen bewijs dat de propositie is gepubliceerd.</p>
    </div>}
    <div hidden={preview}><div className="space-y-2">
      <EditorPanel title="Objectpresentatie" summary={contentReady?'Objectgegevens en omschrijving':'Verplichte inhoud ontbreekt'} {...panel('inhoud')}>
        {voorstellen&&<><DossierVoorstelLijst items={voorstellen.kern} current={draft.inhoud} disabled={locked} onApply={item=>inhoud(item.veld,item.waarde)}/>{voorstellen.oppervlakten.length>0&&<div className="text-xs text-muted-foreground">Beschikbare oppervlaktes in dossier: {voorstellen.oppervlakten.map(x=>x.label+': '+new Intl.NumberFormat('nl-NL').format(x.waarde)+' m²').join(' · ')}. Kies eerst de juiste meetgrondslag bij kenmerken.</div>}</>}
        <div className="grid sm:grid-cols-2 gap-3">{(['titel','regio','vastgoedtype','verhuursituatie','strategie'] as const).map(k=><label key={k} className="block text-sm capitalize">{k}<input className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.inhoud[k]??''} disabled={locked} onChange={e=>inhoud(k,e.target.value||((k==='strategie'||k==='verhuursituatie')?null:''))}/></label>)}
        {(['vraagprijs','jaarhuur','oppervlakte'] as const).map(k=><label key={k} className="block text-sm capitalize">{k}<input type="number" min="0" className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.inhoud[k]??''} disabled={locked} onChange={e=>inhoud(k,e.target.value===''?null:Number(e.target.value))}/></label>)}</div>
        <label className="block text-sm font-medium">Objectomschrijving (redactie via ChatGPT of Claude)<textarea rows={5} className="block w-full border rounded-md bg-background p-2 mt-1" disabled={locked} value={draft.inhoud.samenvatting} onChange={e=>inhoud('samenvatting',e.target.value)}/></label>
        {integrated&&facts&&<ConnectCommercialFacts saved={kenmerken!} value={facts} onChange={next=>{setFacts(next);setConfirmed(false);}} inhoud={draft.inhoud} editable={!locked} voorstellen={voorstellen}/>}
      </EditorPanel>
      <EditorPanel title="Zichtbaarheid en doelgroep" summary={niveaus[draft.niveau]+(recipientsReady?'':' · ontvangers ontbreken')} {...panel('doelgroep')}>
        <label className="block text-sm font-medium">Publicatieniveau<select className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.niveau} disabled={locked} onChange={e=>change({niveau:e.target.value as PublicatieNiveau})}>{Object.entries(niveaus).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
        {draft.niveau==='openbaar'&&<fieldset className="border rounded-md p-3 space-y-2" disabled={locked}><legend>Openbare teaser (afzonderlijke vrijgave vereist)</legend>{(['titel','regio','vastgoedtype','samenvatting'] as const).map(k=><label key={k} className="block text-sm">Teaser {k}<textarea rows={k==='samenvatting'?3:1} className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.teaser?.[k]??''} onChange={e=>teaser(k,e.target.value)}/></label>)}</fieldset>}
        {(draft.niveau==='geselecteerd'||draft.niveau==='vertrouwelijk')&&<fieldset className="border rounded-md p-3 space-y-2" disabled={locked}><legend>Handmatige toegangsselectie ({draft[key].length})</legend>{choices.map(c=><label key={c.id} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={draft[key].includes(c.id)} onChange={()=>toggle(c.id,key)}/>{c.label}</label>)}{!choices.length&&<p className="text-sm text-muted-foreground">Geen ontvangers beschikbaar.</p>}</fieldset>}
      </EditorPanel>
      <EditorPanel title="Beeldmateriaal en documenten" summary={pendingReview||mediaDirty?'Mediaselectie beoordelen':'Foto’s, brochure en conceptdocumenten'} {...panel('media')}>
        {integrated&&facts&&<ConnectMediaSelectie saved={mediaVoorselectie??mediaSelectie!} pendingReview={pendingReview} value={media} onChange={next=>{setMedia(next);setMediaReviewed(false);setConfirmed(false);}} reviewValue={mediaReviewed} onReview={setMediaReviewed} options={mediaOpties!} editable={!locked} voorselectie={mediaVoorselectie}/>}
        {pendingReview&&<p className="text-sm font-medium">Voorselectie opgeslagen; beoordeel het beeldmateriaal voordat je publiceert.</p>}
        {mediaDirty&&!mediaReviewed&&<p className="text-sm text-muted-foreground">Controleer de gewijzigde mediaselectie voordat je het gehele concept opslaat.</p>}
        {!dirty&&!busy&&<ConnectDocumentDownload concept={concept} presentatie={presentatie}/>}
        {dirty&&<p className="text-xs text-muted-foreground">Sla het concept op om documenten van de actuele versie te genereren.</p>}
      </EditorPanel>
      <EditorPanel title="Commerciële voorwaarden" summary={hasVersioned&&!termsOpened?'Open om voorwaarden te laden':agreementReady?'Lokale voorwaardencontrole gereed':'Voorwaarden controleren'} {...panel('voorwaarden')}>
        {agreementEnabled&&<ConnectAgreementSettings value={agreements} disabled={locked} onChange={next=>{setAgreements(next);setConfirmed(false);}}/>}
        {typedReviewClient&&termsOpened&&<ConnectTypedObjectSettingsReview client={typedReviewClient} publicationId={concept.id} objectId={concept.objectId} publicationRevision={concept.revision} indicatieveKoopsom={concept.inhoud.vraagprijs} disabled={locked||preview} onReady={onVersionedReady}/>}
        {!typedReviewClient&&versionedClient&&termsOpened&&<div><ConnectVersionedObjectSettings client={versionedClient} publicationId={concept.id} objectId={concept.objectId} publicationRevision={concept.revision} indicatieveKoopsom={concept.inhoud.vraagprijs} disabled={locked||preview} onReady={onVersionedReady}/></div>}
        {!agreementEnabled&&!hasVersioned&&<p className="text-sm text-muted-foreground">{termsBlocked?'Juridische koppeling nog niet beschikbaar. Bewerk en bewaar het gewone concept; voorwaarden en publicatie blijven gesloten.':'Geen afzonderlijke voorwaardeneditor beschikbaar.'}</p>}
      </EditorPanel>
      <EditorPanel title="Publicatiecontrole" summary={checks.filter(c=>c.ok).length+' van '+checks.length+' controles gereed'} {...panel('controle')}>
        {editable&&<section aria-label="Publicatiecontrole" className="rounded-lg border p-3 space-y-2"><h3 className="font-medium text-sm">Voor publicatie</h3><div className="grid gap-2 sm:grid-cols-2">{checks.map(c=><div key={c.label} className="flex gap-2 text-sm"><span aria-hidden="true">{c.ok?'✓':'○'}</span><div><p className="font-medium">{c.label}</p><p className="text-xs text-muted-foreground">{c.detail}</p></div></div>)}</div><p className="text-xs text-muted-foreground">Dit is een lokale controle van het geladen concept. De server beslist over de actuele rechten, revisies en vrijgave.</p></section>}
        <p className="text-sm">Verkoperstoestemming: {concept.verkoperToestemmingVersie?'Vastgelegd; servercontrole vereist':'Ontbreekt'}</p>
        {editable&&onToestemmingKoppelen&&<Button variant="outline" disabled={locked||dirty} onClick={()=>{if(window.confirm('Koppel de reeds vastgelegde verkoperstoestemming aan deze publicatie. Hiermee wordt geen nieuwe toestemming verleend.'))void onToestemmingKoppelen();}}>Bestaande toestemming koppelen</Button>}
      </EditorPanel>
    </div></div>
    <div className="flex flex-wrap gap-2">
      {editable&&<Button disabled={saveBlocked} onClick={()=>void run('opslaan')}>Concept opslaan</Button>}
      {publicationBlocked&&<p role="status" className="text-sm text-muted-foreground">Publicatie blijft gesloten tijdens de juridische overgang. Je kunt het concept blijven bewerken.</p>}
      {editable&&<Button variant="outline" disabled={!publishReady} onClick={()=>{setPreview(true);setConfirmed(true);}}>Publicatie beoordelen</Button>}
      {concept.status==='gepubliceerd'&&<Button variant="outline" disabled={busy||parentBusy} onClick={()=>void run('pauzeren')}>Pauzeren</Button>}
      {concept.status==='gepauzeerd'&&<Button variant="outline" disabled={busy||parentBusy||dirty} onClick={()=>{if(window.confirm('Propositie definitief archiveren?'))void run('archiveren');}}>Archiveren</Button>}
    </div>
    {confirmed&&<div className="border rounded-md p-3 space-y-2"><p className="text-sm">Controleer de redactioneel goedgekeurde objectomschrijving, preview, toestemming en toegangsselectie. Publicatie wordt pas uitgevoerd na servercontrole.</p><Button disabled={!publishReady} onClick={()=>void run('publiceren')}>Publicatie bevestigen</Button><Button variant="outline" disabled={busy} onClick={()=>setConfirmed(false)}>Annuleren</Button></div>}
    {notice&&<p role="status" className="text-sm">{notice}</p>}
  </section>;
}
