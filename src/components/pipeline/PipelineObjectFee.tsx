const euro=(amount:number)=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(amount);
/** Full potential fee excluding VAT; never an estimate from the board's stage probability. */
export default function PipelineObjectFee({amount}:{amount:number|null|undefined}){
 const known=typeof amount==='number'&&Number.isFinite(amount)&&amount>=0;
 return <div className="pipeline-object-fee flex min-w-0 flex-wrap items-baseline justify-between gap-x-1 rounded px-1.5 py-1" aria-label="Potentiële courtage object" title={known?'Potentiële courtage excl. btw':'Courtage niet betrouwbaar vastgelegd'}>
   <span className="text-[10px] font-medium text-muted-foreground">Courtage</span>
   <strong className="text-xs font-semibold tabular-nums">{known?euro(amount):'—'}</strong>
 </div>;
}
