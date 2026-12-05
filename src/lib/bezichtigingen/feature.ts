import {IS_OFFLINE_PREVIEW} from '@/lib/auth/offlinePreview';
// Default off. Enable only after the target schema is deployed and verified.
export const BEZICHTIGINGEN_V1_ENABLED=import.meta.env.VITE_CRM_BEZICHTIGINGEN_V1==='true'&&!IS_OFFLINE_PREVIEW;
export function bezichtigingenHref(scope?:{object?:string;relatie?:string;kandidaat?:string;bezoek?:string}){
 const params=new URLSearchParams();
 for(const [key,value] of Object.entries(scope??{}))if(value)params.set(key,value);
 return '/bezichtigingen'+(params.size?'?'+params.toString():'');
}
