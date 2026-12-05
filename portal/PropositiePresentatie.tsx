import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import type {PublicatieInhoud} from '../src/lib/portal/publicatieSnapshot';
import {euro,numberNL,gecontroleerdeRendementen,type Presentatie,type MediaItem} from './presentatie';
import './propositie.css';

export type MediaLoader=(item:MediaItem,signal:AbortSignal)=>Promise<Blob>;
function MediaViewer({items,load,photosShown=false,dossierId}:{items:MediaItem[];load?:MediaLoader;photosShown?:boolean;dossierId:string}){
 const [selected,setSelected]=useState<MediaItem|null>(null);
 const [url,setUrl]=useState<string|null>(null);
 const [error,setError]=useState(false);
 const [busy,setBusy]=useState(false);
 const active=useRef<AbortController|null>(null);
 const objectUrl=useRef<string|null>(null);
 function clear(){active.current?.abort();if(objectUrl.current){URL.revokeObjectURL(objectUrl.current);objectUrl.current=null;}setUrl(null);setSelected(null);setBusy(false);setError(false);}
 useEffect(()=>()=>{active.current?.abort();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);},[]);
 async function open(item:MediaItem){
  clear();if(!load)return;
  const ctrl=new AbortController();active.current=ctrl;setSelected(item);setBusy(true);
  try{
   const blob=await load(item,ctrl.signal);
   if(ctrl.signal.aborted)return;
   if(blob.type!==item.mime||blob.size!==item.bytes)throw new Error('Bestand gewijzigd');
   objectUrl.current=URL.createObjectURL(blob);setUrl(objectUrl.current);
  }catch{if(!ctrl.signal.aborted)setError(true);}
  finally{if(!ctrl.signal.aborted)setBusy(false);}
 }
 return <section id={dossierId} className="cp-section cp-dossier" aria-label="Objectdossier" tabIndex={-1}><h3>Objectdossier</h3><p className="cp-muted">Uitsluitend vrijgegeven bestanden bij deze propositie.</p>
  {(['foto','plattegrond','document'] as const).map(type=>{
   const group=items.filter(i=>i.type===type);if(!group.length)return null;
   return <div className="cp-media-group" key={type}><h4>{type==='foto'?'Foto’s':type==='plattegrond'?'Plattegronden':'Documenten'} ({group.length})</h4><div className="cp-media-list">{group.map(i=><button type="button" key={i.id} disabled={!load} aria-expanded={selected?.id===i.id} onClick={()=>void open(i)}><span className="cp-file-label"><span>{i.titel}</span><small>{i.mime==='application/pdf'?'PDF':'Afbeelding'} · {numberNL(i.bytes/1024)} kB</small></span><span aria-hidden="true">›</span></button>)}</div></div>;
  })}
  {!items.length&&<p className="cp-muted">{photosShown?'Er zijn geen aanvullende plattegronden of documenten vrijgegeven.':'Er is geen beeldmateriaal of documentatie vrijgegeven.'}</p>}
  {selected&&<div className="cp-viewer"><div className="cp-viewer-bar"><strong>{selected.titel}</strong><button type="button" onClick={clear}>Sluiten</button></div>
   {busy&&<p role="status">Bestand controleren…</p>}{error&&<p role="alert">Het bestand is niet beschikbaar. Vraag zo nodig aanvullende informatie aan.</p>}
   {url&&(selected.mime==='application/pdf'?<a href={url} download="document.pdf">PDF downloaden</a>:<img src={url} alt={selected.titel}/>)}
  </div>}
 </section>;
}
function PhotoGallery({items,load}:{items:MediaItem[];load:MediaLoader}){
 const photos=items.filter(i=>i.type==='foto');
 const main=photos.find(i=>i.hoofdfoto)??photos[0];
 const [choice,setChoice]=useState<string|null>(null);
 const photo=photos.find(i=>i.id===choice)??main;
 const [result,setResult]=useState<{key:string;url:string}|null>(null);
 const [failed,setFailed]=useState<string|null>(null);
 const key=photo?photo.id+':'+photo.bytes+':'+photo.mime:'';
 useEffect(()=>{
  if(!photo)return;
  const ctrl=new AbortController();let url:string|undefined;
  setResult(null);setFailed(null);
  void load(photo,ctrl.signal).then(blob=>{
   if(ctrl.signal.aborted)return;
   if(blob.type!==photo.mime||blob.size!==photo.bytes){setFailed(key);return;}
   url=URL.createObjectURL(blob);setResult({key,url});
  }).catch(()=>{if(!ctrl.signal.aborted)setFailed(key);});
  return()=>{ctrl.abort();if(url)URL.revokeObjectURL(url);};
 },[photo,load,key]);
 if(!photo)return null;
 const n=photos.indexOf(photo);
 return <section className="cp-gallery" aria-label="Fotogalerij">
  <div className="cp-gallery-image">{result?.key===key?<img src={result.url} alt={photo.titel} onError={()=>{setResult(null);setFailed(key);}}/>:<p role="status">{failed===key?'Foto niet beschikbaar':'Foto controleren…'}</p>}</div>
  <div className="cp-gallery-nav"><button type="button" disabled={n===0} onClick={()=>setChoice(photos[n-1].id)}>Vorige</button><span>{n+1} / {photos.length} · {photo.titel}</span><button type="button" disabled={n===photos.length-1} onClick={()=>setChoice(photos[n+1].id)}>Volgende</button></div>
 </section>;
}
/** Same presentation for internal preview and external detail. No guessed
 * address, yield, area type, price conditions, photo or lease income. */
export default function PropositiePresentatie({inhoud,presentatie,loadMedia,brochureAction,commercialActions}:{inhoud:PublicatieInhoud;presentatie?:Presentatie;loadMedia?:MediaLoader;brochureAction?:ReactNode;commercialActions?:ReactNode}){
 const sectionId=useId();
 const p=presentatie;
 const rendement=gecontroleerdeRendementen(inhoud,p);
 const facts=[['Vastgoedtype',inhoud.vastgoedtype],['Regio',inhoud.regio],
  ...(p?.adres?[['Adres',p.adres]]:[]),...(inhoud.oppervlakte!==null?[['Oppervlakte',numberNL(inhoud.oppervlakte)+' m²'+(p?.oppervlakteType?' '+p.oppervlakteType:' (meetsoort niet gespecificeerd)')]]:[]),
  ...(p?.bouwjaar!=null?[['Bouwjaar',String(p.bouwjaar)]]:[]),...(p?.energielabel?[['Energielabel',p.energielabel]]:[]),...(p?.aantalEenheden!=null?[['Aantal eenheden',numberNL(p.aantalEenheden)]]:[]),
  ...(p?.bestemming?[['Bestemming',p.bestemming]]:[]),...(p?.vergunningstatus?[['Vergunningstatus',p.vergunningstatus]]:[]),
  ...(inhoud.verhuursituatie?[['Verhuursituatie',inhoud.verhuursituatie]]:[]),...(inhoud.strategie?[['Strategie',inhoud.strategie]]:[])];
 return <article className="cp-presentation" aria-label="Propositiepresentatie">
  <header className="cp-hero"><p className="cp-kicker">BITO CONNECT · BESLOTEN AANBOD</p><h2>{inhoud.titel||'Titel ontbreekt'}</h2><p>{[inhoud.vastgoedtype,inhoud.regio].filter(Boolean).join(' · ')}</p>{p?.peildatum&&<small>Gegevens per {p.peildatum.split('-').reverse().join('-')}</small>}</header>
  {loadMedia&&p?.media.some(i=>i.type==='foto')&&<PhotoGallery items={p.media} load={loadMedia}/>}
  <div className="cp-metrics" aria-label="Investeringskenmerken">
   <div><span>Vraagprijs</span><strong>{inhoud.vraagprijs===null?'Op aanvraag':euro(inhoud.vraagprijs)}</strong>{p?.prijsconditie&&<small>{p.prijsconditie}</small>}</div>
   {inhoud.jaarhuur!==null&&<div><span>Jaarhuur</span><strong>{euro(inhoud.jaarhuur)}</strong><small>{p?.huurgrondslag??'Huurgrondslag niet gespecificeerd'}</small></div>}
   {inhoud.oppervlakte!==null&&<div><span>Oppervlakte</span><strong>{numberNL(inhoud.oppervlakte)} m²</strong><small>{p?.oppervlakteType??'Meetsoort niet gespecificeerd'}</small></div>}
   {rendement&&<><div><span>BAR</span><strong>{rendement.bar}</strong><small>{rendement.basis}</small></div><div><span>Factor</span><strong>{rendement.factor}</strong></div></>}
  </div>
  {(brochureAction||commercialActions)&&<nav className="cp-quick-nav" aria-label="Navigatie binnen propositie"><a href={'#'+sectionId+'-omschrijving'}>Objectinformatie</a>{brochureAction&&<a href={'#'+sectionId+'-brochure'}>Brochure</a>}{commercialActions&&<a href={'#'+sectionId+'-reageren'}>Reageren</a>}<a href={'#'+sectionId+'-dossier'}>Objectdossier</a></nav>}
  {brochureAction&&<section id={sectionId+'-brochure'} className="cp-section cp-brochure" aria-label="Brochure" tabIndex={-1}><div><h3>Brochure</h3><p className="cp-muted">De vrijgegeven objectpresentatie als PDF.</p></div>{brochureAction}</section>}
  <section id={sectionId+'-omschrijving'} className="cp-section" tabIndex={-1}><h3>Objectomschrijving</h3><p className="cp-description">{inhoud.samenvatting||'Nog geen omschrijving vrijgegeven.'}</p></section>
  <section className="cp-section"><h3>Objectkenmerken</h3><dl className="cp-facts">{facts.filter(([,value])=>Boolean(value)).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
  {p?.transactievoorwaarden&&<section className="cp-section"><h3>Transactievoorwaarden</h3><p className="cp-description">{p.transactievoorwaarden}</p></section>}
  {commercialActions&&<section id={sectionId+'-reageren'} className="cp-section cp-commercial" aria-label="Reageren op deze propositie" tabIndex={-1}><h3>Reageren op deze propositie</h3><p className="cp-muted">Kies je vervolgstap. Eventuele voorwaarden worden vóór de inzending gecontroleerd.</p>{commercialActions}</section>}
  <MediaViewer dossierId={sectionId+'-dossier'} photosShown={Boolean(loadMedia&&p?.media.some(i=>i.type==='foto'))} items={loadMedia?(p?.media??[]).filter(i=>i.type!=='foto'):p?.media??[]} load={loadMedia}/>
  <p className="cp-footer">Vertrouwelijke informatie · Controleer de vrijgegeven gegevens en documentatie bij je beoordeling.</p>
 </article>;
}
