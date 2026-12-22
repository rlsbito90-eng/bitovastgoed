import { useCallback,useEffect,useRef,useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { ReadResult } from '@/lib/dashboard/dashboardV2SourceProof';

type Snapshot = { objects:ReadResult|null; definitions:ReadResult|null; stages:ReadResult|null; fees:ReadResult|null };
const empty: Snapshot={objects:null,definitions:null,stages:null,fees:null};
type State={owner:string|null;loading:boolean;snapshot:Snapshot};

/** Dashboard-only minimal read projection via the existing authenticated RLS
 * client. No extra table, privileged key, write, or fee calculation on pages.
 * Same-response exact counts; each table read is internally coherent but this
 * is not a cross-table DB transaction. A mismatch fails closed. */
export function useDashboardV2Sources(){
  const {user,heeftToegang,loading:authLoading}=useAuth();
  const owner=heeftToegang&&!authLoading?user?.id??null:null;
  const seq=useRef(0);
  const lastStarted=useRef(0);
  const [state,setState]=useState<State>({owner:null,loading:true,snapshot:empty});
  const refresh=useCallback(async()=>{
    const request=++seq.current;
    lastStarted.current=Date.now();
    setState({owner,loading:!!owner,snapshot:empty});
    if(!owner)return;
    const db=supabase as any;
    const safe=async(q:PromiseLike<ReadResult>)=>{try{return await q;}catch{return null;}};
    const [objects,definitions,stages,fees]=await Promise.all([
      safe(db.from('objecten').select('id,is_archived,soft_deleted_at,pipeline_stage_id,parent_object_id,vraagprijs,commercial_pipeline_lane,status,archived_at',{count:'exact'}).is('soft_deleted_at',null).order('id')),
      safe(db.from('pipelines').select('id,entity_type,is_active,is_default',{count:'exact'}).eq('is_active',true).order('id')),
      safe(db.from('pipeline_stages').select('id,pipeline_id,name,sort_order,is_active,is_lost,is_won,slug',{count:'exact'}).eq('is_active',true).order('id')),
      safe(db.from('object_fee_reporting').select('object_id,fee_source,pipeline_fee,realized_fee,realized_at,deal_fee_reference',{count:'exact'}).order('object_id')),
    ]);
    if(request===seq.current)setState({owner,loading:false,snapshot:{objects,definitions,stages,fees}});
  },[owner]);
  useEffect(()=>{
    void refresh();
    const onForeground=()=>{if(owner && document.visibilityState==='visible' && Date.now()-lastStarted.current>60_000)void refresh();};
    window.addEventListener('focus',onForeground);
    document.addEventListener('visibilitychange',onForeground);
    return ()=>{++seq.current;window.removeEventListener('focus',onForeground);document.removeEventListener('visibilitychange',onForeground);};
  },[refresh]);
  if(state.owner!==owner || !owner)return {loading:authLoading||!!owner,snapshot:empty,refresh};
  return {loading:state.loading,snapshot:state.snapshot,refresh};
}
