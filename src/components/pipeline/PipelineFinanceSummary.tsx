import {useState} from 'react';
import {Settings2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import {OBJECT_LANES} from '@/lib/pipeline/commercialPipelineV2';
import {DEFAULT_PIPELINE_WEIGHTS,validPipelineWeights,type PipelineAmount,type PipelineWeights} from '@/lib/pipeline/pipelineV2Finance';
import {savePipelineSettings,type Settings} from '@/lib/pipeline/pipelineV2Repository';
const euro=(n:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
export function formatPipelineAmount(value:number,missing:number,ready:boolean){
 if(!ready)return '—';
 return (missing?'≥ ':'')+euro(value);
}
export function PipelineLaneFinance({amount,weight,ready}:{amount:PipelineAmount;weight?:number;ready:boolean}){
 return <div className="flex flex-wrap justify-between gap-x-1 text-[10px] tabular-nums text-muted-foreground" aria-label="Financiën fase">
  <span title="Totale bekende dealwaarde">{formatPipelineAmount(amount.dealValue,amount.missingValue,ready)}</span>
  <span title="Gewogen potentiële courtage, exclusief btw">{formatPipelineAmount(amount.weightedFee,amount.missingFee,ready)} gewogen{weight==null?'':` · ${weight}%`}</span>
 </div>;
}
export default function PipelineFinanceSummary({amount,ready,settings,onSaved,onReload}:{amount:PipelineAmount;ready:boolean;settings:Settings|null;onSaved:(s:Settings)=>void;onReload:()=>Promise<void>}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState<PipelineWeights>({...DEFAULT_PIPELINE_WEIGHTS}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const locked=!settings?.canEdit;
 const begin=()=>{setDraft({...(settings?.weights??DEFAULT_PIPELINE_WEIGHTS)});setError('');setOpen(true)};
 const save=async()=>{
  if(!settings||locked||!validPipelineWeights(draft)||busy)return;
  setBusy(true);setError('');
  try{const saved=await savePipelineSettings(settings.revision,draft);onSaved(saved);setOpen(false);}
  catch{setError('Opslaan niet bevestigd. Laad de actuele instellingen opnieuw voordat je verdergaat.');await onReload();}
  finally{setBusy(false);}
 };
 return <>
  <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border/60 px-2.5 py-1 text-xs" aria-label="Financiële pipelineprognose">
   <span className="text-muted-foreground">Dealwaarde <strong className="ml-1 font-mono-data text-foreground">{formatPipelineAmount(amount.dealValue,amount.missingValue,ready)}</strong></span>
   <span className="text-muted-foreground">Potentiële courtage <strong className="ml-1 font-mono-data text-foreground">{formatPipelineAmount(amount.potentialFee,amount.missingFee,ready)}</strong></span>
   <span className="text-muted-foreground">Gewogen courtage <strong className="ml-1 font-mono-data text-success">{formatPipelineAmount(amount.weightedFee,amount.missingFee,ready)}</strong></span>
   <Button variant="ghost" size="sm" className="ml-auto h-7 gap-1 px-2 text-xs" aria-label="Pipelineweging" onClick={begin}><Settings2 className="h-3.5 w-3.5"/>Weging</Button>
   {(!ready||amount.missingValue>0||amount.missingFee>0||amount.reviewCount>0)&&<span className="w-full text-[10px] text-muted-foreground">{!ready?'Bronnen nog niet volledig beschikbaar':`Bekend minimum; ${amount.missingValue} zonder dealwaarde, ${amount.missingFee} zonder courtage${amount.reviewCount?`, ${amount.reviewCount} te beoordelen`:''}.`}</span>}
   <span className="w-full text-[10px] text-muted-foreground">Actieve selectie · courtage excl. btw · gewogen is prognose, niet ontvangen.</span>
  </div>
  <Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v)}}>
   <DialogContent className="max-w-md"><DialogHeader><DialogTitle>Pipelineweging</DialogTitle><DialogDescription>Slagingskansen per fase. 100% is voorbehouden aan bevestigde notariële levering.</DialogDescription></DialogHeader>
   <div className="space-y-2">{OBJECT_LANES.map(l=><label key={l.id} className="flex items-center justify-between gap-2 text-sm"><span>{l.label}</span><div className="flex items-center gap-1"><input aria-label={l.label+' percentage'} type="number" min={0} max={99} step={1} value={Number.isNaN(draft[l.id])?'':draft[l.id]} disabled={locked||busy} onChange={e=>setDraft(w=>({...w,[l.id]:e.target.value===''?NaN:Number(e.target.value)}))} className="w-16 rounded border border-input bg-background px-2 py-1 text-right"/>%</div></label>)}</div>
   {locked&&<p className="text-xs text-muted-foreground">Standaardvoorstel of alleen-lezen. Centrale instellingen kunnen pas worden gewijzigd na gecontroleerde activering, door de beheerder.</p>}
   {!validPipelineWeights(draft)&&<p role="alert" className="text-xs text-destructive">Gebruik acht oplopende gehele percentages van 0 tot 99.</p>}
   {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
   <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)} disabled={busy}>Sluiten</Button>{!locked&&<Button disabled={busy||!validPipelineWeights(draft)||!!error} onClick={()=>void save()}>Opslaan</Button>}</DialogFooter>
   </DialogContent>
  </Dialog>
 </>;
}
