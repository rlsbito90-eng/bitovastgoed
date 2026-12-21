import {useState} from 'react';
import {Info,Settings2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import {Popover,PopoverTrigger,PopoverContent} from '@/components/ui/popover';
import {OBJECT_LANES} from '@/lib/pipeline/commercialPipelineV2';
import {DEFAULT_PIPELINE_WEIGHTS,type PipelineAmount} from '@/lib/pipeline/pipelineV2Finance';
const euro=(n:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
export function formatPipelineAmount(value:number,missing:number,ready:boolean){
 if(!ready)return '—';
 return (missing?'≥ ':'')+euro(value);
}
export function PipelineLaneFinance({amount,weight,ready}:{amount:PipelineAmount;weight?:number;ready:boolean}){
 return <div className="grid grid-cols-2 gap-2 px-2 py-2 tabular-nums" aria-label="Financiën fase">
   <div className="min-w-0"><span className="block text-[10px] text-muted-foreground">Dealwaarde</span><strong className="block break-words text-[11px] font-medium text-foreground" title="Totale bekende dealwaarde">{formatPipelineAmount(amount.dealValue,amount.missingValue,ready)}</strong></div>
   <div className="min-w-0 text-right"><span className="block text-[10px] text-muted-foreground">Gewogen{weight==null?'':` · ${weight}%`}</span><strong className="block break-words text-[11px] font-medium text-foreground" title="Gewogen potentiële courtage, exclusief btw">{formatPipelineAmount(amount.weightedFee,amount.missingFee,ready)}</strong></div>
 </div>;
}
function Metric({label,value,accent=false}:{label:string;value:string;accent?:boolean}){
 return <div className="min-w-0"><div className="text-[10px] font-medium leading-tight text-muted-foreground sm:text-xs">{label}</div><div className={`mt-0.5 break-words text-sm font-semibold tabular-nums tracking-tight sm:text-base ${accent?'pipeline-finance-accent':'text-foreground'}`}>{value}</div></div>;
}
export default function PipelineFinanceSummary({amount,ready}:{amount:PipelineAmount;ready:boolean}){
 const [open,setOpen]=useState(false);
 const incomplete=!ready||amount.missingValue>0||amount.missingFee>0||amount.reviewCount>0;
 return <>
  <div className="pipeline-finance-summary flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border/65 bg-card/60 px-3 py-2 sm:flex-nowrap" aria-label="Financiële pipelineprognose">
   <div className="grid min-w-0 flex-1 grid-cols-3 gap-3 sm:gap-6">
    <Metric label="Dealwaarde" value={formatPipelineAmount(amount.dealValue,amount.missingValue,ready)}/>
    <Metric label="Potentiële courtage" value={formatPipelineAmount(amount.potentialFee,amount.missingFee,ready)}/>
    <Metric label="Gewogen courtage" value={formatPipelineAmount(amount.weightedFee,amount.missingFee,ready)} accent/>
   </div>
   <div className="ml-auto flex shrink-0 items-center gap-0.5">
    <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Toelichting financiële prognose"><Info className={`h-4 w-4 ${incomplete?'text-warning':''}`}/></Button></PopoverTrigger>
     <PopoverContent align="end" className="w-72 max-w-[85vw] space-y-2 text-xs">
      <p className="font-medium">Financiële prognose</p>
      <p className="text-muted-foreground">De bedragen gelden voor de actieve selectie. Courtage is exclusief btw; de gewogen courtage is een prognose, geen ontvangen bedrag.</p>
      {incomplete&&<div className="border-t border-border pt-2 text-muted-foreground">{!ready?'Bronnen nog niet volledig beschikbaar.':<>Het teken ≥ betekent dat alleen bekende bedragen zijn opgeteld.<ul className="mt-1 space-y-0.5"><li>Dealwaarde ontbreekt: {amount.missingValue}</li><li>Courtage ontbreekt: {amount.missingFee}</li><li>Ter beoordeling: {amount.reviewCount}</li></ul></>}</div>}
     </PopoverContent>
    </Popover>
    <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs" aria-label="Pipelineweging" onClick={()=>setOpen(true)}><Settings2 className="h-4 w-4"/><span className="hidden sm:inline">Weging</span></Button>
   </div>
  </div>
  <Dialog open={open} onOpenChange={setOpen}>
   <DialogContent className="max-w-md"><DialogHeader><DialogTitle>Pipelineweging</DialogTitle><DialogDescription>Slagingskansen per fase. 100% is voorbehouden aan bevestigde notariële levering.</DialogDescription></DialogHeader>
   <div className="space-y-2">{OBJECT_LANES.map(l=><label key={l.id} className="flex items-center justify-between gap-2 text-sm"><span>{l.label}</span><div className="flex items-center gap-1"><input aria-label={l.label+' percentage'} type="number" min={0} max={99} step={1} value={DEFAULT_PIPELINE_WEIGHTS[l.id]} readOnly disabled className="w-16 rounded border border-input bg-background px-2 py-1 text-right"/>%</div></label>)}</div>
   <p className="text-xs text-muted-foreground">Goedgekeurde standaardweging. Aanpassen volgt na gecontroleerde activering van centrale instellingen.</p>
   <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Sluiten</Button></DialogFooter>
   </DialogContent>
  </Dialog>
 </>;
}
