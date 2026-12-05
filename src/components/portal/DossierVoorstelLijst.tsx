import {Button} from '@/components/ui/button';
import type {Voorstel} from '@/lib/portal/dossierVoorstellen';
export default function DossierVoorstelLijst<K extends string>({items,current,onApply,disabled}:{items:Voorstel<K>[];current:Partial<Record<K,unknown>>;onApply:(item:Voorstel<K>)=>void;disabled:boolean}){
 if(!items.length)return null;
 return <details className="border rounded-md p-3 space-y-2"><summary className="text-sm font-semibold cursor-pointer">Invulvoorstellen uit objectdossier ({items.length})</summary>
 <p className="text-xs text-muted-foreground">Bronwaarden, niet automatisch vrijgegeven. Neem alleen over wat je hebt gecontroleerd. Een bestaande conceptwaarde wordt uitsluitend na bevestiging vervangen.</p>
 {items.map(item=>{const old=current[item.veld],same=old===item.waarde,hasValue=old!==null&&old!==undefined&&old!=='';return <div key={item.veld} className="flex flex-wrap items-start gap-2 border-t pt-2"><div className="min-w-0 flex-1"><p className="text-sm font-medium">{item.label}</p><p className="text-sm whitespace-pre-wrap break-words">{typeof item.waarde==='number'?new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(item.waarde):item.waarde}</p><p className="text-xs text-muted-foreground">Bron: {item.bron}{item.toelichting?' · '+item.toelichting:''}</p></div><Button type="button" size="sm" variant="outline" disabled={disabled||same} onClick={()=>{if(!hasValue||window.confirm('Bestaande conceptwaarde vervangen door deze bronwaarde?'))onApply(item);}}>{same?'Overgenomen':hasValue?'Vervangen':'Overnemen'}</Button></div>;})}
 </details>;
}
