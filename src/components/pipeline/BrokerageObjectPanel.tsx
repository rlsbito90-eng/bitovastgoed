import {useState,useEffect} from 'react';
import BrokerageRoleDraftPanel from './BrokerageRoleDraftPanel';
import BrokerageRegister,{type BrokerageChoice} from './BrokerageRegister';
import {useBrokerageReview,useBrokerageDirectoryRefresh} from './BrokerageReviewContext';
import {Button} from '@/components/ui/button';
export default function BrokerageObjectPanel({objectId,askingPrice,archived=false}:{objectId:string;askingPrice?:number|null;archived?:boolean}){
 const context=useBrokerageReview(),directory=useBrokerageDirectoryRefresh();
 if(!context)return directory?<div className="rounded-md border p-3 text-xs" aria-live="polite">{directory.status==='loading'?'Commerciële dossierkeuzes vernieuwen…':<>Commerciële dossierkeuzes niet beschikbaar. <Button type="button" size="sm" variant="outline" onClick={directory.refresh}>Opnieuw proberen</Button></>}</div>:null;
 if(directory&&!context.objects.some(o=>o.id===objectId))return <div className="rounded-md border p-3 text-xs">Object niet beschikbaar in de gecontroleerde dossierkeuzes. <Button type="button" size="sm" variant="outline" onClick={directory.refresh}>Dossierkeuzes vernieuwen</Button></div>;
 return <ObjectRegister key={objectId} objectId={objectId} askingPrice={askingPrice} archived={archived} context={context} refreshDirectory={directory?.refresh}/>;
}
function ObjectRegister({objectId,askingPrice,archived,context,refreshDirectory}:{objectId:string;askingPrice?:number|null;archived:boolean;context:NonNullable<ReturnType<typeof useBrokerageReview>>;refreshDirectory?:()=>void}){
 const [bids,setBids]=useState<BrokerageChoice[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  setBids(null);setBusy(false);setError(false);
  if(!context.loadBids||archived)return;
  const ctrl=new AbortController();setBusy(true);
  void context.loadBids(objectId,ctrl.signal).then(rows=>{if(!ctrl.signal.aborted)setBids(rows);}).catch(()=>{if(!ctrl.signal.aborted)setError(true);}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
  return ()=>ctrl.abort();
 },[context.loadBids,objectId,archived,revision]);
 const choices=context.choicesForObject(objectId);
 return <div className="space-y-2">
  {refreshDirectory&&<Button type="button" size="sm" variant="outline" onClick={refreshDirectory}>Dossierkeuzes vernieuwen</Button>}
  {context.loadBids&&!archived&&<div className="flex items-center flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>setRevision(r=>r+1)}>{busy?'Biedingen laden…':bids?'Biedingskeuzes vernieuwen':'Biedingen voor dit object laden'}</Button>{error&&<p role="alert" className="text-xs">Biedingskeuzes niet beschikbaar; probeer opnieuw.</p>}{bids&&<span className="text-xs text-muted-foreground">{bids.length} beschikbare biedingen</span>}</div>}
  {context.roleDraftReview&&<BrokerageRoleDraftPanel objectId={objectId} askingPrice={askingPrice??null} sellers={context.roleDraftReview.sellersForObject(objectId)} client={context.roleDraftReview.client} readOnly={archived||context.roleDraftReview.readOnly===true}/>}
  <BrokerageRegister objectId={objectId} askingPrice={askingPrice} client={context.client} relations={context.relations} deals={choices.deals} bids={context.loadBids?(bids??[]):choices.bids} draftOnly={context.draftOnly} draftVault={context.draftVault} writeReview={context.writeReview} readOnly={archived||context.readOnly===true}/>
 </div>;
}
