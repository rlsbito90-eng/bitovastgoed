import { useState } from 'react';
import {useAuth} from '@/hooks/useAuth';
import type {Dispatch,SetStateAction} from 'react';
const memory=new Map<string,unknown>();
let owner:string|null=null;
/** In-memory only: retain filters across dossier/kanban navigation, clear on account change. */
export function usePipelineViewFilter<T>(scope:string,field:string,initial:T):[T,Dispatch<SetStateAction<T>>]{
  const {user}=useAuth();
  const id=user?.id??null;
  if(owner!==id){memory.clear();owner=id;}
  const key=scope+':'+field;
  const [value,setValue]=useState<T>(()=>memory.has(key)?memory.get(key) as T:initial);
  return [value,next=>setValue(prev=>{
    const v=typeof next==='function'?(next as (p:T)=>T)(prev):next;
    if(owner===id&&id)memory.set(key,v);
    return v;
  })];
}
