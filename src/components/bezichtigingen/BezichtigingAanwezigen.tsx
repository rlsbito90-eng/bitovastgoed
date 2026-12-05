import {useState,useRef} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/hooks/useAuth';
import type {Bezoek} from '@/lib/bezichtigingen/planning';
type RelatieOptie={id:string;naam:string};
export default function BezichtigingAanwezigen({bezoek,relaties,primaryId,disabled,contactpersonen=false}:{bezoek:Bezoek;relaties:RelatieOptie[];primaryId?:string;disabled:boolean;contactpersonen?:boolean}){
 const tabel=()=>supabase.from((contactpersonen?'bezichtiging_contactpersonen':'bezichtiging_aanwezigen') as any);
 const kolom=contactpersonen?'contactpersoon_id':'relatie_id';
 const {user}=useAuth();
 const qc=useQueryClient();
 const key=['bezichtiging-aanwezigen-v1',user?.id,bezoek.id,kolom];
 const q=useQuery({queryKey:key,enabled:!!user,queryFn:async()=>{
  const {data,error}=await tabel().select(kolom).eq('bezichtiging_id',bezoek.id);
  if(error)throw new Error(error.message);
  return ((data??[]) as unknown as Record<string,string>[]).map(x=>x[kolom]);
 }});
 const [zoek,setZoek]=useState('');
 const [keuze,setKeuze]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const pending=useRef(false);
 const actief=bezoek.status==='gepland'||bezoek.status==='in_uitvoering';
 const ids=q.data??[];
 const namen=new Map(relaties.map(r=>[r.id,r.naam]));
 async function wijzig(id:string,add:boolean){
  if(pending.current||disabled||!actief)return;
  pending.current=true;setBusy(true);setError('');
  try{
   const result=add?await tabel().insert({bezichtiging_id:bezoek.id,[kolom]:id} as any):await tabel().delete().eq('bezichtiging_id',bezoek.id).eq(kolom,id);
   if(result.error&&!(add&&result.error.code==='23505'))throw new Error(result.error.message);
   setKeuze('');await qc.invalidateQueries({queryKey:key});
  }catch(e){setError(e instanceof Error?e.message:'Aanwezigen wijzigen mislukt.');}
  finally{pending.current=false;setBusy(false);}
 }
 return <section className="space-y-2 border rounded-md p-3">
  <h3 className="font-medium">{contactpersonen?'Individuele contactpersonen':'Aanwezige relaties'}</h3>
  {!contactpersonen&&<p className="text-sm">Primaire kandidaat: {primaryId?namen.get(primaryId)??'Relatie niet beschikbaar':'Niet beschikbaar'}</p>}
  {q.isPending&&<p role="status">Aanwezigen laden…</p>}
  {q.isError&&<Button variant="outline" onClick={()=>q.refetch()}>Opnieuw laden</Button>}
  {ids.map(id=><div key={id} className="flex items-center justify-between gap-2"><span className="text-sm">{namen.get(id)??'Relatie niet beschikbaar'}</span>{actief&&<Button variant="ghost" size="sm" disabled={busy||disabled} onClick={()=>wijzig(id,false)}>Verwijderen</Button>}</div>)}
  {actief&&!q.isError&&!q.isPending&&<fieldset disabled={busy||disabled} className="space-y-2">
   <label className="block text-sm">Zoek extra aanwezige<input className="w-full border rounded-md bg-background p-2" value={zoek} onChange={e=>setZoek(e.target.value)}/></label>
   <label className="block text-sm">{contactpersonen?'Bestaande contactpersoon':'Bestaande relatie'}<select className="w-full border rounded-md bg-background p-2" value={keuze} onChange={e=>setKeuze(e.target.value)}><option value="">{contactpersonen?'Selecteer contactpersoon':'Selecteer relatie'}</option>{relaties.filter(r=>r.id!==primaryId&&!ids.includes(r.id)&&(r.id===keuze||r.naam.toLowerCase().includes(zoek.toLowerCase()))).map(r=><option key={r.id} value={r.id}>{r.naam}</option>)}</select></label>
   <Button type="button" variant="outline" disabled={!keuze||busy||disabled} onClick={()=>wijzig(keuze,true)}>Aanwezige toevoegen</Button>
  </fieldset>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
