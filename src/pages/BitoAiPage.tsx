import { useAuth } from '@/hooks/useAuth';
import { BITO_AI_V1_ENABLED } from '@/lib/bitoAi/feature';
import { createBitoAiClient } from '@/lib/bitoAi/client';
import BitoAiWorkspace from '@/components/bito-ai/BitoAiWorkspace';

const client=createBitoAiClient({
  supabaseUrl:import.meta.env.VITE_SUPABASE_URL,
  publishableKey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});
export default function BitoAiPage() {
  const { user, session, isAdmin, loading }=useAuth();
  if(loading)return <p role="status" className="text-sm text-muted-foreground">Laden…</p>;
  // Additional component-level guard: no calls in offline preview, for
  // employees or without a matching authenticated session.
  if(!BITO_AI_V1_ENABLED||!isAdmin||!user||!session?.access_token||session.user.id!==user.id)
    return <p role="status" className="text-sm text-muted-foreground">Bito AI is niet beschikbaar voor deze sessie.</p>;
  // A user switch unmounts and clears all confidential local editor/result state.
  return <BitoAiWorkspace chat key={user.id} accessToken={session.access_token} client={client}/>;
}
