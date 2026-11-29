import {useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
import {useDataStore} from '@/hooks/useDataStore';
import {maakPersoonsregister} from '@/lib/relaties/ondernemingsKoppelingen';

export default function PersoonsregisterDialog({open,onOpenChange,initielePersoon}:{open:boolean;onOpenChange:(open:boolean)=>void;initielePersoon?:string}){
  const {relaties,contactpersonen,pipelineKandidaten,zoekprofielen}=useDataStore();
  const [zoek,setZoek]=useState('');
  const [limiet,setLimiet]=useState(30);
  const [selectie,setSelectie]=useState<string|undefined>(initielePersoon);
  const register=useMemo(()=>maakPersoonsregister(contactpersonen??[],relaties??[]),[contactpersonen,relaties]);
  const geselecteerd=register.find(p=>p.sleutel===selectie);
  const gefilterd=register.filter(p=>[...p.namen,...p.verbindingen.flatMap(v=>[v.relatie.bedrijfsnaam,...(v.relatie.handelsnamen??[]),v.contact.functie??''])].some(n=>n.toLocaleLowerCase('nl-NL').includes(zoek.trim().toLocaleLowerCase('nl-NL'))));
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="w-[calc(100%_-_2rem)] max-w-3xl max-h-[85vh] overflow-y-auto overflow-x-hidden">
      <DialogHeader><DialogTitle>{geselecteerd?'Persoonsprofiel':'Personen'}</DialogTitle><DialogDescription>Personen en hun onderneminggebonden contactgegevens. Alleen expliciete koppelingen worden samengebracht.</DialogDescription></DialogHeader>
      {geselecteerd?<div className="space-y-3">
        <Button type="button" variant="ghost" size="sm" onClick={()=>setSelectie(undefined)}>← Alle personen</Button>
        <div><h3 className="text-lg font-semibold break-words">{geselecteerd.namen[0]||'Naam niet ingevuld'}</h3>
          {geselecteerd.namen.length>1&&<p className="text-xs text-muted-foreground">Ook geregistreerd als: {geselecteerd.namen.slice(1).join(', ')}</p>}
          <p className="text-xs text-muted-foreground">{geselecteerd.verbindingen.length} onderneming(en)</p>
        </div>
        {geselecteerd.verbindingen.map(({relatie:r,contact:c})=><article key={c.id} className="rounded-lg border border-border p-3 space-y-2">
          <div className="flex flex-wrap justify-between gap-2"><h4 className="font-medium text-sm">{r.bedrijfsnaam||'Relatie zonder bedrijfsnaam'}</h4>
            <Link to={`/relaties/${r.id}`} onClick={()=>onOpenChange(false)} className="text-xs text-primary hover:underline">Open onderneming</Link></div>
          <p className="text-xs text-muted-foreground">{[c.functie,r.kvkNummer?'KVK '+r.kvkNummer:null,c.isPrimair?'Primair':null].filter(Boolean).join(' · ')}</p>
          {(r.handelsnamen??[]).length>0&&<p className="text-xs">Handelsnamen: {r.handelsnamen!.join(', ')}</p>}
          <div className="text-sm space-y-1 break-words">
            {c.email&&<div>E-mail: <a className="text-primary hover:underline" href={'mailto:'+c.email}>{c.email}</a></div>}
            {c.telefoon&&<div>Telefoon: <a className="text-primary hover:underline" href={'tel:'+c.telefoon}>{c.telefoon}</a></div>}
            {c.telefoonMobiel&&<div>Mobiel: <a className="text-primary hover:underline" href={'tel:'+c.telefoonMobiel}>{c.telefoonMobiel}</a></div>}
          </div>
          <p className="text-xs text-muted-foreground">{(zoekprofielen??[]).filter(z=>z.relatieId===r.id&&z.status==='actief').length} actieve zoekprofielen · {(pipelineKandidaten??[]).filter(k=>k.relatieId===r.id&&k.pipelineFase!=='afgevallen'&&k.pipelineFase!=='afgerond').length} actieve kandidaattrajecten</p>
        </article>)}
        <p className="text-xs text-muted-foreground">Wijzig functie, contactgegevens, koppelingen en investeringscriteria in de betreffende onderneming. Er wordt niets over andere ondernemingen heen overschreven.</p>
      </div>:<div className="space-y-3">
        <Input aria-label="Zoek persoon of onderneming" placeholder="Zoek persoon of onderneming…" value={zoek} onChange={e=>{setZoek(e.target.value);setLimiet(30);}}/>
        <p className="text-xs text-muted-foreground">{gefilterd.length} personen · alleen geregistreerde contactpersonen</p>
        <div className="divide-y divide-border">{gefilterd.slice(0,limiet).map(p=><button type="button" key={p.sleutel} onClick={()=>setSelectie(p.sleutel)} className="w-full text-left py-3 px-2 hover:bg-muted/40 rounded-md">
          <span className="block font-medium text-sm">{p.namen[0]||'Naam niet ingevuld'}</span>
          <span className="block text-xs text-muted-foreground break-words">{p.verbindingen.map(v=>v.relatie.bedrijfsnaam||'Relatie zonder bedrijfsnaam').join(' · ')}</span>
        </button>)}</div>
        {!gefilterd.length&&<p className="text-sm text-muted-foreground">Geen personen gevonden.</p>}
        {gefilterd.length>limiet&&<Button type="button" variant="outline" onClick={()=>setLimiet(x=>x+30)}>Meer personen tonen</Button>}
      </div>}
    </DialogContent>
  </Dialog>;
}
