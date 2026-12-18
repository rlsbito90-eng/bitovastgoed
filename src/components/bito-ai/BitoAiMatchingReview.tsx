import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import { createBitoAiClient } from '@/lib/bitoAi/client';
import { buildMatchReview, MAX_MATCH_REVIEW, type MatchReviewCandidate } from '@/lib/bitoAi/matchingContext';
import BitoAiWorkspace from './BitoAiWorkspace';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const sharedClient=createBitoAiClient({
  supabaseUrl:import.meta.env.VITE_SUPABASE_URL,
  publishableKey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});

function ReviewSelection({candidates,portfolio,accessToken}:{
  candidates:readonly MatchReviewCandidate[]; portfolio:boolean; accessToken:string;
}) {
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<string[]>([]);
  const [confirmed,setConfirmed]=useState(false);
  const review=useMemo(()=>buildMatchReview(candidates.filter(c=>selected.includes(c.id)),portfolio),[candidates,selected,portfolio]);
  return <Card className="space-y-3 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4"/> AI-matchanalyse</h3>
        <p className="mt-1 text-xs text-muted-foreground">Beoordeel ontbrekende criteria en commerciële vervolgstappen bij maximaal acht zichtbare kandidaten.</p>
      </div>
      <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={()=>{setOpen(v=>!v);setSelected([]);setConfirmed(false);}}>
        {open?'Analyse sluiten':'Selecteer voor analyse'}
      </Button>
    </div>
    {open&&<>
      <p className="text-xs text-muted-foreground">De bestaande CRM-match en handmatige besluiten blijven leidend. De analyse verandert niets aan de shortlist.</p>
      <fieldset disabled={confirmed} className="space-y-2">
        <legend className="text-sm font-medium">Kandidaten voor AI-analyse (max. {MAX_MATCH_REVIEW})</legend>
        {candidates.map(c=><label key={c.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border p-2 text-sm">
          <input type="checkbox" checked={selected.includes(c.id)} onChange={e=>{
            setSelected(prev=>e.target.checked?[...prev,c.id]:prev.filter(id=>id!==c.id));
          }} className="h-4 w-4 shrink-0 accent-accent"/>
          <span className="min-w-0 break-words">{c.label}</span>
        </label>)}
      </fieldset>
      {!confirmed&&<Button type="button" variant="outline" size="sm" disabled={!review}
        onClick={()=>setConfirmed(true)}>Gegevens controleren ({selected.length})</Button>}
      {confirmed&&review&&<>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs font-semibold">Kandidaatcodes — alleen zichtbaar in CRM</p>
          <ul className="mt-2 space-y-1 text-sm">
            {review.labels.map(item=><li key={item.id} className="break-words"><span className="font-medium">{item.code}</span> — {item.label}</li>)}
          </ul>
        </div>
        <BitoAiWorkspace key={review.text} accessToken={accessToken} client={sharedClient} fixedAnalysis={review.text}/>
      </>}
    </>}
  </Card>;
}

export default function BitoAiMatchingReview({candidates,portfolio,objectKey}:{
  candidates:readonly MatchReviewCandidate[]; portfolio:boolean; objectKey:string;
}) {
  const {loading,user,isAdmin,session}=useAuth();
  if(!BITO_AI_V1_ENABLED||loading||!isAdmin||!user||!session?.access_token||session.user.id!==user.id||!candidates.length)return null;
  // A filter/dossier/identity or evidence change invalidates the snapshot and
  // remounts the workspace. A late prior result cannot appear under other names.
  const snapshot=candidates.slice(0,MAX_MATCH_REVIEW);
  const projection=buildMatchReview(snapshot,portfolio);
  if(!projection)return null;
  const key=JSON.stringify([user.id,objectKey,projection.text,projection.labels]);
  return <ReviewSelection key={key} candidates={snapshot} portfolio={portfolio} accessToken={session.access_token}/>;
}
