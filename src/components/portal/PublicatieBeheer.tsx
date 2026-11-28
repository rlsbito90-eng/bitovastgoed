import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { PublicatieConcept, PublicatieInhoud, TeaserInhoud } from '@/lib/portal/publicatieSnapshot';
import type { PublicatieNiveau } from '@/lib/portal/publicatieToegang';

export interface MachtigingOptie { id:string; label:string }
type Wijzigingen = Pick<PublicatieConcept,'niveau'|'inhoud'|'teaser'|'relatieMachtigingen'|'accountMachtigingen'>;
interface Props {
  concept: PublicatieConcept;
  relatieOpties: readonly MachtigingOptie[];
  accountOpties: readonly MachtigingOptie[];
  /** Server must check rights, recipient IDs, version and consent independently. */
  onOpslaan: (input:{id:string;expectedRevision:number;wijzigingen:Wijzigingen})=>Promise<{ok:boolean}>;
  onStatus: (input:{id:string;expectedRevision:number;actie:'publiceren'|'pauzeren'|'archiveren'})=>Promise<{ok:boolean}>;
}
const niveaus:Record<PublicatieNiveau,string>={openbaar:'Openbare teaser',besloten:'Alle goedgekeurde investeerders',geselecteerd:'Geselecteerde relaties',vertrouwelijk:'Individuele accounts'};
const euro=(v:number|null)=>v===null?'Niet vrijgegeven':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v);
const blankTeaser:TeaserInhoud={titel:'',regio:'',vastgoedtype:'',samenvatting:''};

/** Isolated editor: mount by object ID and revision. No direct CRM mutation.
 * Parent refreshes the saved server record after every successful command. */
export default function PublicatieBeheer(props:Props){
  return <PublicatieEditor key={props.concept.id+':'+props.concept.revision} {...props}/>;
}
function PublicatieEditor({concept,relatieOpties,accountOpties,onOpslaan,onStatus}:Props){
  const [draft,setDraft]=useState<Wijzigingen>({niveau:concept.niveau,inhoud:{...concept.inhoud},teaser:concept.teaser?{...concept.teaser}:null,relatieMachtigingen:[...concept.relatieMachtigingen],accountMachtigingen:[...concept.accountMachtigingen]});
  const [dirty,setDirty]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const editable=concept.status==='concept'||concept.status==='gepauzeerd';
  const locked=busy||!editable;
  function change(patch:Partial<Wijzigingen>){
    setDraft(d=>({...d,...patch}));setDirty(true);setConfirmed(false);setNotice('');
  }
  function inhoud<K extends keyof PublicatieInhoud>(key:K,value:PublicatieInhoud[K]){
    setDraft(d=>({...d,inhoud:{...d.inhoud,[key]:value}}));setDirty(true);setConfirmed(false);
  }
  function teaser(key:keyof TeaserInhoud,value:string){
    setDraft(d=>({...d,teaser:{...(d.teaser??blankTeaser),[key]:value}}));setDirty(true);setConfirmed(false);
  }
  function toggle(id:string,key:'relatieMachtigingen'|'accountMachtigingen'){
    change({[key]:draft[key].includes(id)?draft[key].filter(x=>x!==id):[...draft[key],id]});
  }
  async function run(action:'opslaan'|'publiceren'|'pauzeren'|'archiveren'){
    if(busy)return;
    setBusy(true);setNotice('');
    try{
      const result=action==='opslaan'?await onOpslaan({id:concept.id,expectedRevision:concept.revision,wijzigingen:{...draft,
        teaser:draft.niveau==='openbaar'?draft.teaser:null,
        relatieMachtigingen:draft.niveau==='geselecteerd'?draft.relatieMachtigingen:[],
        accountMachtigingen:draft.niveau==='vertrouwelijk'?draft.accountMachtigingen:[],
      }}):await onStatus({id:concept.id,expectedRevision:concept.revision,actie:action});
      setNotice(result.ok?'Opdracht verwerkt. Vernieuw het dossier voor de actuele versie.':'Opdracht niet verwerkt. Controleer de actuele gegevens.');
      if(result.ok)setConfirmed(false);
      // Keep dirty until parent loads new server revision.
    }catch{setNotice('Opdracht niet verwerkt. Probeer opnieuw.');}
    finally{setBusy(false);}
  }
  const choices=draft.niveau==='geselecteerd'?relatieOpties:accountOpties;
  const key=draft.niveau==='geselecteerd'?'relatieMachtigingen':'accountMachtigingen';
  return <section className="space-y-4 min-w-0" aria-label="Publicatiebeheer">
    <header><h2 className="text-lg font-semibold">Publicatiebeheer</h2><p className="text-sm text-muted-foreground">Status: {concept.status} · Versie {concept.revision}</p></header>
    <div className="flex flex-wrap gap-2"><Button variant={preview?'outline':'default'} onClick={()=>setPreview(false)}>Bewerken</Button><Button variant={preview?'default':'outline'} onClick={()=>setPreview(true)}>Externe preview</Button></div>
    {preview?<div className="rounded-lg border p-4 space-y-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">Besloten aanbod · {draft.inhoud.regio}</p>
      <h3 className="font-semibold text-xl break-words">{draft.inhoud.titel||'Titel ontbreekt'}</h3>
      <p className="text-sm break-words whitespace-pre-wrap">{draft.inhoud.samenvatting}</p>
      <div className="grid grid-cols-2 gap-3 text-sm"><div>Vraagprijs<strong className="block">{euro(draft.inhoud.vraagprijs)}</strong></div><div>Jaarhuur<strong className="block">{euro(draft.inhoud.jaarhuur)}</strong></div><div>Oppervlakte<strong className="block">{draft.inhoud.oppervlakte===null?'Niet vrijgegeven':draft.inhoud.oppervlakte+' m²'}</strong></div><div>Type<strong className="block">{draft.inhoud.vastgoedtype}</strong></div></div>
      {draft.inhoud.verhuursituatie&&<p className="text-sm">Verhuur: {draft.inhoud.verhuursituatie}</p>}
      {draft.inhoud.strategie&&<p className="text-sm">Strategie: {draft.inhoud.strategie}</p>}
      {draft.niveau==='openbaar'&&<div className="border-t pt-3"><p className="text-xs uppercase text-muted-foreground">Afzonderlijke openbare teaser</p><h3 className="font-semibold">{draft.teaser?.titel}</h3><p>{draft.teaser?.regio} · {draft.teaser?.vastgoedtype}</p><p className="text-sm whitespace-pre-wrap">{draft.teaser?.samenvatting}</p></div>}
      <p className="text-xs text-muted-foreground">Preview van de geselecteerde inhoud; geen bewijs dat de propositie is gepubliceerd.</p>
    </div>:<>
      <label className="block text-sm font-medium">Publicatieniveau<select className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.niveau} disabled={locked} onChange={e=>change({niveau:e.target.value as PublicatieNiveau})}>{Object.entries(niveaus).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <div className="grid sm:grid-cols-2 gap-3">{(['titel','regio','vastgoedtype','verhuursituatie','strategie'] as const).map(k=><label key={k} className="block text-sm capitalize">{k}<input className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.inhoud[k]??''} disabled={locked} onChange={e=>inhoud(k,e.target.value||((k==='strategie'||k==='verhuursituatie')?null:''))}/></label>)}
      {(['vraagprijs','jaarhuur','oppervlakte'] as const).map(k=><label key={k} className="block text-sm capitalize">{k}<input type="number" min="0" className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.inhoud[k]??''} disabled={locked} onChange={e=>inhoud(k,e.target.value===''?null:Number(e.target.value))}/></label>)}</div>
      <label className="block text-sm font-medium">Externe samenvatting<textarea rows={5} className="block w-full border rounded-md bg-background p-2 mt-1" disabled={locked} value={draft.inhoud.samenvatting} onChange={e=>inhoud('samenvatting',e.target.value)}/></label>
      {draft.niveau==='openbaar'&&<fieldset className="border rounded-md p-3 space-y-2" disabled={locked}><legend>Openbare teaser (afzonderlijke vrijgave vereist)</legend>{(['titel','regio','vastgoedtype','samenvatting'] as const).map(k=><label key={k} className="block text-sm">Teaser {k}<textarea rows={k==='samenvatting'?3:1} className="block w-full border rounded-md bg-background p-2 mt-1" value={draft.teaser?.[k]??''} onChange={e=>teaser(k,e.target.value)}/></label>)}</fieldset>}
      {(draft.niveau==='geselecteerd'||draft.niveau==='vertrouwelijk')&&<fieldset className="border rounded-md p-3 space-y-2" disabled={locked}><legend>Handmatige toegangsselectie ({draft[key].length})</legend>{choices.map(c=><label key={c.id} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={draft[key].includes(c.id)} onChange={()=>toggle(c.id,key)}/>{c.label}</label>)}{!choices.length&&<p className="text-sm text-muted-foreground">Geen ontvangers beschikbaar.</p>}</fieldset>}
    </>}
    <p className="text-sm">Verkoperstoestemming: {concept.verkoperToestemmingVersie?'Vastgelegd; servercontrole vereist':'Ontbreekt'}</p>
    <div className="flex flex-wrap gap-2">
      {editable&&<Button disabled={!dirty||busy} onClick={()=>void run('opslaan')}>Concept opslaan</Button>}
      {editable&&<Button variant="outline" disabled={dirty||busy||!concept.verkoperToestemmingVersie} onClick={()=>{setPreview(true);setConfirmed(true);}}>Publicatie beoordelen</Button>}
      {concept.status==='gepubliceerd'&&<Button variant="outline" disabled={busy} onClick={()=>void run('pauzeren')}>Pauzeren</Button>}
      {concept.status==='gepauzeerd'&&<Button variant="outline" disabled={busy||dirty} onClick={()=>{if(window.confirm('Propositie definitief archiveren?'))void run('archiveren');}}>Archiveren</Button>}
    </div>
    {confirmed&&<div className="border rounded-md p-3 space-y-2"><p className="text-sm">Controleer de preview, toestemming en toegangsselectie. Publicatie wordt pas uitgevoerd na servercontrole.</p><Button disabled={busy||dirty} onClick={()=>void run('publiceren')}>Publicatie bevestigen</Button><Button variant="outline" disabled={busy} onClick={()=>setConfirmed(false)}>Annuleren</Button></div>}
    {notice&&<p role="status" className="text-sm">{notice}</p>}
  </section>;
}
