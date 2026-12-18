import { useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import { createBitoAiClient } from '@/lib/bitoAi/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import BitoAiWorkspace from './BitoAiWorkspace';
const client=createBitoAiClient({supabaseUrl:import.meta.env.VITE_SUPABASE_URL,publishableKey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY});
type Props={scopeKey:string;title:string;description:string;notice:string;text:string|null;ready:boolean;summary?:ReactNode;buttonLabel?:string};
function Review({title,description,notice,text,ready,summary,buttonLabel,accessToken}:Props&{accessToken:string}){
 const [open,setOpen]=useState(false);
 return <Card className="space-y-3 p-3 sm:p-4">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4"/>{title}</h3><p className="mt-1 text-xs text-muted-foreground">{description}</p></div>
  <Button type="button" size="sm" variant="outline" aria-expanded={open} disabled={!ready||!text} onClick={()=>setOpen(v=>!v)}>{open?'Analyse sluiten':buttonLabel??'Gegevens controleren'}</Button></div>
  {!ready?<p className="text-xs text-muted-foreground" role="status">Brongegevens nog niet bevestigd. AI-analyse is geblokkeerd.</p>:summary}
  {ready&&!text&&<p className="text-xs text-muted-foreground">Geen bruikbare gegevens voor een AI-opdracht.</p>}
  {ready&&text&&open&&<BitoAiWorkspace accessToken={accessToken} client={client} fixedAnalysis={text} analysisTitle={title} analysisDescription="Controleer de gegevens vóór uitvoering." analysisNotice={notice}/>}
 </Card>;
}
export default function BitoAiContextReview(props:Props){
 const {loading,user,isAdmin,session}=useAuth();
 if(!BITO_AI_V1_ENABLED||loading||!isAdmin||!user||!session?.access_token||session.user.id!==user.id)return null;
 return <Review key={JSON.stringify([user.id,props.scopeKey,props.ready,props.text])} {...props} accessToken={session.access_token}/>;
}
