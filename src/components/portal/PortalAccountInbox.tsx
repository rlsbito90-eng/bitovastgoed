import { useState } from 'react';
import ContactAccessPanel from './ContactAccessPanel';
import type {maakContactControlClient,ContactControlResult} from '@/lib/portal/contactControlClient';
import AccountReactivationPanel from './AccountReactivationPanel';
import OnboardingReviewPanel from './OnboardingReviewPanel';
import type {maakOnboardingReviewClient,OnboardingApproval,OnboardingCorrection,ReactivationResult} from '@/lib/portal/onboardingReviewClient';
import { Button } from '@/components/ui/button';
import type { BeoordelingsActie, BeoordelingsAccount } from '@/lib/portal/accountBeoordeling';

export interface PortalInboxItem extends BeoordelingsAccount {
  naam: string;
  email: string;
  emailGeverifieerd: boolean;
  koppeling: 'uniek_contact' | 'alleen_relatie' | 'meerdere_matches' | 'geen_match';
}
export interface PortalContactOptie {
  relatieId: string;
  contactpersoonId: string;
  label: string;
}
interface Props {
  accounts: readonly PortalInboxItem[];
  parentBusy?:boolean;
  initialFilter?:keyof typeof labels|'alle';
  contactControl?:ReturnType<typeof maakContactControlClient>;
  onContactChanged?:(result:ContactControlResult)=>void;
  onboardingReview?:ReturnType<typeof maakOnboardingReviewClient>;
  onAccountApproved?:(result:OnboardingApproval)=>void;
  onAccountCorrected?:(result:OnboardingCorrection)=>void;
  onAccountReactivated?:(result:ReactivationResult)=>void;
  contactOpties: readonly PortalContactOptie[];
  contactOptiesPerAccount?:Readonly<Record<string,readonly PortalContactOptie[]>>;
  onBeoordeel(request: { accountId:string; expectedRevision:number; actie:BeoordelingsActie }): Promise<{ok:boolean}>;
}
const labels = { in_beoordeling:'In beoordeling', goedgekeurd:'Goedgekeurd', afgewezen:'Afgewezen', opgeschort:'Opgeschort', ingetrokken:'Ingetrokken' } as const;
const matchLabels = { uniek_contact:'Contactpersoon gevonden', alleen_relatie:'Relatie gevonden', meerdere_matches:'Meerdere overeenkomsten', geen_match:'Geen bestaande koppeling' } as const;

/** Isolated view, not registered as a CRM route until real authorized API exists. */
export default function PortalAccountInbox({accounts,parentBusy=false,initialFilter='in_beoordeling', contactOpties, contactOptiesPerAccount,onBeoordeel,onboardingReview,onAccountApproved,onAccountCorrected,onAccountReactivated,contactControl,onContactChanged}:Props) {
  const [filter,setFilter]=useState<keyof typeof labels|'alle'>(initialFilter);
  const [selectedId,setSelectedId]=useState('');
  const [search,setSearch]=useState('');
  const [contactKey,setContactKey]=useState('');
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  const [confirm,setConfirm]=useState<{accountId:string;expectedRevision:number;actie:BeoordelingsActie;contactLabel?:string}|null>(null);
  const locked=pending||parentBusy;
  const query=search.trim().toLocaleLowerCase('nl-NL');
  const visible=accounts.filter(a=>(filter==='alle'||a.status===filter)&&(!query||[a.naam,a.email,matchLabels[a.koppeling]].some(v=>v.toLocaleLowerCase('nl-NL').includes(query))));
  const selected=visible.find(a=>a.id===selectedId);
  const keyOf=(c:PortalContactOptie)=>JSON.stringify([c.relatieId,c.contactpersoonId]);
  const scopedOptions=contactOptiesPerAccount?(selected?contactOptiesPerAccount[selected.id]??[]:[]):contactOpties;
  const contact=scopedOptions.find(c=>keyOf(c)===contactKey);
  function vraagBevestiging(actie:BeoordelingsActie) { if(selected&&!locked) setConfirm({accountId:selected.id,expectedRevision:selected.revision,actie,contactLabel:actie.type==='goedkeuren'?contact?.label:undefined}); }
  function select(id:string) { setSelectedId(id); setContactKey(''); setConfirm(null); setMessage(''); }
  async function uitvoeren() {
    if (!selected||!confirm||locked) return;
    if (selected.id!==confirm.accountId||selected.revision!==confirm.expectedRevision) {setConfirm(null);setMessage('Het dossier is gewijzigd. Controleer de actuele gegevens.');return;}
    setPending(true);setMessage('');
    try {
      const result=await onBeoordeel({accountId:confirm.accountId,expectedRevision:confirm.expectedRevision,actie:confirm.actie});
      setMessage(result.ok?'Beoordeling verwerkt.':'Beoordeling niet verwerkt. Vernieuw het dossier en controleer de gegevens.');
      if(result.ok) setConfirm(null);
    } catch {setMessage('Beoordeling niet verwerkt. Probeer opnieuw.');}
    finally {setPending(false);}
  }
  return <section className="space-y-4 min-w-0" aria-label="Portalaccounts">
    <header><h1 className="text-xl font-semibold">Portalaccounts</h1><p className="text-sm text-muted-foreground">Beoordeel aanvragen en beheer toegang tot het besloten aanbod.</p></header>
    <div className="flex flex-wrap gap-2" aria-label="Accountstatus filter">
      {(['alle',...Object.keys(labels)] as (keyof typeof labels|'alle')[]).map(s=><Button key={s} size="sm" variant={filter===s?'default':'outline'} aria-pressed={filter===s} disabled={locked} onClick={()=>{setFilter(s);select('');}}>{s==='alle'?'Alle':labels[s]} ({accounts.filter(a=>s==='alle'||a.status===s).length})</Button>)}
    </div>
    <div className="space-y-1"><label htmlFor="portal-account-search" className="text-sm font-medium">Zoeken op deze pagina</label><input id="portal-account-search" type="search" className="block w-full rounded-md border bg-background p-2 text-sm" value={search} disabled={locked} onChange={e=>{setSearch(e.target.value);select('');}} placeholder="Naam, e-mail of koppeling"/><p className="text-xs text-muted-foreground">{visible.length} van {accounts.length} geladen accounts · zoekopdracht en filters gelden voor deze pagina.</p></div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="rounded-lg border divide-y">
        {visible.map(a=><button type="button" key={a.id} disabled={locked} aria-pressed={selectedId===a.id} onClick={()=>select(a.id)} className="w-full p-3 text-left hover:bg-muted focus-visible:outline focus-visible:outline-2 disabled:opacity-50"><span className="block font-medium break-words">{a.naam}</span><span className="block text-sm text-muted-foreground break-all">{a.email}</span><span className="block text-xs">{labels[a.status]} · {a.emailGeverifieerd?'E-mail geverifieerd':'E-mail niet geverifieerd'}</span><span className="block text-xs text-muted-foreground">{matchLabels[a.koppeling]}</span></button>)}
        {!visible.length&&<p className="p-4 text-sm text-muted-foreground">Geen accounts in deze selectie.</p>}
      </div>
      <div className="rounded-lg border p-4 space-y-3 min-w-0">
        {!selected?<p className="text-sm text-muted-foreground">Selecteer een account om te beoordelen.</p>:<>
          <h2 className="font-semibold break-words">{selected.naam}</h2><p className="text-sm break-all">{selected.email||'Geen geverifieerd e-mailadres'}</p><p className="text-sm">{labels[selected.status]} · {matchLabels[selected.koppeling]}</p>
          {contactControl&&onContactChanged&&selected.relatieId&&selected.contactpersoonId&&<ContactAccessPanel key={selected.id+':'+selected.revision+':'+selected.contactpersoonId} client={contactControl} relatieId={selected.relatieId} contactpersoonId={selected.contactpersoonId} disabled={locked||!!confirm} onChanged={onContactChanged}/>}
          {selected.status==='in_beoordeling'&&<>
            <p className="text-xs text-muted-foreground">1. Controleer e-mail en CRM-koppeling. 2. Beoordeel het actuele registratiebewijs en de bevoegdheid. 3. Bevestig de beoordeling.</p>
            <label className="block text-sm font-medium" htmlFor="portal-contact">CRM-relatie en contactpersoon</label>
            <select id="portal-contact" className="w-full rounded-md border bg-background p-2 text-sm" value={contactKey} disabled={locked} onChange={e=>{setContactKey(e.target.value);setConfirm(null);}}>
              <option value="">Selecteer een gecontroleerde koppeling</option>{scopedOptions.map(c=><option key={keyOf(c)} value={keyOf(c)}>{c.label}</option>)}
            </select>
            {contactOptiesPerAccount&&scopedOptions.length===0&&<p className="text-sm text-muted-foreground">Geen selecteerbare geverifieerde CRM-contactmatch. Controleer de bestaande relatiegegevens; maak geen automatische nieuwe relatie aan.</p>}
            {!selected.emailGeverifieerd&&<p className="text-sm text-muted-foreground">Goedkeuren kan pas na e-mailverificatie.</p>}
            {onboardingReview&&<OnboardingReviewPanel key={selected.id+':'+selected.revision} client={onboardingReview} accountId={selected.id} revision={selected.revision} contact={contact} emailVerified={selected.emailGeverifieerd} disabled={locked} onApproved={onAccountApproved} onCorrected={onAccountCorrected}/>}
            <div className="flex flex-wrap gap-2">{!onboardingReview&&<Button disabled={!selected.emailGeverifieerd||!contact||locked} onClick={()=>contact&&vraagBevestiging({type:'goedkeuren',relatieId:contact.relatieId,contactpersoonId:contact.contactpersoonId})}>Goedkeuren</Button>}<Button variant="outline" disabled={locked} onClick={()=>vraagBevestiging({type:'afwijzen'})}>Afwijzen</Button></div>
          </>}
          {selected.status==='opgeschort'&&onboardingReview&&<AccountReactivationPanel key={selected.id+':'+selected.revision} client={onboardingReview} accountId={selected.id} revision={selected.revision} emailVerified={selected.emailGeverifieerd} disabled={locked} onReactivated={onAccountReactivated}/>}
          <div className="flex flex-wrap gap-2">
          {selected.status==='goedgekeurd'&&<Button variant="outline" disabled={locked} onClick={()=>vraagBevestiging({type:'opschorten'})}>Opschorten</Button>}
          {(selected.status==='opgeschort'||selected.status==='afgewezen')&&<Button variant="outline" disabled={locked} onClick={()=>vraagBevestiging({type:'herbeoordelen'})}>{selected.status==='opgeschort'&&onboardingReview?'Nieuwe registratie beoordelen':'Opnieuw beoordelen'}</Button>}
          {selected.status!=='ingetrokken'&&<Button variant="destructive" disabled={locked} onClick={()=>vraagBevestiging({type:'intrekken'})}>Intrekken</Button>}
          </div>
          {confirm&&<div className="border rounded-md p-3 space-y-2" role="group" aria-label="Bevestig beoordeling"><p className="text-sm">Bevestig: {confirm.actie.type}{confirm.contactLabel?' — '+confirm.contactLabel:''}. Intrekken is definitief.</p><div className="flex flex-wrap gap-2"><Button disabled={locked} onClick={()=>void uitvoeren()}>{pending?'Verwerken…':'Bevestigen'}</Button><Button variant="outline" disabled={locked} onClick={()=>setConfirm(null)}>Annuleren</Button></div></div>}
          {message&&<p role="status" className="text-sm">{message}</p>}
        </>}
      </div>
    </div>
  </section>;
}
