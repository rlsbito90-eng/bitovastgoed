import {useState,useRef} from 'react';
import {Button} from '@/components/ui/button';
import {mediaKey,valideerMediaSelectie,type DossierMediaOptie,type MediaSelectieItem} from '@/lib/portal/mediaSelectie';

export default function ConnectMediaSelectie({options,saved,editable,onSave,voorselectie,value,onChange,reviewValue,onReview,pendingReview}:{options:DossierMediaOptie[];saved:MediaSelectieItem[];editable:boolean;voorselectie?:MediaSelectieItem[];onSave?:(selection:MediaSelectieItem[])=>Promise<{ok:boolean}>;value?:MediaSelectieItem[];onChange?:(selection:MediaSelectieItem[])=>void;reviewValue?:boolean;onReview?:(review:boolean)=>void;pendingReview?:boolean}){
 const [local,setLocal]=useState(()=>saved.length?saved:voorselectie??saved);const [localReview,setLocalReview]=useState(false);const items=value??local;const reviewed=reviewValue??localReview;
 const setItems=(next:MediaSelectieItem[])=>{if(onChange)onChange(next);else setLocal(next);};const setReviewed=(next:boolean)=>{if(onReview)onReview(next);else setLocalReview(next);};const [busy,setBusy]=useState(false);const [error,setError]=useState(false);const [search,setSearch]=useState('');
 const running=useRef(false);
 const change=(next:MediaSelectieItem[])=>{setItems(next);setReviewed(false);setError(false);};
 const locked=!editable||busy;
 const dirty=JSON.stringify(items)!==JSON.stringify(saved);
 const labels={foto:'Foto’s',plattegrond:'Plattegronden',document:'Documenten'};
 const query=search.trim().toLocaleLowerCase('nl-NL');const available=options.filter(o=>!o.vertrouwelijk&&(!query||o.label.toLocaleLowerCase('nl-NL').includes(query)));
 const sourceFor=(item:MediaSelectieItem)=>options.find(o=>mediaKey(o)===mediaKey(item)&&!o.vertrouwelijk&&o.type===item.type);
 function toggle(o:DossierMediaOptie){
  const key=mediaKey(o);const existing=items.some(i=>mediaKey(i)===key);
  if(existing)change(items.filter(i=>mediaKey(i)!==key));
  else if(items.length<40)change([...items,{bron:o.bron,bronId:o.bronId,type:o.type,titel:o.label,hoofdfoto:false}]);
 }
 function update(index:number,patch:Partial<MediaSelectieItem>){change(items.map((i,n)=>n===index?{...i,...patch}:patch.hoofdfoto?{...i,hoofdfoto:false}:i));}
 function move(index:number,offset:number){const next=[...items];const target=index+offset;if(target<0||target>=next.length)return;[next[index],next[target]]=[next[target],next[index]];change(next);}
 async function save(){
  if(!onSave||locked||running.current||!reviewed||!dirty)return;
  running.current=true;setBusy(true);setError(false);
  try{const result=await onSave(valideerMediaSelectie(items,options));if(!result.ok)setError(true);}
  catch{setError(true);}finally{running.current=false;setBusy(false);}
 }
 return <section className="border rounded-md p-4 space-y-4" aria-label="Beeldmateriaal selecteren">
  <header><h3 className="font-semibold">Beeldmateriaal en documentatie</h3><p className="text-sm text-muted-foreground">Controleer de voorgestelde selectie uit het bestaande dossier. Vertrouwelijke documenten worden niet aangeboden. Controleer foto's op herkenbare adressen, persoonsgegevens en overige vertrouwelijke informatie.</p></header>
  {editable&&Boolean(voorselectie?.length)&&<p className="text-sm text-muted-foreground">Foto’s en plattegronden zijn voorgeselecteerd. Controleer de bestanden en bevestig de selectie vóór publicatie.</p>}
  {options.length>0&&<div className="space-y-1"><label className="block text-sm">Zoeken in beschikbare bestanden<input type="search" className="block w-full rounded-md border bg-background p-2" value={search} onChange={e=>setSearch(e.target.value)}/></label><p className="text-xs text-muted-foreground">{available.length} passende bestanden · de geselecteerde bestanden blijven hieronder zichtbaar.</p></div>}
  {!available.length&&<p className="text-sm text-muted-foreground">Geen geschikte dossierbestanden in deze selectie.</p>}
  {(['foto','plattegrond','document'] as const).map(type=>{
   const rows=available.filter(o=>o.type===type);if(!rows.length)return null;
   return <fieldset disabled={locked} key={type} className="space-y-2"><legend className="text-sm font-semibold">{labels[type]}</legend>{rows.map((o,n)=><label key={mediaKey(o)} className="flex gap-2 text-sm items-center"><input type="checkbox" checked={items.some(i=>mediaKey(i)===mediaKey(o))} disabled={items.length>=40&&!items.some(i=>mediaKey(i)===mediaKey(o))} onChange={()=>toggle(o)}/><span className="break-all">{o.label} {type==='foto'||type==='plattegrond'?'('+String(n+1)+')':''}</span></label>)}</fieldset>;
  })}
  <div className="space-y-2"><p className="text-sm font-medium">Geselecteerde bestanden ({items.length}/40)</p>
   {items.map((item,n)=><div key={mediaKey(item)} className="rounded-md border p-3 space-y-2">
    {!sourceFor(item)&&<p role="alert" className="text-sm">Bronbestand niet beschikbaar of bronclassificatie gewijzigd. Verwijder dit uit de selectie.</p>}
    <label className="text-sm block">Externe titel {n+1}<input className="block w-full border rounded-md p-2 bg-background" maxLength={160} value={item.titel} disabled={locked} onChange={e=>update(n,{titel:e.target.value})}/></label>
    {item.bron==='document'&&<p className="text-xs text-muted-foreground">Bestandstype: {labels[item.type]} · volgens de classificatie in het CRM-dossier.</p>}
    {item.type==='foto'&&<label className="text-sm flex items-center gap-2"><input type="checkbox" checked={item.hoofdfoto} disabled={locked} onChange={e=>update(n,{hoofdfoto:e.target.checked})}/> Hoofdfoto</label>}
    <div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" disabled={locked||n===0} onClick={()=>move(n,-1)}>Omhoog</Button><Button type="button" size="sm" variant="outline" disabled={locked||n===items.length-1} onClick={()=>move(n,1)}>Omlaag</Button><Button type="button" size="sm" variant="outline" disabled={locked} onClick={()=>change(items.filter((_,i)=>i!==n))}>Verwijderen</Button></div>
   </div>)}
  </div>
  {editable&&<><label className="flex gap-2 text-sm items-start"><input type="checkbox" checked={reviewed} disabled={locked||(!dirty&&!pendingReview)} onChange={e=>setReviewed(e.target.checked)}/> Ik heb de geselecteerde bestanden en externe titels inhoudelijk gecontroleerd.</label>{onSave&&<Button disabled={locked||!dirty||!reviewed} onClick={()=>void save()}>Mediaselectie opslaan</Button>}</>}
  {error&&<p role="alert" className="text-sm">Selectie niet bevestigd. Controleer de bestanden en de actuele publicatieversie.</p>}
  <p className="text-xs text-muted-foreground">Selectie is nog geen externe vrijgave. Bij publiceren moet de server de exacte bestandsversie, herkomst, rechten en toestemming opnieuw controleren.</p>
 </section>;
}
