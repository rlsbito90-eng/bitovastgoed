import {useState} from 'react';
import {addPreparationDays,PREPARATION_CLAUSE_DRAFT} from '@/lib/portal/mandatePreparation';
import {bepaalMandaatbewaking,mandaatOpvolgdatums} from '@/lib/portal/mandateMonitoring';
import {Button} from '@/components/ui/button';
import {mandateRegistration,type PublicatieWorkspace,type PublicatieCommand,type MandateRegistration} from '@/lib/portal/connectPublicatieClient';
const labels={ontbreekt:'Ontbreekt',akkoord:'Akkoord vastgelegd',actief:'Actief',verlopen:'Verlopen',opgezegd:'Opgezegd',toestemming_vervallen:'Toestemming vervallen'};
const fmt=(s:string)=>Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('nl-NL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Amsterdam'}).format(new Date(s)):'Onbekend';
const fmtDay=(s:string)=>s.split('-').reverse().join('-');
export default function ConnectMandaat({workspace,busy,onCommand}:{workspace:PublicatieWorkspace;busy:boolean;onCommand:(c:PublicatieCommand)=>Promise<{ok:boolean}>}){
 const m=workspace.mandaat,parties=workspace.mandaatPartijen??[],current=m&&m.status!=='ontbreekt'?m:null;
 const monitoring=bepaalMandaatbewaking(m,new Date()),opvolgdatums=mandaatOpvolgdatums(m);
 const [open,setOpen]=useState(false),[stop,setStop]=useState(false),[reason,setReason]=useState(''),[checked,setChecked]=useState(false);
 const [form,setForm]=useState<Omit<MandateRegistration,'actie'|'expectedMandate'|'gecontroleerd'>>({partijId:parties.length===1?parties[0].id:'',vorm:'publicatie',dagen:45,nawerkingMaanden:12,akkoordOp:'',uiterlijkPubliceren:'',tekst:'',uitzonderingen:'',bewijs:'',kanaal:'email',niveau:'besloten',locatie:'regio',media:{fotos:false,documenten:false}});
 const [customDeadline,setCustomDeadline]=useState(false);
 function change<K extends keyof typeof form>(k:K,v:(typeof form)[K]){setForm(f=>({...f,[k]:v,...(k==='akkoordOp'&&!customDeadline?{uiterlijkPubliceren:addPreparationDays(String(v).slice(0,10))}:{})}));setChecked(false);}
 function resetDeadline(){setCustomDeadline(false);change('uiterlijkPubliceren',addPreparationDays(form.akkoordOp.slice(0,10)));}
 const draft=mandateRegistration.safeParse({...form,actie:'mandaat_registreren',expectedMandate:current?.id??null,gecontroleerd:checked});
 const canRegister=workspace.concept?.status!=='gepubliceerd'&&(!current||current.status==='opgezegd'||current.status==='verlopen');
 const input='block w-full rounded-md border bg-background p-2 mt-1 text-sm';
 return <section className="border rounded-md p-3 space-y-3 min-w-0"><h3 className="font-semibold text-sm">Exclusief publicatie- en samenwerkingsmandaat</h3>
 <p className="text-sm font-medium">{m?labels[m.status]:'Mandaatstatus niet beschikbaar'}</p>
 {current?<><p className="text-sm">{current.partij} · {current.dagen} dagen · {current.nawerkingMaanden} maanden nawerking</p><dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
 <div><dt className="text-xs text-muted-foreground">Akkoord ontvangen</dt><dd className="font-medium tabular-nums">{fmt(current.akkoordOp)}</dd></div>
 <div><dt className="text-xs text-muted-foreground">Uiterlijk publiceren</dt><dd className="font-medium tabular-nums">{fmt(current.uiterlijkPubliceren)}</dd></div>
 <div><dt className="text-xs text-muted-foreground">Start exclusiviteit</dt><dd className="font-medium tabular-nums">{current.start?fmt(current.start):'Nog niet gestart'}</dd></div>
 <div><dt className="text-xs text-muted-foreground">Einde exclusiviteit (afgesproken)</dt><dd className="font-medium tabular-nums">{current.einde?fmt(current.einde):'Nog niet bepaald'}</dd></div>
 {current.opgezegdOp&&<div><dt className="text-xs text-muted-foreground">Beëindiging geregistreerd</dt><dd className="font-medium tabular-nums">{fmt(current.opgezegdOp)}</dd></div>}
 </dl>{current.reden&&<p className="text-sm break-words">{current.reden}</p>}</>:<p className="text-sm text-muted-foreground">Geen exclusief akkoord. Gerichte interne bemiddeling blijft mogelijk.</p>}
 {opvolgdatums&&current?.status==='actief'&&monitoring.fase!=='verlopen'&&monitoring.fase!=='onbekend'&&<div className="border-t pt-2 space-y-1 text-sm"><p className="font-medium">Opvolgplanning</p><dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 tabular-nums"><dt>Eerste opvolging</dt><dd>{fmtDay(opvolgdatums.eersteOpvolging)}</dd><dt>Hoge prioriteit</dt><dd>{fmtDay(opvolgdatums.hogePrioriteit)}</dd><dt>Urgente opvolging</dt><dd>{fmtDay(opvolgdatums.urgenteOpvolging)}</dd></dl></div>}
 {monitoring.fase==='voorbereiding'&&<p className="text-xs text-muted-foreground">Nog {monitoring.resterendeDagen} kalenderdagen tot de uiterste publicatiedatum. De exclusiviteitsperiode begint pas bij publicatie.</p>}
 {monitoring.fase==='actief'&&<p className="text-xs text-muted-foreground">Nog {monitoring.resterendeDagen} kalenderdagen exclusiviteit.</p>}
 {(monitoring.fase==='herinnering'||monitoring.fase==='hoog'||monitoring.fase==='urgent')&&<div role="status" className="rounded-md border p-2 text-sm space-y-1"><p className="font-medium">{monitoring.fase==='urgent'?'Urgent: mandaat loopt af':monitoring.fase==='hoog'?'Verlenging opvolgen':'Verlenging voorbereiden'} · {monitoring.resterendeDagen===0?'vandaag':monitoring.resterendeDagen+' kalenderdagen'}</p><p className="text-xs text-muted-foreground">Neem contact op met de verkoper. Een nieuw gecontroleerd akkoord is vereist; de huidige einddatum blijft gelden.</p></div>}
 {monitoring.fase==='verlopen'&&<p role="status" className="text-sm font-medium">Mandaattermijn verstreken. Controleer nieuw akkoord vóór herpublicatie.</p>}
 {canRegister&&parties.length>0&&!open&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setOpen(true)}>Schriftelijk akkoord registreren</Button>}
 {canRegister&&parties.length===0&&<p className="text-xs text-muted-foreground">Koppel eerst de bevoegde eigenaar, verkoper of aanbieder aan het object.</p>}
 {current&&current.status!=='opgezegd'&&!stop&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setStop(true)}>Opzegging registreren</Button>}
 {stop&&current&&<div className="space-y-2 border-t pt-3"><label className="text-sm">Reden beëindiging<textarea className={input} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><p className="text-xs">Publicatie wordt direct gepauzeerd. Het interne dossier blijft bestaan. Dit beëindigt niet automatisch andere afspraken.</p><Button type="button" disabled={busy||!reason.trim()} onClick={()=>void onCommand({actie:'mandaat_opzeggen',expectedMandate:current.id,reden:reason.trim()})}>Opzegging bevestigen</Button> <Button type="button" variant="outline" disabled={busy} onClick={()=>setStop(false)}>Annuleren</Button></div>}
 {open&&canRegister&&<fieldset disabled={busy} className="space-y-3 border-t pt-3">
 <p className="text-xs text-muted-foreground">Registreer uitsluitend werkelijk ontvangen schriftelijk akkoord. Dit formulier verstuurt niets en is geen handtekening van de verkoper.</p>
 <label className="text-sm">Contractspartij<select className={input} value={form.partijId} onChange={e=>change('partijId',e.target.value)}><option value="">Selecteer partij</option>{parties.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
 <label className="text-sm">Vorm<select className={input} value={form.vorm} onChange={e=>change('vorm',e.target.value as typeof form.vorm)}><option value="publicatie">Publicatie-exclusiviteit</option><option value="volledig">Volledige verkoopexclusiviteit</option></select></label>
 <div className="grid grid-cols-2 gap-2"><label className="text-sm">Looptijd<select className={input} value={form.dagen} onChange={e=>change('dagen',Number(e.target.value) as typeof form.dagen)}>{[14,30,45,60,90].map(d=><option key={d} value={d}>{d} dagen</option>)}</select></label><label className="text-sm">Nawerking (maanden)<input className={input} type="number" min={0} max={12} value={form.nawerkingMaanden} onChange={e=>change('nawerkingMaanden',e.target.valueAsNumber)}/></label></div>
 <label className="text-sm">Akkoord ontvangen (NL tijd)<input type="datetime-local" className={input} value={form.akkoordOp} onChange={e=>change('akkoordOp',e.target.value)}/></label>
 <div className="space-y-1"><label className="text-sm">Uiterlijke publicatiedatum (inclusief)<input type="date" className={input} value={form.uiterlijkPubliceren} onChange={e=>{setCustomDeadline(true);change('uiterlijkPubliceren',e.target.value);}}/></label><p className="text-xs text-muted-foreground">Standaard 7 kalenderdagen na de akkoorddatum. De afgesproken 45 dagen (of gekozen looptijd) beginnen afzonderlijk bij eerste publicatie.</p><Button type="button" variant="outline" size="sm" disabled={!form.akkoordOp} onClick={resetDeadline}>Gebruik standaardtermijn</Button></div>
 <label className="text-sm">Exact overeengekomen voorwaarden<textarea className={input} rows={5} maxLength={12000} value={form.tekst} onChange={e=>change('tekst',e.target.value)}/></label>
 <details className="text-xs text-muted-foreground"><summary>Concept voorbereidingsafspraak</summary><p className="whitespace-pre-wrap mt-1">{PREPARATION_CLAUSE_DRAFT}</p><p>Alleen ter vergelijking met het daadwerkelijk ontvangen akkoord; niet automatisch toevoegen. Juridische toetsing vereist.</p></details>
 <label className="text-sm">Uitzonderingen / bestaande onderhandelingen<textarea className={input} rows={2} maxLength={3000} value={form.uitzonderingen} onChange={e=>change('uitzonderingen',e.target.value)}/></label>
 <label className="text-sm">Kanaal<select className={input} value={form.kanaal} onChange={e=>change('kanaal',e.target.value as typeof form.kanaal)}><option value="email">E-mail</option><option value="whatsapp">WhatsApp</option><option value="overeenkomst">Overeenkomst</option></select></label>
 <label className="text-sm">Bewijsreferentie in dossier<input className={input} maxLength={500} value={form.bewijs} onChange={e=>change('bewijs',e.target.value)} placeholder="Verwijzing naar opgeslagen akkoord"/></label>
 <label className="text-sm">Toegestane doelgroep<select className={input} value={form.niveau} onChange={e=>change('niveau',e.target.value as typeof form.niveau)}><option value="besloten">Alle goedgekeurde investeerders</option><option value="geselecteerd">Geselecteerde relaties</option><option value="vertrouwelijk">Individuele accounts</option></select></label>
 <label className="text-sm">Maximale locatieweergave<select className={input} value={form.locatie} onChange={e=>change('locatie',e.target.value as typeof form.locatie)}>{['verborgen','regio','plaats','adres'].map(s=><option key={s} value={s}>{s}</option>)}</select></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.media.fotos} onChange={e=>change('media',{...form.media,fotos:e.target.checked})}/> Foto's toegestaan</label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.media.documenten} onChange={e=>change('media',{...form.media,documenten:e.target.checked})}/> Documenten/plattegronden toegestaan</label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/> Ik heb bevoegdheid, schriftelijk akkoord, uitzonderingen en publicatiescope gecontroleerd.</label>
 <Button type="button" disabled={busy||!draft.success} onClick={()=>{if(draft.success)void onCommand(draft.data);}}>Akkoord vastleggen</Button> <Button type="button" variant="outline" onClick={()=>setOpen(false)}>Sluiten</Button>
 </fieldset>}
 </section>;
}
