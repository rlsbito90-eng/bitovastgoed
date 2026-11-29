import { useEffect,useMemo,useState,useRef } from 'react';
import { toast } from 'sonner';
import { MessageSquareText } from 'lucide-react';
import { registreerAfwijzingAtomair } from '@/lib/relaties/kandidaatAfwijzingActie';
import EntityPicker, { type EntityPickerItem } from '@/components/forms/EntityPicker';
import { getRelatieNamen } from '@/lib/relatieNaam';
import { useDataStore } from '@/hooks/useDataStore';
import { datumVandaagNL, AANBIED_KANALEN, type AanbiedKanaal } from '@/lib/relaties/aanbiedingRegistreren';
import {
  REACTIE_STATUS_LABELS, REACTIE_REDEN_LABELS, REACTIE_DUIDING_LABELS,
  registreerAanbiedingsReactie, ReactiePipelineNietBijgewerkt,
  controleerReactie,
  type AanbiedingsReactieStatus, type ReactieDuiding, type ReactieReden,
  type ReactieInvoer,
} from '@/lib/relaties/aanbiedingsReacties';
import { Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  open:boolean;
  onOpenChange:(open:boolean)=>void;
  defaultObjectId?:string;
  defaultRelatieId?:string;
  defaultStatus?:AanbiedingsReactieStatus;
  afwijzingVast?:boolean;
}
const norm=(s:string)=>s.toLocaleLowerCase('nl-NL').normalize('NFKD').replace(/[\u0300-\u036f]/g,'');

export default function AanbiedingsReactieDialog({
  open,onOpenChange,defaultObjectId,defaultRelatieId,defaultStatus='informatie_gevraagd',afwijzingVast=false,
}:Props){
  const store=useDataStore();
  const [objectId,setObjectId]=useState(defaultObjectId??'');
  const [relatieId,setRelatieId]=useState(defaultRelatieId??'');
  const [status,setStatus]=useState<AanbiedingsReactieStatus>(defaultStatus);
  const [kanaal,setKanaal]=useState<AanbiedKanaal>('email');
  const [datum,setDatum]=useState(datumVandaagNL);
  const [redenen,setRedenen]=useState<ReactieReden[]>([]);
  const [andereReden,setAndereReden]=useState('');
  const [duiding,setDuiding]=useState<ReactieDuiding>('onbekend');
  const [notitie,setNotitie]=useState('');
  const [bezig,setBezig]=useState(false);
  const requestId=useRef<string|null>(null);
  const opslaanBezig=useRef(false);

  useEffect(()=>{
    if(!open)return;
    requestId.current=null;
    setObjectId(defaultObjectId??'');setRelatieId(defaultRelatieId??'');
    setStatus(defaultStatus);setKanaal('email');setDatum(datumVandaagNL());
    setRedenen([]);setAndereReden('');setDuiding('onbekend');setNotitie('');
  },[open,defaultObjectId,defaultRelatieId,defaultStatus]);

  const relatieItems=useMemo<EntityPickerItem[]>(()=> (store.relaties??[])
    .filter(r=>!r.softDeletedAt).map(r=>{
      const n=getRelatieNamen(r,store.contactpersonen??[]);
      return {id:r.id,primair:n.primair,secundair:n.secundair,
        searchHaystack:norm([n.primair,n.secundair,r.bedrijfsnaam,r.contactpersoon]
          .filter(Boolean).join(' '))};
    }),[store.relaties,store.contactpersonen]);

  const objectItems=useMemo<EntityPickerItem[]>(()=> (store.objecten??[])
    .filter(o=>!o.softDeletedAt).map(o=>({
      id:o.id,primair:o.titel,secundair:o.plaats??undefined,
      searchHaystack:norm([o.titel,o.plaats,o.provincie].filter(Boolean).join(' ')),
    })),[store.objecten]);

  const object=store.getObjectById(objectId);
  const relatieNaam=relatieItems.find(item=>item.id===relatieId)?.primair;
  const kandidaat=objectId && relatieId
    ? store.getPipelineVoorObject(objectId).find(k=>k.relatieId===relatieId)
    : undefined;
  const invoer:ReactieInvoer={
    objectId,relatieId,objectTitel:object?.titel??'',status,kanaal,
    datum,redenen,andereReden:redenen.includes('anders')?andereReden:undefined,duiding,notitie,
  };
  const kanGeenReactie=!!kandidaat &&
    (kandidaat.teaserVerstuurd || kandidaat.informatieGedeeld ||
      ['teaser_verstuurd','informatie_gedeeld'].includes(kandidaat.pipelineFase));
  const fout=controleerReactie(invoer,datumVandaagNL()) ||
    (status==='geen_reactie'&&!kanGeenReactie
      ?'Leg eerst de oorspronkelijke aanbieding vast voordat je stilte als opvolgsignaal registreert.'
      :null);

  const veranderReden=(reden:ReactieReden,gekozen:boolean)=>{
    setRedenen(prev=>gekozen
      ?reden==='niet_opgegeven'?[reden]:prev.includes(reden)?prev:prev.filter(r=>r!=='niet_opgegeven').length>=5?prev:[...prev.filter(r=>r!=='niet_opgegeven'),reden]
      :prev.filter(r=>r!==reden));
    if((reden==='anders'&&!gekozen)||(reden==='niet_opgegeven'&&gekozen))setAndereReden('');
  };
  const slaOp=async()=>{
    if(opslaanBezig.current)return;
    if(fout){toast.error(fout);return;}
    if(!store.getRelatieById(relatieId)||!object){
      toast.error('Object of relatie bestaat niet meer.');return;
    }
    opslaanBezig.current=true;
    setBezig(true);
    try{
      if(status==='afgewezen'){
        requestId.current??=crypto.randomUUID();
        const resultaat=await registreerAfwijzingAtomair(invoer,requestId.current);
        await store.refresh();
        toast.success(resultaat==='afwijzing_historisch'?'Historische afwijzing vastgelegd; huidige kandidaatstatus behouden.':'Afwijzing geregistreerd bij relatie én object.');
        onOpenChange(false);
        return;
      }
      await registreerAanbiedingsReactie(invoer,{
        bestaandeKandidaat:kandidaat,
        bestaandeMomenten:store.contactMoments??[],
        maakKandidaat:store.addPipelineKandidaat,
        voegMomentToe:store.addContactMoment,
        werkKandidaatBij:store.updatePipelineKandidaat,
      },datumVandaagNL());
      toast.success(status==='geen_reactie'
        ?'Opvolgsignaal vastgelegd. Dit is geen afwijzing.'
        :'Reactie vastgelegd bij relatie én object.');
      onOpenChange(false);
    }catch(e){
      toast.error(e instanceof Error?e.message:'Reactie registreren mislukt.');
      if(e instanceof ReactiePipelineNietBijgewerkt)onOpenChange(false);
    }finally{opslaanBezig.current=false;setBezig(false);}
  };
  return <Dialog open={open} onOpenChange={next=>{if(!bezig)onOpenChange(next);}}>
    <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{afwijzingVast?'Afwijzing registreren':'Reactie op aanbieding registreren'}</DialogTitle>
        <DialogDescription>
          Leg de reactie van een kandidaat vast. Er wordt niets verstuurd en
          zoekprofielen worden niet automatisch aangepast.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {afwijzingVast?<div className="rounded border p-3 space-y-1"><p className="font-medium">{relatieNaam}</p><p className="text-sm text-muted-foreground">{object?.titel}</p></div>:<>
        <EntityPicker value={objectId} onChange={setObjectId} items={objectItems}
          label="Object" pickerTitle="Kies object"
          searchPlaceholder="Zoek object" emptyLabel="Kies object"/>
        <EntityPicker value={relatieId} onChange={setRelatieId} items={relatieItems}
          label="Relatie" pickerTitle="Kies kandidaat"
          searchPlaceholder="Zoek belegger" emptyLabel="Kies relatie"/>
        <div className="space-y-1.5">
          <Label htmlFor="reactie-status">Reactie</Label>
          <select id="reactie-status" value={status}
            onChange={e=>{
              const gekozen=e.target.value as AanbiedingsReactieStatus;
              setStatus(gekozen);
              if(gekozen==='geen_reactie'){setRedenen([]);setAndereReden('');setDuiding('onbekend');}
              else if(gekozen!=='afgewezen')setRedenen(prev=>prev.filter(r=>r!=='niet_opgegeven'));
            }}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            {Object.entries(REACTIE_STATUS_LABELS).map(([key,label])=>
              <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        </>}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="reactie-datum">{status==='geen_reactie'?'Datum controle':'Datum reactie'}</Label>
            <Input id="reactie-datum" type="date" max={datumVandaagNL()}
              value={datum} onChange={e=>setDatum(e.target.value)}/>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reactie-kanaal">Kanaal</Label>
            <select id="reactie-kanaal" value={kanaal}
              onChange={e=>setKanaal(e.target.value as AanbiedKanaal)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
              {Object.entries(AANBIED_KANALEN).map(([key,label])=>
                <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
        </div>
        {status==='geen_reactie'&&<p className="text-sm text-muted-foreground">
          Dit is uitsluitend een intern opvolgsignaal. De kandidaat wordt
          niet op ‘Afgevallen’ gezet en er wordt geen afwijzing aangenomen.
        </p>}
        {status!=='geen_reactie'&&<>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            Redencategorieën {status==='afgewezen'?'(minimaal één)':'(optioneel)'} · maximaal 5
          </legend>
          <p className="text-xs text-muted-foreground mb-2">
            Kies bij voorkeur een bestaande categorie. ‘Andere reden’ is bedoeld
            voor uitzonderingen en blijft apart herkenbaar in rapportages.
          </p>
          <div className="grid sm:grid-cols-2 gap-x-3 gap-y-1 max-h-44 overflow-y-auto rounded border p-2">
            {(Object.entries(REACTIE_REDEN_LABELS) as Array<[ReactieReden,string]>).filter(([key])=>key!=='niet_opgegeven'||status==='afgewezen').map(([key,label])=>
              <label key={key} className="flex items-start gap-2 text-xs cursor-pointer py-1.5">
                <input type="checkbox" checked={redenen.includes(key)}
                  disabled={key!=='niet_opgegeven'&&!redenen.includes(key)&&redenen.length>=5}
                  onChange={e=>veranderReden(key,e.target.checked)}/>
                <span>{label}</span>
              </label>)}
          </div>
          {redenen.includes('anders')&&<div className="mt-3 space-y-1.5">
            <Label htmlFor="reactie-andere-reden">Welke andere reden? (verplicht)</Label>
            <Textarea id="reactie-andere-reden" value={andereReden}
              maxLength={500} rows={2}
              onChange={e=>setAndereReden(e.target.value)}
              placeholder="Omschrijf kort wat niet onder de bestaande categorieën valt."/>
            <p className="text-xs text-muted-foreground">
              Deze toelichting blijft gekoppeld aan ‘Andere reden’ en wordt
              niet als aparte automatische categorie geteld.
            </p>
          </div>}
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="reactie-duiding">Waar lijkt het vooral aan te liggen?</Label>
          <select id="reactie-duiding" value={duiding}
            onChange={e=>setDuiding(e.target.value as ReactieDuiding)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            {Object.entries(REACTIE_DUIDING_LABELS).map(([key,label])=>
              <option key={key} value={key}>{label}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">
            Koperspecifiek: zoekprofiel, strategie of omstandigheden van de koper. Objectspecifiek: prijs, kenmerken of risico’s van het object. Combinatie: beide spelen een rol. Dit blijft een voorlopige beoordeling.
          </p>
        </div>
        </>}
        <div className="space-y-1.5">
          <Label htmlFor="reactie-notitie">Wat zei de koper? (optioneel)</Label>
          <Textarea id="reactie-notitie" rows={3} value={notitie}
            onChange={e=>setNotitie(e.target.value)}
            placeholder="Bijv. aantrekkelijk, maar eerst de actuele huurcontracten ontvangen"/>
        </div>
        {afwijzingVast&&<p className="rounded border p-3 text-sm text-muted-foreground">De afwijzing wordt bij object én relatie vastgelegd. Bij een actueel, niet-definitief traject wordt de kandidaat Afgevallen en Koud. Biedingshistorie en zoekprofiel blijven behouden.</p>}
        {!!fout&&<p role="alert" className="text-sm text-destructive">{fout}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={bezig}
          onClick={()=>onOpenChange(false)}>Annuleren</Button>
        <Button type="button" disabled={bezig||!!fout} onClick={()=>void slaOp()}>
          <MessageSquareText className="h-4 w-4 mr-1.5"/>
          {bezig?'Registreren…':afwijzingVast?'Afwijzing opslaan':'Reactie opslaan'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
