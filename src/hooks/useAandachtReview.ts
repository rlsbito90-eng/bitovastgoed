import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { IS_OFFLINE_PREVIEW } from '@/lib/auth/offlinePreview';
import type { AandachtReview } from '@/lib/dashboard/aandachtReview';

export const AANDACHT_REVIEW_ENABLED=import.meta.env.VITE_CRM_AANDACHT_REVIEW_V1==='true'&&!IS_OFFLINE_PREVIEW;
type Row={object_id:string;sleutel:string;mode:AandachtReview['mode'];review_on:string|null;reason:string};
const fromDb=(r:Row):AandachtReview=>({objectId:r.object_id,sleutel:r.sleutel,mode:r.mode,reviewOn:r.review_on,reason:r.reason});
const db=()=> (supabase as any).from('dashboard_aandacht_review');
export function useAandachtReview(){
 const {user,heeftToegang,loading}=useAuth();
 const uid=AANDACHT_REVIEW_ENABLED&&!loading&&heeftToegang?user?.id??null:null;
 const current=useRef(uid);current.current=uid;
 const sequence=useRef(0);
 const [state,setState]=useState<{uid:string|null;status:'laden'|'klaar'|'fout';rows:AandachtReview[]}>({uid:null,status:'laden',rows:[]});
 const reload=useCallback(async()=>{
  if(!uid)return;
  const n=++sequence.current;
  try{
   const {data,error}=await db().select('object_id,sleutel,mode,review_on,reason').eq('user_id',uid).limit(1000);
   if(error||!data||data.length>=1000)throw Error('Onvolledige beoordeling');
   if(current.current===uid&&n===sequence.current)setState({uid,status:'klaar',rows:data.map(fromDb)});
  }catch{if(current.current===uid&&n===sequence.current)setState({uid,status:'fout',rows:[]});}
 },[uid]);
 useEffect(()=>{setState({uid,status:'laden',rows:[]});void reload();window.addEventListener('focus',reload);return()=>{sequence.current++;window.removeEventListener('focus',reload);};},[uid,reload]);
 const save=async(review:AandachtReview)=>{
   if(!uid||current.current!==uid||state.uid!==uid||state.status!=='klaar')throw Error('Beoordeling niet beschikbaar');
   const n=++sequence.current;
   try{
    const {data,error}=await db().upsert({user_id:uid,object_id:review.objectId,sleutel:review.sleutel,mode:review.mode,review_on:review.reviewOn,reason:review.reason},{onConflict:'user_id,object_id'}).select('object_id,sleutel,mode,review_on,reason').single();
    if(error||!data||current.current!==uid||n!==sequence.current||JSON.stringify(fromDb(data))!==JSON.stringify(review))throw Error('Opslag niet bevestigd');
    setState(prev=>prev.uid===uid?{...prev,rows:[...prev.rows.filter(r=>r.objectId!==review.objectId),fromDb(data)]}:prev);
   }catch(e){if(current.current===uid)await reload();throw e;}
 };
 const ready=!!uid&&state.uid===uid&&state.status==='klaar';
 return {enabled:!!uid,ready,error:!!uid&&state.uid===uid&&state.status==='fout',rows:ready?state.rows:[],save,reload};
}
