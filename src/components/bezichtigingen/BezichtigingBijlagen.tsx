import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/useAuth';
import {Button} from '@/components/ui/button';
import {leesBijlagen,uploadBijlage,downloadBijlage,verwijderBijlage} from '@/lib/bezichtigingen/bijlagen';
import type {Bezoek} from '@/lib/bezichtigingen/planning';
export default function BezichtigingBijlagen({bezoek,disabled}:{bezoek:Bezoek;disabled:boolean}){
 const {user}=useAuth();const qc=useQueryClient();
 const key=['bezichtiging-bijlagen',user?.id,bezoek.id];
 const q=useQuery({queryKey:key,queryFn:()=>leesBijlagen(bezoek.id),enabled:!!user,retry:false});
 const [busy,setBusy]=useState(false);const pending=useRef(false);const [error,setError]=useState('');
 const actief=['gepland','in_uitvoering'].includes(bezoek.status);
 async function actie(fn:()=>Promise<void>){if(pending.current)return;pending.current=true;setBusy(true);setError('');try{await fn();await qc.invalidateQueries({queryKey:key});}catch(e){setError(e instanceof Error?e.message:'Actie mislukt.');}finally{pending.current=false;setBusy(false);}}
 return <section className="space-y-2 border rounded-md p-3">
 <h3 className="font-medium">Foto’s en bijlagen (intern)</h3>
 <p className="text-xs text-muted-foreground">Afzonderlijke privéopslag. Maximaal 10 MB per bestand; geen automatische externe publicatie.</p>
 {q.isPending&&<p role="status">Laden…</p>}{q.isError&&<Button variant="outline" onClick={()=>q.refetch()}>Opnieuw laden</Button>}
 {q.data?.map((f,i)=><div key={f.name} className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm">Bijlage {i+1} · {f.name.split('.').pop()?.toUpperCase()}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>actie(()=>downloadBijlage(bezoek.id,f.name))}>Download</Button>{actief&&<Button size="sm" variant="ghost" disabled={busy||disabled} onClick={()=>{if(window.confirm('Bijlage definitief verwijderen?'))void actie(()=>verwijderBijlage(bezoek.id,f.name));}}>Verwijder</Button>}</div></div>)}
 {actief&&!q.isError&&<label className="block text-sm">Foto of PDF toevoegen<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" className="block w-full text-sm mt-1" disabled={disabled||busy||q.isPending||(q.data?.length??0)>=1000} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void actie(()=>uploadBijlage(bezoek.id,f));}}/></label>}
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
