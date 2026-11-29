import PersoonsregisterDialog from '@/components/relatie/PersoonsregisterDialog';
import { Link } from 'react-router-dom';
// src/components/relatie/ContactpersonenPanel.tsx
// Beheer van contactpersonen per relatie (vergelijkbaar met HuurdersPanel).
// Primair + decision maker vlaggen. Bij toevoegen: indien nog geen primair
// aanwezig -> nieuwe wordt automatisch primair.

import { useState } from 'react';
import { useDataStore } from '@/hooks/useDataStore';
import {
  COMMUNICATIE_KANAAL_LABELS,
} from '@/data/mock-data';
import type {
  RelatieContactpersoon, CommunicatieKanaal,
} from '@/data/mock-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, Trash2, X, Check, Star, Phone, Mail, Linkedin } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  relatieId: string;
}

const leegContact = (relatieId: string): Omit<RelatieContactpersoon, 'id'> => ({
  relatieId,
  naam: '',
  functie: undefined,
  email: undefined,
  telefoon: undefined,
  linkedinUrl: undefined,
  isPrimair: false,
  decisionMaker: false,
  voorkeurKanaal: undefined,
  voorkeurTaal: 'nl',
  notities: undefined,
});

export default function ContactpersonenPanel({ relatieId }: Props) {
  const store = useDataStore();
  const contacts = store.getContactpersonenVoorRelatie(relatieId);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RelatieContactpersoon | null>(null);
  const [koppelen,setKoppelen]=useState<RelatieContactpersoon|null>(null);
  const [persoonOpen,setPersoonOpen]=useState<string|null>(null);

  const openNieuw = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (c: RelatieContactpersoon) => { setEditing(c); setFormOpen(true); };

  const handleDelete = async (id: string) => {
    if (!confirm('Contactpersoon verwijderen?')) return;
    try {
      await store.deleteContactpersoon(id);
      // Verse data uit DB ophalen voor zekerheid (voorkomt stale state)
      await store.refresh();
      toast.success('Contactpersoon verwijderd');
    } catch (err: any) {
      toast.error(err.message ?? 'Verwijderen mislukt');
    }
  };

  const ontkoppelPersoon = async (c: RelatieContactpersoon) => {
    if(!c.persoonId || !confirm('Deze contactpersoon losmaken van de andere ondernemingen? Alle contactgegevens, taken en historie blijven behouden.'))return;
    try {
      await store.updateContactpersoon(c.id,{persoonId:crypto.randomUUID()});
      await store.refresh();
      toast.success('Persoonskoppeling losgemaakt');
    } catch {
      toast.error('Persoonskoppeling kon niet worden losgemaakt');
    }
  };

  const handleSetPrimair = async (id: string) => {
    try {
      // Eerst alle anderen op false, dan deze op true
      const anderen = contacts.filter(c => c.id !== id && c.isPrimair);
      for (const a of anderen) {
        await store.updateContactpersoon(a.id, { isPrimair: false });
      }
      await store.updateContactpersoon(id, { isPrimair: true });
      await store.refresh();
      toast.success('Primaire contactpersoon gewijzigd');
    } catch (err: any) {
      toast.error(err.message ?? 'Wijzigen mislukt');
    }
  };

  return (
    <div className="space-y-3">
      {contacts.length === 0 && (
        <p className="text-sm text-muted-foreground italic px-1">
          Nog geen contactpersonen toegevoegd.
        </p>
      )}

      {contacts.map(c => (
        <div key={c.id} className="border border-border rounded-md p-3 flex items-start justify-between gap-3 bg-card">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={()=>openEdit(c)}
                aria-label={`Wijzig contactpersoon ${c.naam}`}
                className="-mx-2 min-h-10 rounded-md px-2 text-left font-medium text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                {c.naam}
              </button>
              {c.functie && <span className="text-xs text-muted-foreground">· {c.functie}</span>}
              {c.isPrimair && (
                <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider bg-accent/20 text-accent px-2 py-0.5 rounded-full">
                  <Star className="h-2.5 w-2.5 fill-current" /> Primair
                </span>
              )}
              {c.decisionMaker && (
                <span className="text-[10px] uppercase tracking-wider bg-muted px-2 py-0.5 rounded-full">
                  Decision maker
                </span>
              )}
            </div>
            {c.persoonId && (store.contactpersonen??contacts).some(p=>p.persoonId===c.persoonId&&p.relatieId!==relatieId)&&
              <div className="mt-2 text-xs text-muted-foreground">
                <span className="font-medium">Ook verbonden aan: </span>
                {[...new Set((store.contactpersonen??contacts).filter(p=>p.persoonId===c.persoonId&&p.relatieId!==relatieId).map(p=>p.relatieId))].map(id=>{
                  const onderneming=store.getRelatieById(id);
                  return onderneming?<Link key={id} to={`/relaties/${id}`} className="inline-block mr-2 text-primary hover:underline">{onderneming.bedrijfsnaam||'Relatie zonder bedrijfsnaam'}</Link>:null;
                })}
                <button type="button" onClick={()=>void ontkoppelPersoon(c)} className="block mt-1 text-muted-foreground hover:underline">Persoonskoppeling losmaken</button>
              </div>}
            <button type="button" onClick={()=>setPersoonOpen(c.persoonId?'persoon:'+c.persoonId:'contact:'+c.id)} className="mt-2 mr-3 text-xs text-primary hover:underline">Persoonsprofiel</button>
            {c.persoonId&&<button type="button" onClick={()=>setKoppelen(c)} className="mt-2 text-xs text-primary hover:underline">Onderneming koppelen</button>}
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2 mt-2 text-xs text-muted-foreground">
              <div><span className="font-medium">E-mail: </span>{c.email
                ? <a href={`mailto:${c.email}`} className="hover:text-foreground break-all">{c.email}</a>:'—'}</div>
              <div><span className="font-medium">Telefoon vast: </span>{c.telefoon
                ? <a href={`tel:${c.telefoon}`} className="hover:text-foreground">{c.telefoon}</a>:'—'}</div>
              <div><span className="font-medium">Mobiel: </span>{c.telefoonMobiel
                ? <a href={`tel:${c.telefoonMobiel}`} className="hover:text-foreground">{c.telefoonMobiel}</a>:'—'}</div>
              <div><span className="font-medium">LinkedIn: </span>{c.linkedinUrl
                ? <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">Profiel</a>:'—'}</div>
              <div><span className="font-medium">Voorkeur kanaal: </span>{c.voorkeurKanaal
                ? COMMUNICATIE_KANAAL_LABELS[c.voorkeurKanaal]:'—'}</div>
              <div><span className="font-medium">Taal: </span>{c.voorkeurTaal?.toUpperCase()??'—'}</div>
              <div className="sm:col-span-2 whitespace-pre-wrap break-words">
                <span className="font-medium">Notities: </span>{c.notities||'—'}
              </div>
            </div>
          </div>
          <div className="flex gap-1 shrink-0">
            {!c.isPrimair && (
              <button
                type="button"
                onClick={() => handleSetPrimair(c.id)}
                className="p-1.5 hover:bg-muted rounded transition-colors"
                title="Als primair markeren"
              >
                <Star className="h-4 w-4 text-muted-foreground" />
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDelete(c.id)}
              className="p-1.5 hover:bg-destructive/10 rounded transition-colors"
              aria-label="Verwijderen"
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </button>
          </div>
        </div>
      ))}

      <Button type="button" variant="outline" onClick={openNieuw} className="w-full sm:w-auto">
        <Plus className="h-4 w-4 mr-1" /> Contactpersoon toevoegen
      </Button>

      {persoonOpen&&<PersoonsregisterDialog key={persoonOpen} open initielePersoon={persoonOpen} onOpenChange={open=>{if(!open)setPersoonOpen(null);}}/>}
      {koppelen&&<OndernemingKoppelForm key={koppelen.id} contact={koppelen} onClose={()=>setKoppelen(null)}/>}
      {formOpen && (
        <ContactpersoonInlineForm
          relatieId={relatieId}
          contact={editing}
          heeftAlPrimair={contacts.some(c => c.isPrimair)}
          onClose={() => setFormOpen(false)}
        />
      )}
    </div>
  );
}

function OndernemingKoppelForm({contact,onClose}:{contact:RelatieContactpersoon;onClose:()=>void}){
  const store=useDataStore();
  const [zoek,setZoek]=useState('');
  const [doel,setDoel]=useState('');
  const [functie,setFunctie]=useState('');
  const [bezig,setBezig]=useState(false);
  const reeds=new Set((store.contactpersonen??[]).filter(c=>c.persoonId===contact.persoonId).map(c=>c.relatieId));
  const opties=store.relaties.filter(r=>r.bedrijfsnaam?.trim()&&!reeds.has(r.id)&&[r.bedrijfsnaam,...(r.handelsnamen??[])].some(n=>n.toLowerCase().includes(zoek.trim().toLowerCase()))).sort((a,b)=>a.bedrijfsnaam.localeCompare(b.bedrijfsnaam,'nl'));
  const geselecteerd=opties.find(r=>r.id===doel);
  const koppel=async()=>{
    if(bezig||!contact.persoonId||!geselecteerd)return;
    setBezig(true);
    try{
      await store.addContactpersoon({...leegContact(doel),persoonId:contact.persoonId,naam:contact.naam,functie:functie.trim()||undefined,isPrimair:!store.getContactpersonenVoorRelatie(doel).some(c=>c.isPrimair)});
      await store.refresh();
      toast.success('Onderneming gekoppeld');
      onClose();
    }catch{toast.error('Koppelen mislukt. Controleer of de persoon al aan deze onderneming is gekoppeld.');}
    finally{setBezig(false);}
  };
  return <div className="rounded-md border border-border p-3 space-y-3">
    <h4 className="text-sm font-semibold">Onderneming koppelen aan {contact.naam}</h4>
    <p className="text-xs text-muted-foreground">Kies een bestaande bedrijfsrelatie. Alleen de persoonsidentiteit en naam worden overgenomen; bedrijfsspecifieke contactgegevens en investeringsprofielen blijven gescheiden.</p>
    <Input aria-label="Zoek onderneming" value={zoek} onChange={e=>{setZoek(e.target.value);setDoel('');}} placeholder="Zoek onderneming…"/>
    <select aria-label="Te koppelen onderneming" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm" value={doel} onChange={e=>setDoel(e.target.value)}>
      <option value="">Kies onderneming</option>
      {opties.map(r=><option key={r.id} value={r.id}>{r.bedrijfsnaam}{r.kvkNummer?' · '+r.kvkNummer:''}</option>)}
    </select>
    <Input aria-label="Functie bij onderneming" value={functie} onChange={e=>setFunctie(e.target.value)} placeholder="Functie (optioneel)"/>
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onClose}>Annuleren</Button>
      <Button type="button" disabled={!geselecteerd||bezig} onClick={()=>void koppel()}>{bezig?'Bezig…':'Koppelen'}</Button>
    </div>
  </div>;
}

function ContactpersoonInlineForm({
  relatieId,
  contact,
  heeftAlPrimair,
  onClose,
}: {
  relatieId: string;
  contact: RelatieContactpersoon | null;
  heeftAlPrimair: boolean;
  onClose: () => void;
}) {
  const store = useDataStore();
  const isEdit = !!contact;
  const [bezig, setBezig] = useState(false);
  const [form, setForm] = useState<Omit<RelatieContactpersoon, 'id'>>(
    contact ? { ...contact } : { ...leegContact(relatieId), isPrimair: !heeftAlPrimair }
  );

  const set = <K extends keyof Omit<RelatieContactpersoon, 'id'>>(
    k: K, v: Omit<RelatieContactpersoon, 'id'>[K],
  ) => setForm(prev => ({ ...prev, [k]: v }));

  const bestaandePersoonGroep = contact?.persoonId ? (store.contactpersonen??[]).filter(p=>p.persoonId===contact.persoonId) : [];
  const magKoppelen = !isEdit || bestaandePersoonGroep.length <= 1;
  const reedsBijOnderneming = new Set((store.contactpersonen??[]).filter(p=>p.relatieId===relatieId&&p.id!==contact?.id).map(p=>p.persoonId));
  const koppelOpties = [...new Map((store.contactpersonen??[]).filter(p=>p.persoonId&&p.naam.trim()&&p.relatieId!==relatieId&&!!store.getRelatieById(p.relatieId)&&!reedsBijOnderneming.has(p.persoonId)).map(p=>[p.persoonId!,p])).values()]
    .sort((a,b)=>a.naam.localeCompare(b.naam,'nl'));
  const kiesPersoon = (id: string) => {
    const gekozen=koppelOpties.find(p=>p.persoonId===id);
    setForm(prev=>({...prev,persoonId:gekozen?.persoonId??contact?.persoonId,naam:prev.naam.trim()||gekozen?.naam||''}));
  };

  const submit = async () => {
    if (!form.naam.trim()) {
      toast.error('Naam is verplicht');
      return;
    }
    setBezig(true);
    try {
      if (isEdit && contact) {
        const patch = {...form};
        if (patch.persoonId===contact.persoonId) delete patch.persoonId;
        await store.updateContactpersoon(contact.id, patch);
        await store.refresh();
        toast.success('Contactpersoon bijgewerkt');
      } else {
        // Bij toevoegen: als deze primair wordt, anderen op false zetten
        if (form.isPrimair) {
          const huidigPrimair = store.getContactpersonenVoorRelatie(relatieId).filter(c => c.isPrimair);
          for (const p of huidigPrimair) {
            await store.updateContactpersoon(p.id, { isPrimair: false });
          }
        }
        await store.addContactpersoon(form);
        await store.refresh();
        toast.success('Contactpersoon toegevoegd');
      }
      onClose();
    } catch (err: any) {
      toast.error(err.message ?? 'Opslaan mislukt');
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="border border-accent/40 bg-accent/5 rounded-md p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{isEdit ? 'Contactpersoon bewerken' : 'Nieuwe contactpersoon'}</h4>
        <button type="button" onClick={onClose} className="p-1 hover:bg-muted rounded">
          <X className="h-4 w-4" />
        </button>
      </div>

      {magKoppelen && koppelOpties.length>0&&<div className="space-y-1.5">
        <Label htmlFor="bestaande-persoon">Koppel aan bestaande persoon (optioneel)</Label>
        <select id="bestaande-persoon" className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={form.persoonId===contact?.persoonId?'':form.persoonId??''}
          onChange={e=>kiesPersoon(e.target.value)}>
          <option value="">Geen nieuwe koppeling</option>
          {koppelOpties.map(p=><option key={p.persoonId} value={p.persoonId}>{p.naam} · {store.getRelatieById(p.relatieId)?.bedrijfsnaam||'Relatie zonder bedrijfsnaam'}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Koppel alleen dezelfde persoon. Functie, contactgegevens en investeringsprofiel blijven per onderneming afzonderlijk.</p>
      </div>}
      {!magKoppelen&&<p className="text-xs text-muted-foreground">Deze persoon is al aan meerdere ondernemingen gekoppeld.</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Naam *</Label>
          <Input value={form.naam} onChange={e => set('naam', e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Functie</Label>
          <Input value={form.functie ?? ''} onChange={e => set('functie', e.target.value)}
            placeholder="bv. Directeur, Acquisition Manager" />
        </div>
        <div className="space-y-1.5">
          <Label>E-mail</Label>
          <Input type="email" value={form.email ?? ''} onChange={e => set('email', e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Telefoon</Label>
          <Input value={form.telefoon ?? ''} onChange={e => set('telefoon', e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Mobiele telefoon</Label>
          <Input value={form.telefoonMobiel ?? ''} onChange={e => set('telefoonMobiel', e.target.value)} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>LinkedIn URL</Label>
          <Input value={form.linkedinUrl ?? ''} onChange={e => set('linkedinUrl', e.target.value)}
            placeholder="https://linkedin.com/in/..." />
        </div>
        <div className="space-y-1.5">
          <Label>Voorkeur kanaal</Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={form.voorkeurKanaal ?? ''}
            onChange={e => set('voorkeurKanaal', (e.target.value || undefined) as CommunicatieKanaal | undefined)}
          >
            <option value="">— Geen voorkeur —</option>
            {Object.entries(COMMUNICATIE_KANAAL_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Voorkeurstaal</Label>
          <select
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={form.voorkeurTaal ?? 'nl'}
            onChange={e => set('voorkeurTaal', e.target.value || undefined)}
          >
            <option value="nl">Nederlands</option>
            <option value="en">Engels</option>
            <option value="de">Duits</option>
            <option value="fr">Frans</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={form.isPrimair} onCheckedChange={v => set('isPrimair', !!v)} />
          Primaire contactpersoon
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={form.decisionMaker} onCheckedChange={v => set('decisionMaker', !!v)} />
          Decision maker
        </label>
      </div>

      <div className="space-y-1.5">
        <Label>Notities</Label>
        <Textarea rows={2} value={form.notities ?? ''} onChange={e => set('notities', e.target.value)} />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Annuleren</Button>
        <Button type="button" onClick={submit} disabled={bezig}>
          {bezig ? 'Bezig…' : (isEdit ? <><Check className="h-4 w-4 mr-1" />Opslaan</> : 'Toevoegen')}
        </Button>
      </div>
    </div>
  );
}
