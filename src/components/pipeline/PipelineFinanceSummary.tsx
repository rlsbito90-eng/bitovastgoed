import {useState} from 'react';
import {Settings2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from '@/components/ui/dialog';
import {OBJECT_LANES} from '@/lib/pipeline/commercialPipelineV2';
import {DEFAULT_PIPELINE_WEIGHTS,type PipelineAmount} from '@/lib/pipeline/pipelineV2Finance';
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
export default function PipelineFinanceSummary({amount,ready}:{amount:PipelineAmount;ready:boolean}){
 const [open,setOpen]=useState(false);
 return <>
  <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-border/60 px-2.5 py-1 text-xs" aria-label="Financiële pipelineprognose">
   <span className="text-muted-foreground">Dealwaarde <strong className="ml-1 font-mono-data text-foreground">{formatPipelineAmount(amount.dealValue,amount.missingValue,ready)}</strong></span>
   <span className="text-muted-foreground">Potentiële courtage <strong className="ml-1 font-mono-data text-foreground">{formatPipelineAmount(amount.potentialFee,amount.missingFee,ready)}</strong></span>
   <span className="text-muted-foreground">Gewogen courtage <strong className="ml-1 font-mono-data text-success">{formatPipelineAmount(amount.weightedFee,amount.missingFee,ready)}</strong></span>
   <Button variant="ghost" size="sm" className="ml-auto h-7 gap-1 px-2 text-xs" aria-label="Pipelineweging" onClick={()=>setOpen(true)}><Settings2 className="h-3.5 w-3.5"/>Weging</Button>
   {(!ready||amount.missingValue>0||amount.missingFee>0||amount.reviewCount>0)&&<span className="w-full text-[10px] text-muted-foreground">{!ready?'Bronnen nog niet volledig beschikbaar':`Bekend minimum; ${amount.missingValue} zonder dealwaarde, ${amount.missingFee} zonder courtage${amount.reviewCount?`, ${amount.reviewCount} te beoordelen`:''}.`}</span>}
   <span className="w-full text-[10px] text-muted-foreground">Actieve selectie · courtage excl. btw · gewogen is prognose, niet ontvangen.</span>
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
