import {useCallback,useEffect,useRef,useState} from 'react';
import BidAction from './BidAction';
import ViewingAction from './ViewingAction';
import InterestAction from './InterestAction';
import VersionedObjectAgreement,{type ObjectTermsRequest} from './VersionedObjectAgreement';
import AgreementConfirmation from './AgreementConfirmation';
import LockedOffers from './LockedOffers';
import type {AgreementClient} from './agreementContract';
import PropositiePresentatie from './PropositiePresentatie';
import BrochureDownload from './BrochureDownload';
import {gecontroleerdeRendementen,numberNL,type ConnectPropositie as BeslotenPropositie,type MediaItem} from './presentatie';

export interface AanbodPage {items:BeslotenPropositie[];nextCursor:string|null}
const eur=(n:number|null)=>n===null?'Prijs op aanvraag':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
/** Only explicitly released photos; the media endpoint rechecks access and revision. */
function OfferCover({item,load}:{item:BeslotenPropositie;load?:(id:string,revision:number,item:MediaItem,signal:AbortSignal)=>Promise<Blob>}){
 const photo=item.presentatie?.media.find(m=>m.type==='foto'&&m.hoofdfoto);
 const [result,setResult]=useState<{key:string;url:string}|null>(null);
 const key=photo?item.id+':'+item.revision+':'+photo.id+':'+photo.bytes+':'+photo.mime:'';
 useEffect(()=>{
  setResult(null);
  if(!photo||!load)return;
  const ctrl=new AbortController();let url:string|undefined;
  void load(item.id,item.revision,photo,ctrl.signal).then(blob=>{
   if(ctrl.signal.aborted||blob.type!==photo.mime||blob.size!==photo.bytes)return;
   url=URL.createObjectURL(blob);setResult({key,url});
  }).catch(()=>{});
  return()=>{ctrl.abort();if(url)URL.revokeObjectURL(url);};
 },[key,load,photo,item.id,item.revision]);
 return <div className="offer-cover">{load&&result?.key===key&&key?<img src={result.url} alt={photo?.titel??''} onError={()=>setResult(null)}/>:<span>Geen foto beschikbaar</span>}</div>;
}
/** External view receives only curated server DTOs. No CRM client, cache or storage. */
export default function AanbodOverzicht({load,detail,media,brochure,voorwaarden,versioned,favorites,onToggleFavorite,favoritesOnly=false}:{favorites?:readonly string[];onToggleFavorite?:(id:string)=>void;favoritesOnly?:boolean;versioned?:ObjectTermsRequest;voorwaarden?:AgreementClient;load:(cursor:string|null)=>Promise<AanbodPage>;detail:(id:string)=>Promise<BeslotenPropositie|null>;media?:(id:string,revision:number,item:MediaItem,signal:AbortSignal)=>Promise<Blob>;brochure?:(id:string,revision:number,signal:AbortSignal)=>Promise<Blob>}){
 const [refresh,setRefresh]=useState(0);
 const [feeRefresh,setFeeRefresh]=useState(0);
 const [items,setItems]=useState<BeslotenPropositie[]>([]);
 const [cursor,setCursor]=useState<string|null>(null);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState(false);
 const [selected,setSelected]=useState<BeslotenPropositie|null>(null);
 const [detailBusy,setDetailBusy]=useState(false);
 const [detailError,setDetailError]=useState(false);
 const [query,setQuery]=useState('');
 const [regio,setRegio]=useState('');
 const [type,setType]=useState('');
 const [strategie,setStrategie]=useState('');
 const opties=(key:'regio'|'vastgoedtype'|'strategie')=>Array.from(new Set(items.map(i=>i[key]).filter((v):v is string=>typeof v==='string'&&v.trim().length>0))).sort((a,b)=>a.localeCompare(b,'nl'));
 const seq=useRef(0);
 const detailSeq=useRef(0);
 useEffect(()=>{
  let active=true;const current=++seq.current;setBusy(true);setItems([]);setCursor(null);setError(false);setSelected(null);setDetailError(false);setDetailBusy(false);detailSeq.current++;
  void load(null).then(p=>{if(active&&current===seq.current){setItems(p.items);setCursor(p.nextCursor);}}).catch(()=>{if(active&&current===seq.current)setError(true);}).finally(()=>{if(active&&current===seq.current)setBusy(false);});
  return()=>{active=false;seq.current++;detailSeq.current++;};
 },[load,refresh]);
 async function meer(){
  if(busy||!cursor)return;const current=++seq.current;setBusy(true);setError(false);
  try{const p=await load(cursor);if(current===seq.current){setItems(old=>[...new Map([...old,...p.items].map(i=>[i.id,i])).values()]);setCursor(p.nextCursor);}}
  catch{if(current===seq.current){setItems([]);setCursor(null);setSelected(null);setError(true);}}
  finally{if(current===seq.current)setBusy(false);}
 }
 async function open(id:string){
  const current=++detailSeq.current;setSelected(null);setDetailError(false);setDetailBusy(true);
  try{const row=await detail(id);if(current===detailSeq.current){if(row)setSelected(row);else{setItems(old=>old.filter(i=>i.id!==id));setDetailError(true);}}}
  catch{if(current===detailSeq.current){setItems([]);setCursor(null);setDetailError(true);setError(true);}}
  finally{if(current===detailSeq.current)setDetailBusy(false);}
 }
 const selectedId=selected?.id,selectedRevision=selected?.revision;
 const loadSelectedMedia=useCallback((item:MediaItem,signal:AbortSignal)=>{
  if(!media||!selectedId||selectedRevision===undefined)return Promise.reject(Error('Geen actueel bestand'));
  return media(selectedId,selectedRevision,item,signal);
 },[media,selectedId,selectedRevision]);
 const filtered=items.filter(i=>(!favoritesOnly||favorites?.includes(i.id))&&(!regio||i.regio===regio)&&(!type||i.vastgoedtype===type)&&(!strategie||i.strategie===strategie)&&[i.titel,i.regio,i.vastgoedtype,i.strategie].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
 return <section className="aanbod" aria-label="Besloten investeringsaanbod">{!selected&&!detailBusy&&<header><p className="eyebrow">BESLOTEN AANBOD</p><h2>{favoritesOnly?'Mijn favorieten':'Investeringsmogelijkheden'}</h2><p>{favoritesOnly?'Uitsluitend nog beschikbaar aanbod uit je tijdelijke sessieselectie.':'Bekijk het aanbod waarvoor je toegang hebt.'}</p></header>}
  {!selected&&!detailBusy&&<><label htmlFor="aanbod-zoek">Zoeken in geladen aanbod</label><input id="aanbod-zoek" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Regio, vastgoedtype of strategie"/></>}
  {!error&&!selected&&!detailBusy&&<><div className="aanbod-filters">{([{id:"regio",label:"Regio",key:"regio",value:regio,change:setRegio},{id:"type",label:"Vastgoedtype",key:"vastgoedtype",value:type,change:setType},{id:"strategie",label:"Strategie",key:"strategie",value:strategie,change:setStrategie}] as const).map(f=><div key={f.id}><label htmlFor={"aanbod-"+f.id}>{f.label}</label><select id={"aanbod-"+f.id} value={f.value} onChange={e=>f.change(e.target.value)}><option value="">Alle</option>{opties(f.key).map(v=><option key={v} value={v}>{v}</option>)}</select></div>)}</div><p className="aanbod-count" role="status">{filtered.length} van {items.length} geladen proposities{cursor?" · meer aanbod beschikbaar":""}</p>{(query||regio||type||strategie)&&<button type="button" className="secondary" onClick={()=>{setQuery("");setRegio("");setType("");setStrategie("");}}>Filters wissen</button>}</>}
  {error&&<p role="alert">Het aanbod kan momenteel niet worden gecontroleerd. Vernieuw de pagina.</p>}
  {busy&&!items.length&&<p role="status">Aanbod laden…</p>}
  {!selected&&!detailBusy&&!busy&&!error&&!filtered.length&&<p>Geen passend aanbod in deze selectie.</p>}
  {!error&&!selected&&!detailBusy&&<div className="aanbod-grid">{filtered.map(i=>{const rendement=gecontroleerdeRendementen(i,i.presentatie);return <article key={i.id+":"+i.revision} className="panel aanbod-card"><OfferCover item={i} load={media}/>{onToggleFavorite&&<button type="button" className="v2-favorite" aria-pressed={favorites?.includes(i.id)??false} aria-label={(favorites?.includes(i.id)?'Verwijder favoriet: ':'Bewaar favoriet: ')+i.titel} onClick={()=>onToggleFavorite(i.id)}>{favorites?.includes(i.id)?'♥':'♡'}</button>}<p className="eyebrow">{i.vastgoedtype} · {i.regio}</p><h3>{i.titel}</h3>{i.strategie&&<p>{i.strategie}</p>}<strong className="aanbod-price">{eur(i.vraagprijs)}{i.vraagprijs!==null&&i.presentatie?.prijsconditie?" "+i.presentatie.prijsconditie:""}</strong><dl className="aanbod-facts">{i.oppervlakte!==null&&<div><dt>Oppervlakte</dt><dd>{numberNL(i.oppervlakte)} m²{ i.presentatie?.oppervlakteType?" "+i.presentatie.oppervlakteType:""}</dd></div>}{i.jaarhuur!==null&&i.presentatie?.huurgrondslag&&<div><dt>Jaarhuur ({i.presentatie.huurgrondslag})</dt><dd>{eur(i.jaarhuur)}</dd></div>}{rendement&&<div><dt>BAR</dt><dd>{rendement.bar}</dd></div>}</dl><button className="primary" onClick={()=>void open(i.id)}>Bekijk propositie: {i.titel}</button></article>})}</div>}
  {cursor&&!error&&!selected&&!detailBusy&&<button className="secondary" disabled={busy} onClick={()=>void meer()}>Meer aanbod laden</button>}
  {!error&&!selected&&!detailBusy&&!favoritesOnly&&voorwaarden&&<LockedOffers client={voorwaarden} versioned={versioned} onUnlocked={()=>setRefresh(n=>n+1)}/>}
  {detailBusy&&<p role="status">Propositie controleren…</p>}
  {detailError&&<p role="alert">Deze propositie is niet beschikbaar.</p>}
  {selected&&!error&&<section className="cp-detail" aria-label="Propositiedetail"><button className="secondary" onClick={()=>{detailSeq.current++;setSelected(null);}}>Terug naar aanbod</button><PropositiePresentatie key={selected.id+':'+selected.revision} inhoud={selected} presentatie={selected.presentatie} loadMedia={media?loadSelectedMedia:undefined} brochureAction={selected.brochureBeschikbaar&&brochure?<BrochureDownload key={selected.id+':'+selected.revision} id={selected.id} revision={selected.revision} load={brochure}/>:undefined} commercialActions={voorwaarden||versioned?<div className="cp-action-stack">{voorwaarden?.interest&&voorwaarden.interestStatus&&<InterestAction key={'interest:'+selected.id+':'+selected.revision} client={voorwaarden} id={selected.id} revision={selected.revision}/>} {voorwaarden?.viewing&&voorwaarden.viewingStatus&&<ViewingAction key={'view:'+selected.id+':'+selected.revision} client={voorwaarden} id={selected.id} revision={selected.revision} feeRefresh={feeRefresh}/>} {voorwaarden?.bid&&voorwaarden.bidStatus&&<BidAction key={'bid:'+selected.id+':'+selected.revision} client={voorwaarden} item={selected} feeRefresh={feeRefresh}/>} {versioned?<VersionedObjectAgreement key={'fee:'+selected.id+':'+selected.revision} request={versioned} id={selected.id} revision={selected.revision} kind="buyer_fee" onConfirmed={()=>setFeeRefresh(n=>n+1)}/>:voorwaarden&&<AgreementConfirmation key={'fee:'+selected.id+':'+selected.revision} client={voorwaarden} id={selected.id} revision={selected.revision} kind="fee" onConfirmed={()=>setFeeRefresh(n=>n+1)}/>}</div>:undefined}/></section>}
 </section>;
}
