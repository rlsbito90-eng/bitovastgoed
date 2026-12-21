import {useCallback,useEffect,useState} from 'react';
import {defaultSettings,PIPELINE_V2_WRITE_ENABLED,readPipelineSettings,type Settings} from '@/lib/pipeline/pipelineV2Repository';
export function usePipelineV2Settings(enabled:boolean) {
 const [settings,setSettings]=useState<Settings|null>(PIPELINE_V2_WRITE_ENABLED?null:defaultSettings);
 const [error,setError]=useState(false);
 const reload=useCallback(async()=>{
  if(!enabled)return;
  try {const result=await readPipelineSettings();setSettings(result);setError(false);}
  catch{setSettings(null);setError(true);}
 },[enabled]);
 useEffect(()=>{void reload()},[reload]);
 return {settings,setSettings,error,reload};
}
