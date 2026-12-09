import {useEffect,useMemo,useState} from 'react';
import {useAuth} from '@/hooks/useAuth';
import {supabase} from '@/integrations/supabase/client';
import {maakConnectPublicatieClient,type PublicatieWorkspace} from '@/lib/portal/connectPublicatieClient';
import {ConnectObjectLinks} from './ConnectNavigationLinks';
import {Button} from '@/components/ui/button';
const publicationLabels={concept:'Concept',gepubliceerd:'Gepubliceerd',gepauzeerd:'Gepauzeerd',gearchiveerd:'Gearchiveerd'};
const mandateLabels={ontbreekt:'Ontbreekt',akkoord:'Akkoord geregistreerd',actief:'Actief',verlopen:'Verlopen',opgezegd:'Opgezegd',toestemming_vervallen:'Toestemming vervallen'};
export default function ConnectObjectSummary({objectId,search=''}:{objectId:string;search?:string}){
 const auth=useAuth(),allowed=auth.heeftToegang&&!auth.loading&&!!auth.user;
 const [result,setResult]=useState<{objectId:string;userId:string;workspace:PublicatieWorkspace}|null>(null),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const client=useMemo(()=>maakConnectPublicatieClient(async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session&&data.session.user.id===auth.user?.id?data.session.access_token:null}),[auth.user?.id]);
 useEffect(()=>{setResult(null);setError(false);if(!allowed)return;const ctrl=new AbortController();const userId=auth.user!.id;void client.lees(objectId,ctrl.signal).then(workspace=>{if(!ctrl.signal.aborted&&workspace.objectId===objectId)setResult({objectId,userId,workspace})}).catch(()=>{if(!ctrl.signal.aborted)setError(true)});return()=>ctrl.abort()},[client,allowed,objectId,auth.user?.id,reload]);
 if(!allowed)return null;
 const w=result?.objectId===objectId&&result?.userId===auth.user?.id?result.workspace:null;
 return <div className="section-card p-4 space-y-3"><div className="flex justify-between gap-2 items-center"><p className="text-sm text-muted-foreground">Beheer het platform vanuit de centrale Connect-module.</p><Button variant="ghost" size="sm" onClick={()=>setReload(n=>n+1)}>Vernieuwen</Button></div>
 {error?<p role="alert" className="text-sm text-muted-foreground">Status niet beschikbaar. Open Bito Connect om opnieuw te proberen.</p>:w?<dl className="grid gap-3 sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">Publicatiestatus</dt><dd className="font-medium">{w.concept?publicationLabels[w.concept.status]:'Nog geen concept'}</dd></div><div><dt className="text-xs text-muted-foreground">Verkopersmandaat</dt><dd className="font-medium">{w.mandaat?mandateLabels[w.mandaat.status]:'Niet geladen'}</dd></div></dl>:<p role="status" className="text-sm text-muted-foreground">Status laden…</p>}
 <ConnectObjectLinks objectId={objectId} search={search}/></div>;
}
