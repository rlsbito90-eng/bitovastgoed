import {Link} from 'react-router-dom';
import {BEZICHTIGINGEN_V1_ENABLED,bezichtigingenHref} from '@/lib/bezichtigingen/feature';
import { COMMERCIELE_PRIORITEITEN, COMMERCIELE_PRIORITEIT_LABELS, effectieveCommercielePrioriteit, type CommercielePrioriteit } from '@/lib/commercielePrioriteit';
import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useDataStore } from '@/hooks/useDataStore';
import { heractiveerKandidaatAtomair } from '@/lib/relaties/kandidaatAfwijzingActie';
import { datumVandaagNL } from '@/lib/relaties/aanbiedingRegistreren';
import {
  PIPELINE_FASES, INTERESSE_LABELS, VOLGENDE_ACTIE_LABELS,
  type PipelineKandidaat, type PipelineFase, type InteresseNiveau, type VolgendeActieType,
} from '@/data/mock-data';
import { toast } from 'sonner';
import { getRelatieDropdownLabel } from '@/lib/relatieNaam';
import ContactMomentFormDialog from '@/components/forms/ContactMomentFormDialog';
import AanbiedingsReactieDialog from '@/components/forms/AanbiedingsReactieDialog';
import { laatsteGestructureerdeAfwijzing, formatteerAfwijsredenen } from '@/lib/relaties/aanbiedingsReacties';
import { getLaatsteContactDatum } from '@/lib/relatieContact';
import { MessageSquarePlus, MessageSquareText } from 'lucide-react';
import { format } from 'date-fns';
import { useBiedingen } from '@/hooks/useBiedingen';
import { fmtEur } from '@/lib/biedingen/format';
import { getNegotiationPositions } from '@/lib/biedingen/progression';
import { nl } from 'date-fns/locale';

const ConnectInterestFollowup=lazy(()=>import('@/components/portal/ConnectInterestFollowup'));
const ConnectAgreementHistory=lazy(()=>import('@/components/portal/ConnectAgreementHistory'));

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kandidaat: PipelineKandidaat;
}

export default function PipelineKandidaatDialog({ open, onOpenChange, kandidaat: oorspronkelijkeKandidaat }: Props) {
  const { updatePipelineKandidaat, getRelatieById, getObjectById, contactpersonen, contactMoments, pipelineKandidaten, refresh } = useDataStore();
  const kandidaat=pipelineKandidaten.find(k=>k.id===oorspronkelijkeKandidaat.id)??oorspronkelijkeKandidaat;
  const object=getObjectById(kandidaat.objectId);
  const [heractivatieReden,setHeractivatieReden]=useState('');
  const heractivatieId=useRef<string|null>(null);
  const heractivatieBezig=useRef(false);
  const [form, setForm] = useState<PipelineKandidaat>(kandidaat);
  const [saving, setSaving] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [afwijzingOpen,setAfwijzingOpen]=useState(false);
  const laatsteAfwijzing=laatsteGestructureerdeAfwijzing(
    kandidaat.relatieId,kandidaat.objectId,contactMoments??[],
  );

  useEffect(() => { if (open) setForm(kandidaat); }, [open, kandidaat]);
  useEffect(()=>{setHeractivatieReden('');heractivatieId.current=null;},[open,kandidaat.id]);

  const laatsteContact = getLaatsteContactDatum(kandidaat.relatieId, contactMoments);
  const { items: objectBiedingen } = useBiedingen({ objectId: kandidaat.objectId });
  const kandidaatBiedingen = useMemo(
    () => objectBiedingen.filter(b => b.relatieId === kandidaat.relatieId),
    [objectBiedingen, kandidaat.relatieId],
  );
  const positie = useMemo(
    () => getNegotiationPositions(kandidaatBiedingen)[0] ?? null,
    [kandidaatBiedingen],
  );

  const relatie = getRelatieById(kandidaat.relatieId);
  const set = <K extends keyof PipelineKandidaat>(k: K, v: PipelineKandidaat[K]) =>
    setForm(f => ({ ...f, [k]: v }));

  const heractiveer=async()=>{
    if(saving||heractivatieBezig.current||kandidaat.pipelineFase!=='afgevallen'||object?.status!=='beschikbaar'||object.isArchived)return;
    heractivatieBezig.current=true;
    setSaving(true);
    try{
      heractivatieId.current??=crypto.randomUUID();
      await heractiveerKandidaatAtomair({
        objectId:kandidaat.objectId,relatieId:kandidaat.relatieId,
        reden:heractivatieReden,requestId:heractivatieId.current,datum:datumVandaagNL(),
      });
      await refresh();
      toast.success('Kandidaat opnieuw geactiveerd. Er is niets verstuurd.');
      onOpenChange(false);
    }catch(err:any){toast.error(err.message??'Heractivatie mislukt');}
    finally{heractivatieBezig.current=false;setSaving(false);}
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const OPTIONAL_NULLABLE_KEYS: (keyof PipelineKandidaat)[] = [
        'notities',
        'teaserVerstuurdOp', 'ndaVerstuurdOp', 'ndaGetekendOp', 'informatieGedeeldOp',
        'bezichtigingDatum',
        'laatsteContactdatum', 'volgendeActie', 'volgendeActieOmschrijving', 'volgendeActieDatum',
        'zoekprofielId',
      ];
      const patch: any = { ...form };
      if (form.commercielePrioriteit === kandidaat.commercielePrioriteit) delete patch.commercielePrioriteit;
      // Deze velden zijn voortaan alleen een projectie van de centrale biedingenmodule.
      delete patch.biedingBedrag;
      delete patch.biedingVoorwaarden;
      delete patch.financieringsvoorbehoud;
      delete patch.gewensteLevering;
      // De vrije tekst is alleen nog historische weergave. Nieuwe afwijzingen
      // krijgen hun gecodeerde bron in contact_moments. Voorkom overschrijven
      // door een oud en eventueel gelijktijdig geopend kandidaatformulier.
      delete patch.redenAfgevallen;
      if (patch.pipelineFase === 'afgevallen' && kandidaat.pipelineFase !== 'afgevallen') {
        setAfwijzingOpen(true);
        setSaving(false);
        return;
      }
      for (const k of OPTIONAL_NULLABLE_KEYS) {
        if (patch[k] === undefined || patch[k] === '') patch[k] = null;
      }
      await updatePipelineKandidaat(kandidaat.id, patch);
      toast.success('Pipeline bijgewerkt');
      onOpenChange(false);
    } catch (err: any) {
      toast.error(`Bijwerken mislukt: ${err.message ?? 'onbekende fout'}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pipeline — {relatie ? getRelatieDropdownLabel(relatie, contactpersonen) : 'Kandidaat'}</DialogTitle>
        </DialogHeader>
        {BEZICHTIGINGEN_V1_ENABLED&&<Link className="text-sm underline" to={bezichtigingenHref({kandidaat:kandidaat.id})} onClick={()=>onOpenChange(false)}>Bezichtigingen van deze kandidaat</Link>}

        <Tabs defaultValue="status" className="w-full">
          <TabsList className="w-full">
            <TabsTrigger value="status">Status</TabsTrigger>
            <TabsTrigger value="documenten">Documenten</TabsTrigger>
            <TabsTrigger value="bieding">Biedingen</TabsTrigger>
            <TabsTrigger value="opvolging">Opvolging</TabsTrigger>
          </TabsList>

          <TabsContent value="status" className="space-y-3 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Pipeline-fase</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.pipelineFase}
                  disabled={kandidaat.pipelineFase==='afgevallen'}
                  onChange={e => set('pipelineFase', e.target.value as PipelineFase)}
                >
                  {PIPELINE_FASES.map(f => (
                    <option key={f.key} value={f.key}
                      disabled={f.key==='afgevallen' && kandidaat.pipelineFase!=='afgevallen'}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Interesse-niveau</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.interesseNiveau}
                  disabled={kandidaat.pipelineFase==='afgevallen'}
                  onChange={e => set('interesseNiveau', e.target.value as InteresseNiveau)}
                >
                  {(Object.keys(INTERESSE_LABELS) as InteresseNiveau[]).map(n => (
                    <option key={n} value={n}>{INTERESSE_LABELS[n]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="kandidaat-prioriteit">Commerciële prioriteit</Label>
              <select id="kandidaat-prioriteit" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={form.commercielePrioriteit ?? ''} onChange={e=>set('commercielePrioriteit',e.target.value ? e.target.value as CommercielePrioriteit : null)}>
                <option value="">Volgt object · {COMMERCIELE_PRIORITEIT_LABELS[effectieveCommercielePrioriteit(object?.commercielePrioriteit)]}</option>
                {COMMERCIELE_PRIORITEITEN.map(p=><option key={p} value={p}>{COMMERCIELE_PRIORITEIT_LABELS[p]}</option>)}
              </select>
            </div>
            {kandidaat.pipelineFase==='afgevallen'&&<div className="rounded-md border border-border p-3 space-y-2">
              <div className="text-sm font-medium">Kandidaat opnieuw activeren</div>
              <p className="text-xs text-muted-foreground">Bijvoorbeeld na een prijswijziging. De oorspronkelijke afwijzing blijft in de historie. De kandidaat begint bij Match gevonden; er wordt geen aanbieding verstuurd.</p>
              <Label htmlFor="heractivatie-reden">Reden voor heractivatie (optioneel)</Label>
              <Textarea id="heractivatie-reden" rows={2} value={heractivatieReden} onChange={e=>setHeractivatieReden(e.target.value)} placeholder="Bijvoorbeeld prijswijziging of opnieuw polsen"/>
              <Button type="button" disabled={saving||object?.status!=='beschikbaar'||!!object?.isArchived} onClick={()=>void heractiveer()}>Kandidaat opnieuw activeren</Button>
              {(object?.status!=='beschikbaar'||object?.isArchived)&&<p className="text-xs text-muted-foreground">Het object moet beschikbaar zijn om opnieuw te activeren.</p>}
            </div>}
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
              <div className="text-sm font-medium">{kandidaat.pipelineFase==='afgevallen'?'Afwijzingsreden':'Afwijzingshistorie'}</div>
              {laatsteAfwijzing?.aanbiedingReactie
                ? <p className="text-sm">
                    {formatteerAfwijsredenen(laatsteAfwijzing.aanbiedingReactie)}
                  </p>
                : form.redenAfgevallen?.trim()
                  ? <p className="text-sm whitespace-pre-wrap">
                      <span className="text-muted-foreground">Historische notitie (nog niet gecategoriseerd): </span>
                      {form.redenAfgevallen}
                    </p>
                  : <p className="text-xs text-muted-foreground">
                      Nog geen gestructureerde afwijsreden geregistreerd.
                    </p>}
              <p className="text-xs text-muted-foreground">
                Nieuwe afwijzingen registreer je met vaste categorieën.
                Kies alleen ‘Andere reden’ als de bestaande categorieën niet passen.
                Oude vrije tekst blijft voor de historie behouden.
              </p>
              <Button type="button" variant="outline" size="sm"
                onClick={()=>setAfwijzingOpen(true)}>
                <MessageSquareText className="h-4 w-4 mr-1.5"/>
                Afwijzing registreren
              </Button>
            </div>
            <div>
              <Label>Notities</Label>
              <Textarea rows={3} value={form.notities ?? ''} onChange={e => set('notities', e.target.value)} />
            </div>
          </TabsContent>

          <TabsContent value="documenten" className="space-y-4 pt-4">
            {open&&import.meta.env.VITE_CONNECT_PUBLICATIE_ENABLED==='true'&&<Suspense fallback={<p className="text-sm">Digitale bevestigingen laden…</p>}><ConnectAgreementHistory key={kandidaat.objectId+':'+kandidaat.relatieId} objectId={kandidaat.objectId} relatieId={kandidaat.relatieId}/></Suspense>}
            {([
              ['teaserVerstuurd', 'teaserVerstuurdOp', 'Teaser verstuurd'],
              ['ndaVerstuurd', 'ndaVerstuurdOp', 'NDA verstuurd'],
              ['ndaGetekend', 'ndaGetekendOp', 'NDA getekend'],
              ['informatieGedeeld', 'informatieGedeeldOp', 'Informatie gedeeld'],
            ] as const).map(([flagKey, dateKey, label]) => (
              <div key={flagKey} className="grid grid-cols-[auto_1fr] sm:grid-cols-[auto_1fr_180px] items-center gap-3">
                <Checkbox checked={!!form[flagKey]} onCheckedChange={v => set(flagKey, !!v as any)} />
                <Label className="cursor-default">{label}</Label>
                <Input
                  className="col-span-2 sm:col-span-1"
                  type="date"
                  disabled={!form[flagKey]}
                  value={(form[dateKey] as string) ?? ''}
                  onChange={e => set(dateKey, e.target.value as any)}
                />
              </div>
            ))}
          </TabsContent>

          <TabsContent value="bieding" className="space-y-4 pt-4">
            <div className="max-w-sm">
              <Label>Bezichtiging-datum</Label>
              <Input type="date" value={form.bezichtigingDatum ?? ''} onChange={e => set('bezichtigingDatum', e.target.value)} />
              <p className="text-[11px] text-muted-foreground mt-1">Kandidaatvoortgang; staat los van biedingsvoorwaarden.</p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-4 space-y-3">
              <div>
                <div className="text-sm font-medium">Biedingen centraal geregistreerd</div>
                <p className="text-xs text-muted-foreground mt-1">
                  Bedragen, voorwaarden en tegenvoorstellen beheer je op het Object onder Dealflow → Biedingen. Deze kandidaatkaart toont alleen de actuele projectie.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Laatste kopersbod</div>
                  <div className="text-sm font-semibold mt-1">{positie?.latestBuyer?.bedrag != null ? fmtEur(positie.latestBuyer.bedrag) : '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Laatste verkopersvoorstel</div>
                  <div className="text-sm font-semibold mt-1">{positie?.latestSeller?.bedrag != null ? fmtEur(positie.latestSeller.bedrag) : '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Voorstellen</div>
                  <div className="text-sm font-semibold mt-1">{kandidaatBiedingen.length}</div>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox checked={!!form.feeAkkoord} onCheckedChange={v => set('feeAkkoord', !!v)} />
              <Label className="cursor-default">Fee akkoord met kandidaat</Label>
            </div>
          </TabsContent>

          <TabsContent value="opvolging" className="space-y-4 pt-4">
            {open&&import.meta.env.VITE_CONNECT_PUBLICATIE_ENABLED==='true'&&<Suspense fallback={<p className="text-sm">Digitale opvolging laden…</p>}><ConnectInterestFollowup key={kandidaat.objectId+':'+kandidaat.relatieId} objectId={kandidaat.objectId} relatieId={kandidaat.relatieId}/></Suspense>}
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Laatste contact (relatie)</div>
                  <div className="text-sm mt-0.5">
                    {laatsteContact
                      ? format(new Date(laatsteContact), 'd MMMM yyyy', { locale: nl })
                      : <span className="text-muted-foreground">Nog geen contactmoment gelogd</span>}
                  </div>
                </div>
                <Button type="button" size="sm" variant="default" onClick={() => setLogOpen(true)} className="w-full sm:w-auto sm:shrink-0">
                  <MessageSquarePlus className="h-4 w-4 mr-1.5" />
                  Contactmoment loggen
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Echte communicatie wordt automatisch zichtbaar op de relatie en in de tijdlijn.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Laatste pipeline-activiteit</Label>
                <Input
                  type="date"
                  value={form.laatsteContactdatum ?? ''}
                  onChange={e => set('laatsteContactdatum', e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground mt-1">Alleen intern voor deze pipeline-regel.</p>
              </div>
              <div>
                <Label>Volgende actie type</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.volgendeActie ?? ''}
                  onChange={e => set('volgendeActie', (e.target.value || undefined) as VolgendeActieType | undefined)}
                >
                  <option value="">— Geen —</option>
                  {(Object.keys(VOLGENDE_ACTIE_LABELS) as VolgendeActieType[]).map(t => (
                    <option key={t} value={t}>{VOLGENDE_ACTIE_LABELS[t]}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label>Volgende actie omschrijving</Label>
              <Input value={form.volgendeActieOmschrijving ?? ''} onChange={e => set('volgendeActieOmschrijving', e.target.value)} />
            </div>
            <div>
              <Label>Volgende actie datum</Label>
              <Input type="date" value={form.volgendeActieDatum ?? ''} onChange={e => set('volgendeActieDatum', e.target.value)} />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuleren</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Bezig…' : 'Opslaan'}</Button>
        </DialogFooter>
      </DialogContent>

      <AanbiedingsReactieDialog
        open={afwijzingOpen} onOpenChange={setAfwijzingOpen}
        defaultStatus="afgewezen"
        afwijzingVast
        defaultObjectId={kandidaat.objectId}
        defaultRelatieId={kandidaat.relatieId}
      />
      <ContactMomentFormDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        defaultType="telefoon"
        defaultRelatieId={kandidaat.relatieId}
        defaultObjectId={kandidaat.objectId}
      />
    </Dialog>
  );
}
