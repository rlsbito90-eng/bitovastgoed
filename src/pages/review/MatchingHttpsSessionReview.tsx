// REVIEW ONLY. No matching feature activation; no data mutations or token display.
import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';
import { isBitoPreviewOrigin } from '@/lib/auth/previewSso';

const api='https://vyjocdlwfxrblusfngfq.supabase.co';
const rpcName='bito_matching_https_source_v1';
const fields=['object','relations','profiles','contacts','criteria','risks','decisions','linked'] as const;
const isRecord=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
type Row={name:string;ok:boolean;detail:string};
const rpc=(id:string|null)=> (supabase as unknown as {rpc(name:string,args:{p_object_id:string|null}):PromiseLike<{data:unknown;error:{code?:string}|null}>}).rpc(rpcName,{p_object_id:id});
const safeCode=(code:unknown)=>typeof code==='string'&&/^[A-Z0-9]{1,12}$/.test(code)?code:'onbekend';
function publicKey(){
 const k=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(typeof k!=='string')throw Error('Publieke API-sleutel niet beschikbaar');
 if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(k))return k;
 try{const p=JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
 if(p.role==='anon'&&p.ref==='vyjocdlwfxrblusfngfq')return k;}catch{}
 throw Error('Onverwacht sleuteltype; test gestopt');
}
export default function MatchingHttpsSessionReview(){
 const [busy,setBusy]=useState(false),[rows,setRows]=useState<Row[]>([]);
 const [finished,setFinished]=useState(false);
 const allowed=isBitoPreviewOrigin(window.location.origin)&&!IS_OFFLINE_PREVIEW&&import.meta.env.VITE_SUPABASE_URL===api;
 async function run(){
  if(!allowed||busy)return;
  setBusy(true);setFinished(false);setRows([]);
  const out:Row[]=[];
  function add(name:string,ok:boolean,detail:string){out.push({name,ok,detail});setRows([...out]);}
  try{
   const key=publicKey();
   const user=await supabase.auth.getUser();
   if(user.error||!user.data.user||user.data.user.is_anonymous!==false||!uuid(user.data.user.id)){
    add('Actuele CRM-gebruikerssessie',false,'Geen geldige niet-anonieme sessie');return;
   }
   const actor=user.data.user.id;
   add('Actuele CRM-gebruikerssessie',true,'Supabase Auth bevestigd');
   const chosen=await supabase.from('objecten').select('id').is('soft_deleted_at',null).order('id',{ascending:true}).limit(1).maybeSingle();
   if(chosen.error||!uuid(chosen.data?.id)){add('Zichtbaar object onder RLS',false,'Geen toegankelijk object');return;}
   const id=chosen.data.id;
   add('Zichtbaar object onder RLS',true,'Object geselecteerd zonder gegevenswijziging');
   const start=performance.now();
   const result=await rpc(id);
   if(result.error){add('HTTPS-leesfunctie met echte CRM-sessie',false,'API-code '+safeCode(result.error.code));}
   else{
    const d=result.data;
    const valid=isRecord(d)&&d.schema==='bito-matching-source-v1'&&d.actor===actor&&d.object_id===id&&d.complete===true&&isRecord(d.counts)&&fields.every(f=>Array.isArray(d[f])&&Number.isSafeInteger((d.counts as Record<string,unknown>)[f])&&(d[f] as unknown[]).length===(d.counts as Record<string,unknown>)[f])&&Array.isArray(d.object)&&d.object.length===1&&isRecord(d.object[0])&&d.object[0].id===id;
    const elapsed=Math.round(performance.now()-start);
    add('HTTPS-leesfunctie met echte CRM-sessie',valid,valid?'Volledige bron, juiste identiteit en objectscope; '+elapsed+' ms':'Broncontract of identiteit wijkt af');
    if(valid&&isRecord(d)&&isRecord(d.counts))add('Bronvolledigheid',true,fields.map(f=>f+': '+String((d.counts as Record<string,unknown>)[f])).join(' · '));
   }
   const invalid=await rpc(null);
   add('Ongeldige objectscope geweigerd',invalid.error?.code==='22023',invalid.error?'API-code '+safeCode(invalid.error.code):'Onverwacht succes');
   async function denied(name:string,invalidToken:boolean){
    const headers:Record<string,string>={apikey:key,'Content-Type':'application/json','Content-Profile':'public',Accept:'application/json'};
    if(invalidToken)headers.Authorization='Bearer invalid.synthetic.token';
    try{
     const r=await fetch(api+'/rest/v1/rpc/'+rpcName,{method:'POST',headers,body:JSON.stringify({p_object_id:id}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
     await r.body?.cancel();
     add(name,r.status===401||r.status===403,'HTTP '+r.status);
    }catch{add(name,false,'Netwerkcontrole niet voltooid');}
   }
   await denied('Anoniem API-verzoek geweigerd',false);
   await denied('Ongeldig token geweigerd',true);
  }catch{add('Testuitvoering',false,'Onverwachte fout; geen details of tokens weergegeven');}
  finally{setBusy(false);setFinished(true);}
 }
 return <main className="min-h-screen bg-background text-foreground p-6"><section className="max-w-2xl mx-auto space-y-4">
 <p className="text-sm text-muted-foreground">Bito CRM · Afzonderlijke beveiligde preview · 12 december 2026</p>
 <h1 className="text-2xl font-semibold">HTTPS-matching sessietest</h1>
 <p className="text-sm">Alleen lezen. Er worden geen kandidaten gekoppeld, gegevens gewijzigd of sessietokens weergegeven. De bestaande matchinginterface blijft uitgeschakeld.</p>
 {!allowed?<p role="alert">Test niet beschikbaar: onjuiste omgeving of demo-modus.</p>:<button className="rounded-md bg-primary text-primary-foreground px-4 py-2 disabled:opacity-50" onClick={()=>void run()} disabled={busy}>{busy?'Test wordt uitgevoerd…':'Voer de beveiligde leestest uit'}</button>}
 {rows.map((r,i)=><div key={i} className="rounded-md border p-3"><strong>{r.ok?'PASS':'NIET GESLAAGD'} — {r.name}</strong><p className="text-sm text-muted-foreground">{r.detail}</p></div>)}
 {finished&&<p className="font-medium">{rows.length===7&&rows.every(r=>r.ok)?'PASS: 7/7 echte API-controles':'Niet alle zeven controles geslaagd'}</p>}
 <p className="text-xs text-muted-foreground">Deze test valideert niet het volledige matchingalgoritme of een echte externe/ingetrokken gebruikerssessie. Deel uitsluitend de testresultaten.</p>
 </section></main>;
}
