import {useState,useEffect,useRef} from 'react';
import BrokerageRegister,{type BrokerageChoice} from './BrokerageRegister';
import {useBrokerageReview} from './BrokerageReviewContext';
import {Button} from '@/components/ui/button';
export default function BrokerageObjectPanel({objectId,askingPrice,archived=false}:{objectId:string;askingPrice?:number|null;archived?:boolean}){
 const context=useBrokerageReview();
 if(!context||context.draftVault&&!context.objects.some(o=>o.id===objectId))return null;
 return <ObjectRegister key={objectId} objectId={objectId} askingPrice={askingPrice} archived={archived} context={context}/>;
}
function ObjectRegister({objectId,askingPrice,archived,context}:{objectId:string;askingPrice?:number|null;archived:boolean;context:NonNullable<ReturnType<typeof useBrokerageReview>>}){
 const [bids,setBids]=useState<BrokerageChoice[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const ref=useRef<AbortController|null>(null);
 // Abort and discard outdated choices when the scoped source changes.
 useEffect(()=>{setBids(null);setBusy(false);setError(false);return ()=>ref.current?.abort();},[context.loadBids,objectId]);
 const load=async()=>{
  if(!context.loadBids||busy)return;
  ref.current?.abort();const ctrl=new AbortController();ref.current=ctrl;setBusy(true);setError(false);setBids(null);
  try{const rows=await context.loadBids(objectId,ctrl.signal);if(!ctrl.signal.aborted)setBids(rows);}
  catch{if(!ctrl.signal.aborted)setError(true);}finally{if(!ctrl.signal.aborted)setBusy(false);}
 };
 const choices=context.choicesForObject(objectId);
 return <div className="space-y-2">
  {context.loadBids&&!archived&&<div className="flex items-center flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>{busy?'Biedingen laden…':bids?'Biedingskeuzes vernieuwen':'Biedingen voor dit object laden'}</Button>{error&&<p role="alert" className="text-xs">Biedingskeuzes niet beschikbaar; probeer opnieuw.</p>}{bids&&<span className="text-xs text-muted-foreground">{bids.length} beschikbare biedingen</span>}</div>}
  <BrokerageRegister objectId={objectId} askingPrice={askingPrice} client={context.client} relations={context.relations} deals={choices.deals} bids={context.loadBids?(bids??[]):choices.bids} draftOnly={context.draftOnly} draftVault={context.draftVault} readOnly={archived}/>
 </div>;
}
