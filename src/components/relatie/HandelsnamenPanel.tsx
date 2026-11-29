import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {toast} from 'sonner';
import {normaliseerHandelsnamen} from '@/lib/relaties/handelsnamen';
import type {Relatie} from '@/data/mock-data';
export default function HandelsnamenPanel({relatie,onSave}:{relatie:Relatie;onSave:(patch:Partial<Relatie>)=>Promise<void>}){
  const [invoer,setInvoer]=useState('');
  const [bezig,setBezig]=useState(false);
  const namen=relatie.handelsnamen??[];
  const save=async(next:string[])=>{
    if(bezig)return;
    setBezig(true);
    try{await onSave({handelsnamen:next});setInvoer('');toast.success('Handelsnamen bijgewerkt');}
    catch{toast.error('Handelsnamen konden niet worden opgeslagen');}
    finally{setBezig(false);}
  };
  const toevoegen=()=>{
    const next=normaliseerHandelsnamen([...namen,invoer],relatie.bedrijfsnaam);
    if(next.length===namen.length){toast.info('Voer een aanvullende, unieke handelsnaam in.');return;}
    void save(next);
  };
  return <section className="rounded-lg border border-border p-4 space-y-3">
    <h3 className="text-sm font-semibold">Handelsnamen</h3>
    <p className="text-xs text-muted-foreground">Andere namen waaronder dezelfde onderneming actief is. Een afzonderlijke rechtspersoon krijgt een eigen relatie.</p>
    {namen.length>0?<ul className="space-y-1">{namen.map(n=><li key={n} className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>{n}</span><Button type="button" variant="ghost" size="sm" disabled={bezig} onClick={()=>void save(namen.filter(x=>x!==n))} aria-label={'Verwijder handelsnaam '+n}>Verwijderen</Button>
    </li>)}</ul>:<p className="text-xs text-muted-foreground">Geen aanvullende handelsnamen.</p>}
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();toevoegen();}}>
      <Input className="flex-1 min-w-[120px]" aria-label="Nieuwe handelsnaam" placeholder="Handelsnaam toevoegen" value={invoer} onChange={e=>setInvoer(e.target.value)} maxLength={200}/>
      <Button type="submit" variant="outline" disabled={bezig||!invoer.trim()}>Toevoegen</Button>
    </form>
  </section>;
}
