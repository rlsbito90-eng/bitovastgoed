import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {commercialFeePresets,suggestedCommercialFeeBp} from '@/lib/courtageStaffel';
import {buildBrokerageForecast,type ForecastPayer,type BrokerageForecastDraft} from '@/lib/lifecycle/brokerageForecast';
import {calculateBrokerageSplit} from '@/lib/portal/sellerFeePlanning';
const eur=(n:number)=>n.toLocaleString('nl-NL',{style:'currency',currency:'EUR'});
const fmt=(n:number)=>n.toLocaleString('nl-NL',{maximumFractionDigits:2});
const field='block w-full border rounded-md bg-background p-2 text-sm';
export default function BrokerageForecastPlanner({price,disabled=false,onApply,hasExisting=false}:{price:number|null|undefined;disabled?:boolean;onApply:(draft:BrokerageForecastDraft)=>void;hasExisting?:boolean}){
 const [payer,setPayer]=useState<ForecastPayer|''>(''),[cooperate,setCooperate]=useState(false),[rate,setRate]=useState(''),[share,setShare]=useState(''),[confirmed,setConfirmed]=useState(false);
 const bp=rate.trim()?Math.round(Number(rate)*100):NaN;
 const shareBp=cooperate?(share.trim()?Math.round(Number(share)*100):NaN):10000;
 const value=price??0;
 const advice=cooperate?null:suggestedCommercialFeeBp(value);
 const split=calculateBrokerageSplit(value,bp,shareBp);
 const draft=payer?buildBrokerageForecast({value,totalBp:bp,bitoShareBp:shareBp,payer}):null;
 const apply=()=>{if(!disabled&&draft&&(!hasExisting||confirmed)){onApply(draft);setConfirmed(false);}};
 return <details className="rounded-md border p-3 space-y-3">
  <summary className="text-sm font-medium cursor-pointer">Courtageprognose berekenen</summary>
  <p className="text-xs text-muted-foreground">Interne berekening van één inkomstenstroom. Alleen het aandeel Bito wordt overgenomen; geen akkoord, factuur of omzetboeking.</p>
  <fieldset disabled={disabled} className="space-y-3">
   <p className="text-sm">Basis: vraagprijs {value>0&&Number.isFinite(value)?eur(value):'ontbreekt'}</p>
   <label className="block text-sm">Betalingsplichtige<select className={field} value={payer} onChange={e=>{setPayer(e.target.value as ForecastPayer|'');setConfirmed(false);}}><option value="">Selecteer</option><option value="koper">Koper</option><option value="verkoper">Verkoper</option></select></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cooperate} onChange={e=>{setCooperate(e.target.checked);setConfirmed(false);}}/>Samenwerking met andere adviseur</label>
   {advice!==null&&<div className="text-sm">Staffeladvies: {fmt(advice/100)}% <Button type="button" size="sm" variant="outline" onClick={()=>{setRate(String(advice/100));setConfirmed(false);}}>Staffeladvies toepassen</Button></div>}
   <label className="block text-sm">Totale courtage (%) excl. btw<input className={field} type="number" min=".01" max="100" step=".01" value={rate} onChange={e=>{setRate(e.target.value);setConfirmed(false);}}/></label>
   <div className="flex flex-wrap gap-1">{commercialFeePresets.map(p=><Button type="button" key={p.bp} size="sm" variant={bp===p.bp?'default':'outline'} onClick={()=>{setRate(String(p.bp/100));setConfirmed(false);}}>{fmt(p.bp/100)}%</Button>)}</div>
   {cooperate&&<label className="block text-sm">Aandeel Bito in courtage (%)<input type="number" min="0" max="100" step=".01" className={field} value={share} onChange={e=>{setShare(e.target.value);setConfirmed(false);}}/></label>}
   {split&&<dl className="grid grid-cols-2 gap-1 text-sm"><dt>Totale courtage excl. btw</dt><dd className="text-right">{eur(split.total)}</dd><dt>Verwacht Bito-aandeel</dt><dd className="text-right font-medium">{eur(split.bito)}</dd><dt>Partner(s), niet in prognose</dt><dd className="text-right">{eur(split.partner)}</dd></dl>}
   {draft&&draft.percentage===undefined&&<p className="text-xs text-muted-foreground">Het effectieve percentage past niet exact in twee decimalen. Alleen het bedrag wordt overgenomen; geen automatische biedingsberekening.</p>}
   {hasExisting&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Ik wil de huidige prognosevelden vervangen door deze berekening.</label>}
   <Button type="button" size="sm" disabled={!draft||(hasExisting&&!confirmed)} onClick={apply}>Overnemen in prognoseconcept</Button>
   <p className="text-xs text-muted-foreground">Controleer het concept en gebruik daarna Feeprognose opslaan. Bij meerdere onafhankelijke inkomstenstromen is afzonderlijke beoordeling nodig; deze hulp telt niets automatisch op.</p>
  </fieldset>
 </details>;
}
