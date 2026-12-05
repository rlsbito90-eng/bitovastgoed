import {useState,useRef} from 'react';
import {Button} from '@/components/ui/button';
import {commercialFactsSchema,type CommercialFacts} from '@/lib/portal/commercialFacts';
import DossierVoorstelLijst from './DossierVoorstelLijst';
import type {DossierVoorstellen} from '@/lib/portal/dossierVoorstellen';
import type {PublicatieInhoud} from '@/lib/portal/publicatieSnapshot';
export default function ConnectCommercialFacts({saved,inhoud,editable,onSave,voorstellen,value,onChange}:{saved:CommercialFacts;inhoud:PublicatieInhoud;editable:boolean;voorstellen?:DossierVoorstellen;onSave?:(facts:CommercialFacts)=>Promise<{ok:boolean}>;value?:CommercialFacts;onChange?:(facts:CommercialFacts)=>void}){
 const [local,setLocal]=useState(saved),[error,setError]=useState(false),[busy,setBusy]=useState(false);const running=useRef(false);
 const draft=value??local;
 const setDraft=(fn:(old:CommercialFacts)=>CommercialFacts)=>{const next=fn(draft);if(onChange)onChange(next);else setLocal(next);};
 const dirty=JSON.stringify(draft)!==JSON.stringify(saved);
 function change<K extends keyof CommercialFacts>(k:K,v:CommercialFacts[K]){setDraft(d=>({...d,[k]:v,...(k==='rendementsbasisBevestigd'?{}:{rendementsbasisBevestigd:false})}));setError(false);}
 const basisPossible=draft.huurgrondslag==='contractueel'&&draft.prijsconditie==='k.k.'&&Boolean(draft.peildatum)&&(inhoud.vraagprijs??0)>0&&(inhoud.jaarhuur??0)>0;
 async function save(){if(!onSave||running.current||!editable||!dirty)return;running.current=true;setBusy(true);setError(false);try{const data=commercialFactsSchema.parse(draft);if(data.rendementsbasisBevestigd&&!basisPossible)throw Error('Invalid yield basis');if(!(await onSave(data)).ok)setError(true);}catch{setError(true);}finally{running.current=false;setBusy(false);}}
 return <section className="border rounded-md p-4 space-y-3"><h3 className="font-semibold">Aanvullende publicatiekenmerken</h3><p className="text-sm text-muted-foreground">Vul uitsluitend gecontroleerde, extern vrij te geven gegevens in. Een leeg adres blijft afgeschermd.</p>
 {voorstellen&&<DossierVoorstelLijst items={voorstellen.kenmerken} current={draft} disabled={!editable||busy} onApply={item=>change(item.veld,item.waarde)}/>}
 <fieldset disabled={!editable||busy} className="grid sm:grid-cols-2 gap-3">
 {(['oppervlakteType','huurgrondslag','prijsconditie'] as const).map(k=><label key={k} className="text-sm">{({oppervlakteType:'Meetgrondslag',huurgrondslag:'Huurgrondslag',prijsconditie:'Prijsconditie'})[k]}<select className="block w-full border rounded-md bg-background p-2" value={draft[k]??''} onChange={e=>change(k,(e.target.value||null) as CommercialFacts[typeof k])}><option value="">Niet opgegeven</option>{({oppervlakteType:['BVO','VVO','GO','perceel'],huurgrondslag:['contractueel','feitelijk ontvangen','indicatief'],prijsconditie:['k.k.','v.o.n.']})[k].map(v=><option key={v}>{v}</option>)}</select></label>)}
 {(['adres','energielabel','bestemming','vergunningstatus','peildatum'] as const).map(k=><label key={k} className="text-sm capitalize">{k}<input className="block w-full border rounded-md bg-background p-2" type={k==='peildatum'?'date':'text'} maxLength={k==='energielabel'?10:200} value={draft[k]??''} onChange={e=>change(k,e.target.value||null)}/></label>)}
 {(['bouwjaar','aantalEenheden'] as const).map(k=><label key={k} className="text-sm">{k==='bouwjaar'?'Bouwjaar':'Aantal eenheden'}<input className="block w-full border rounded-md bg-background p-2" type="number" value={draft[k]??''} onChange={e=>change(k,e.target.value?Number(e.target.value):null)}/></label>)}
 <label className="text-sm sm:col-span-2">Transactievoorwaarden<textarea className="block w-full border rounded-md bg-background p-2" rows={3} maxLength={2000} value={draft.transactievoorwaarden??''} onChange={e=>change('transactievoorwaarden',e.target.value||null)}/></label>
 <label className="text-sm sm:col-span-2 flex items-start gap-2"><input type="checkbox" disabled={!basisPossible} checked={draft.rendementsbasisBevestigd} onChange={e=>change('rendementsbasisBevestigd',e.target.checked)}/> Ik bevestig dat de actuele contractuele jaarhuur en vraagprijs k.k. dezelfde verkoopomvang betreffen. BAR en factor mogen worden getoond.</label>
 </fieldset>
 {editable&&onSave&&<Button disabled={busy||!dirty} onClick={()=>void save()}>Kenmerken opslaan</Button>}{error&&<p role="alert" className="text-sm">Kenmerken niet opgeslagen. Controleer de invoer en versie.</p>}
 </section>;
}
