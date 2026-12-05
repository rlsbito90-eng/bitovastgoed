import {useEffect,useRef,useState} from 'react';
import type {PreferenceCommand,PreferenceState} from './preferenceContract';
type Client=(cmd:PreferenceCommand,signal?:AbortSignal)=>Promise<PreferenceState>;
export default function NotificationPreferences({request}:{request:Client}){
 const [saved,setSaved]=useState<PreferenceState|null>(null),[draft,setDraft]=useState<PreferenceState|null>(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const sequence=useRef(0),running=useRef(false);
 useEffect(()=>{
  const ctrl=new AbortController(),n=++sequence.current;
  setSaved(null);setDraft(null);setLoading(true);setSaving(false);setError('');setNotice('');
  void request({actie:'lezen'},ctrl.signal).then(p=>{if(n===sequence.current&&!ctrl.signal.aborted){setSaved(p);setDraft(p);}}).catch(()=>{if(n===sequence.current&&!ctrl.signal.aborted)setError('Voorkeuren niet beschikbaar. Er wordt geen instelling aangenomen.');}).finally(()=>{if(n===sequence.current&&!ctrl.signal.aborted)setLoading(false);});
  return()=>{ctrl.abort();sequence.current++;};
 },[request,reload]);
 const dirty=!!draft&&!!saved&&(draft.nieuwAanbod!==saved.nieuwAanbod||draft.weekoverzicht!==saved.weekoverzicht);
 async function save(){
  if(!saved||!draft||!dirty||loading||saving||running.current)return;
  running.current=true;const n=sequence.current;setSaving(true);setError('');setNotice('');
  try{
   const result=await request({actie:'opslaan',...draft});
   if(n===sequence.current){setSaved(result);setDraft(result);setNotice('Je voorkeuren zijn opgeslagen.');}
  }catch{if(n===sequence.current){setSaved(null);setDraft(null);setError('Wijziging niet bevestigd. Laad de actuele voorkeuren opnieuw.');}}
  finally{running.current=false;if(n===sequence.current)setSaving(false);}
 }
 return <section className="panel connect-preferences" aria-label="Meldingsvoorkeuren">
  <h2>Meldingsvoorkeuren</h2><p>Kies zelf welke e-mails je over investeringsaanbod wilt ontvangen. Deze voorkeuren staan los van noodzakelijke account- en beveiligingsberichten.</p>
  <p className="cp-muted">E-mailverzending voor deze voorkeuren is nog niet actief.</p>
  {loading&&<p role="status">Voorkeuren laden…</p>}
  {error&&<div role="alert"><p>{error}</p><button className="secondary" disabled={saving} onClick={()=>setReload(n=>n+1)}>Opnieuw laden</button></div>}
  {draft&&<><fieldset disabled={loading||saving}><legend>E-mail over investeringsaanbod</legend>
   <label className="connect-preference-option"><input type="checkbox" checked={draft.nieuwAanbod} onChange={e=>{setDraft({...draft,nieuwAanbod:e.target.checked});setNotice('');}}/><span><strong>Nieuw investeringsaanbod</strong><small>Een bericht bij nieuw aanbod waarvoor je toegang hebt.</small></span></label>
   <label className="connect-preference-option"><input type="checkbox" checked={draft.weekoverzicht} onChange={e=>{setDraft({...draft,weekoverzicht:e.target.checked});setNotice('');}}/><span><strong>Wekelijks aanbodoverzicht</strong><small>Een periodiek overzicht van beschikbaar investeringsaanbod.</small></span></label>
   </fieldset><button className="primary" disabled={!dirty||saving||loading} onClick={()=>void save()}>{saving?'Opslaan…':'Voorkeuren opslaan'}</button></>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
