import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {commercialFeePresets} from '@/lib/courtageStaffel';
import {calculateBrokerageSplit,brokerageSuggestion,sellerFeeDraft} from '@/lib/portal/sellerFeePlanning';
const eur=(n:number)=>n.toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
const fmt=(n:number)=>n.toLocaleString('nl-NL',{maximumFractionDigits:2});
const input='block w-full border rounded-md bg-background p-2 text-sm';
const labels={basis:'Berekeningsgrondslag',entitlement:'Ontstaan aanspraak',payment:'Opeisbaarheid en betaling',noncompletion:'Voorbehouden en niet-doorgaan',precedence:'Verhouding tot overige voorwaarden'} as const;
type Terms=Record<keyof typeof labels,string>;
export default function ConnectSellerFeePlanning({indicativePrice,onAppendDraft,disabled=false}:{indicativePrice:number|null|undefined;onAppendDraft?:(text:string)=>void;disabled?:boolean}){
 const [price,setPrice]=useState(indicativePrice&&Number.isFinite(indicativePrice)?String(indicativePrice):'');
 const [required,setRequired]=useState(false),[cooperation,setCooperation]=useState(false),[rate,setRate]=useState(''),[share,setShare]=useState(''),[terms,setTerms]=useState<Terms>({basis:'',entitlement:'',payment:'',noncompletion:'',precedence:''});
 const basis=Number(price),bp=rate.trim()?Math.round(Number(rate)*100):NaN;
 const shareBp=cooperation?(share.trim()?Math.round(Number(share)*100):NaN):10000;
 const suggested=brokerageSuggestion(basis,cooperation);
 const result=required?calculateBrokerageSplit(basis,bp,shareBp):null;
 const draft=required&&onAppendDraft?sellerFeeDraft({percentageBp:bp,...terms}):null;
 return <details className="rounded-md border p-3 space-y-3"><summary className="font-medium text-sm cursor-pointer">Verkoperscourtage en samenwerking · intern concept</summary>
  <p className="text-xs text-muted-foreground">Los van koperfee en publicatiemandaat. Alleen een werkelijk overeengekomen vergoeding kan als afspraak worden geregistreerd. Geen automatische opslag of omzetboeking.</p>
  <fieldset disabled={disabled} className="space-y-3">
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/> Verkoperscourtage voorbereiden</label>
   {required&&<>
    <label className="text-sm">Indicatieve transactiewaarde (€)<input type="number" min="0" step=".01" className={input} value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={cooperation} onChange={e=>setCooperation(e.target.checked)}/> Samenwerking met andere adviseur</label>
    {suggested!==null&&<div className="text-sm">Staffeladvies zelfstandige bemiddeling: {fmt(suggested/100)}% <Button type="button" size="sm" variant="outline" onClick={()=>setRate(String(suggested/100))}>Staffeladvies toepassen</Button></div>}
    {cooperation&&<p className="text-xs text-muted-foreground">Geen automatische verdeling. Leg totale courtage en het aandeel van Bito afzonderlijk vast.</p>}
    <label className="text-sm">Totale verkoperscourtage (%) excl. btw<input className={input} type="number" min=".01" max="100" step=".01" value={rate} onChange={e=>setRate(e.target.value)}/></label>
    <div className="flex flex-wrap gap-1">{commercialFeePresets.map(p=><Button type="button" key={p.bp} size="sm" variant={bp===p.bp?'default':'outline'} onClick={()=>setRate(String(p.bp/100))}>{fmt(p.bp/100)}%</Button>)}</div>
    {cooperation&&<label className="text-sm">Aandeel Bito in totale courtage (%)<input type="number" min="0" max="100" step=".01" className={input} value={share} onChange={e=>setShare(e.target.value)}/></label>}
    {result&&<dl className="grid grid-cols-2 gap-1 text-sm"><dt>Totale courtage excl. btw</dt><dd className="text-right">{eur(result.total)}</dd><dt>Aandeel Bito</dt><dd className="text-right">{eur(result.bito)}</dd>{cooperation&&<><dt>Aandeel partner(s)</dt><dd className="text-right">{eur(result.partner)}</dd></>}</dl>}
    {onAppendDraft&&<div className="border-t pt-3 space-y-2"><p className="text-sm font-medium">Concept tekst verkopersafspraak</p><p className="text-xs">Vul alle juridische onderdelen in. Geen standaard aanspraakmoment of betaaltermijn ingevuld. De interne verdeling wordt niet opgenomen.</p>{(Object.keys(labels) as (keyof Terms)[]).map(k=><label key={k} className="block text-sm">{labels[k]}<textarea rows={2} className={input} maxLength={1000} value={terms[k]} onChange={e=>setTerms(t=>({...t,[k]:e.target.value}))}/></label>)}
     <Button type="button" variant="outline" disabled={!draft} onClick={()=>{if(draft)onAppendDraft(draft);}}>Toevoegen aan conceptvoorwaarden</Button>
     <p className="text-xs text-muted-foreground">Controleer de contractspartij, transactie en volledige tekst. Dit is geen akkoord of vrijgave.</p></div>}
   </>}
  </fieldset>
 </details>;
}
