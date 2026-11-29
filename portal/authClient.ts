import { createClient } from '@supabase/supabase-js';
import type { PortalBrowserConfig } from '../src/lib/portal/portalConfig';

// Explicit build-time projection: only the external authentication configuration.
declare const __BITO_CONNECT_CONFIG__: PortalBrowserConfig | null;
import { maakAanbodClient, type AanbodClient } from './aanbodClient';
import type { AccountStatus } from '../src/lib/portal/accountToegang';

export type Status = { status: AccountStatus; toegang: boolean };
export interface PortalAuth {
  aanbod?: AanbodClient;
  requestLink(email:string, create:boolean):Promise<void>;
  status():Promise<Status|null>;
  signOut():Promise<void>;
  subscribe(callback:()=>void):()=>void;
}
const states: readonly string[] = ['in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken'];

export function maakPortalAuth(): PortalAuth|null {
  const config=__BITO_CONNECT_CONFIG__;
  if(!config) return null;
  const client=createClient(config.authUrl,config.publishableKey,{
    auth:{flowType:'pkce',storageKey:'bito-portal-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
  });
  const aanbod=maakAanbodClient(async()=>{
    const {data,error}=await client.auth.getSession();
    if(error)throw new Error('Sessie niet beschikbaar');
    return data.session?.access_token??null;
  });
  return {
    aanbod,
    async requestLink(email,create) {
      const {error}=await client.auth.signInWithOtp({
        email,options:{shouldCreateUser:create,emailRedirectTo:window.location.origin+'/'},
      });
      if(error) throw new Error('Link niet aangevraagd');
    },
    async status(){
      const {data,error}=await client.auth.getSession();
      if(error) throw new Error('Sessie niet beschikbaar');
      if(!data.session) return null;
      const response=await fetch('/api/portal/account/status',{
        method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json'},
        cache:'no-store',credentials:'omit',redirect:'error',
      });
      if(!response.ok) throw new Error('Status niet beschikbaar');
      const result:unknown=await response.json();
      if(!result||typeof result!=='object'||!('ok' in result)||result.ok!==true||
        !('status' in result)||typeof result.status!=='string'||!states.includes(result.status)||
        !('toegang' in result)||typeof result.toegang!=='boolean') throw new Error('Ongeldige status');
      return {status:result.status as AccountStatus,toegang:result.status==='goedgekeurd'&&result.toegang};
    },
    async signOut(){const {error}=await client.auth.signOut({scope:'local'});if(error) throw new Error('Uitloggen mislukt');},
    subscribe(callback){
      // No awaited Supabase calls inside its auth event callback.
      const {data}=client.auth.onAuthStateChange(()=>{callback();});
      return ()=>data.subscription.unsubscribe();
    },
  };
}
