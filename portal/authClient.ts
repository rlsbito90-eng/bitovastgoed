import {maakSellerLegalClient} from './sellerLegalContract';
import {downloadOwnRegistrationProof} from './pilotRegistrationProofDownload';
import {maakPilotOnboardingClient,type PilotLegalDocuments,type PilotOnboardingCommand,type PilotOnboardingResponse} from './pilotLegalContract';
import {maakSellerAccessRequestClient,maakSellerDashboardClient,maakSellerPhotoClient} from './sellerDashboardClient';
import {maakSellerIntakeClient} from './sellerIntakeContract';
import {maakSellerIntakeFileClient} from './sellerIntakeFileContract';
import {maakSellerConversationClient} from './sellerConversationContract';
import { createClient } from '@supabase/supabase-js';
import type { PortalBrowserConfig } from '../src/lib/portal/portalConfig';

// Explicit build-time projection: only the external authentication configuration.
declare const __BITO_CONNECT_CONFIG__: PortalBrowserConfig | null;
import { maakAanbodClient, type AanbodClient } from './aanbodClient';
import {maakVersionedTermsClient,platformPdfCommand,type PlatformTermsCommand,type PlatformTermsResponse,type ObjectTermsCommand,type ObjectTermsResponse} from './versionedTermsContract';
import {maakOwnReceiptClient,downloadAgreementPdf,ownReceiptDownload,type ReceiptPage} from './receiptContract';
import {maakOnboardingClient,type OnboardingCommand,type OnboardingResponse} from './onboardingContract';
import {maakPreferenceClient,type PreferenceCommand,type PreferenceState} from './preferenceContract';
import type { AccountStatus } from '../src/lib/portal/accountToegang';

export type Status = { status: AccountStatus; toegang: boolean };
export interface SellerWorkspaceAuth {
  legal?:ReturnType<typeof maakSellerLegalClient>;
  sessionKey():Promise<string|null>;
  subscribeIdentity(callback:(key:string|null)=>void):()=>void;
  requestAccess:ReturnType<typeof maakSellerAccessRequestClient>;
  dashboard:ReturnType<typeof maakSellerDashboardClient>;
  photo:ReturnType<typeof maakSellerPhotoClient>;
  intake:ReturnType<typeof maakSellerIntakeClient>;
  documentsPaused?:true;
  files:ReturnType<typeof maakSellerIntakeFileClient>;
  conversation:ReturnType<typeof maakSellerConversationClient>;
}
export interface PortalAuth {
  regularRegistration?:true;
  seller?:SellerWorkspaceAuth;
  aanbod?: AanbodClient;
  pilotLegal?: {documents:PilotLegalDocuments;request:(c:PilotOnboardingCommand)=>Promise<PilotOnboardingResponse>};
  preferences?:(cmd:PreferenceCommand,signal?:AbortSignal)=>Promise<PreferenceState>;
  onboarding?:{request:(c:OnboardingCommand)=>Promise<OnboardingResponse>;download:(versie:string,hash:string)=>Promise<void>};
  agreements?: {platform:(cmd:PlatformTermsCommand)=>Promise<PlatformTermsResponse>;object:(cmd:ObjectTermsCommand)=>Promise<ObjectTermsResponse>;receipts:(cursor:string|null)=>Promise<ReceiptPage>;download:(proof:string)=>Promise<void>;downloadRegistration?:(proof:string)=>Promise<void>;downloadPlatform:(versie:string,hash:string)=>Promise<void>};
  requestLink(email:string, create:boolean, workspace?:'seller'):Promise<void>;
  status():Promise<Status|null>;
  signOut():Promise<void>;
  subscribe(callback:()=>void):()=>void;
}
const states: readonly string[] = ['in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken'];

export function maakPortalAuth(): PortalAuth|null {
  const config=__BITO_CONNECT_CONFIG__;
  if(!config||config.canonicalOrigin&&window.location.origin!==config.canonicalOrigin) return null;
  const client=createClient(config.authUrl,config.publishableKey,{
    auth:{flowType:'pkce',storageKey:'bito-portal-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
  });
  const token=async()=>{
    const {data,error}=await client.auth.getSession();
    if(error)throw new Error('Sessie niet beschikbaar');
    return data.session?.access_token??null;
  };
  const aanbod=maakAanbodClient(token);
  const terms=maakVersionedTermsClient(token);
  return {
    aanbod,
    ...(config.regularRegistration?{regularRegistration:true as const}:{}),
    ...(config.sellerWorkspace?{seller:{
      async sessionKey(){const {data,error}=await client.auth.getSession();if(error)throw Error('Sessie niet beschikbaar');return data.session?.user.id??null;},
      subscribeIdentity(callback){const {data}=client.auth.onAuthStateChange((_event,session)=>callback(session?.user.id??null));return ()=>data.subscription.unsubscribe();},
      ...(config.pilotLegal?{legal:maakSellerLegalClient(token,config.pilotLegal)}:{}),
      requestAccess:maakSellerAccessRequestClient(token),dashboard:maakSellerDashboardClient(token),photo:maakSellerPhotoClient(token),
      ...(config.sellerDocumentsPaused?{documentsPaused:true as const}:{}),
      intake:maakSellerIntakeClient(token),files:maakSellerIntakeFileClient(token),conversation:maakSellerConversationClient(token)
    }}:{}),
    ...(config.pilotLegal?{pilotLegal:{documents:config.pilotLegal,request:maakPilotOnboardingClient(token,config.pilotLegal)}}:{}),
    ...(config.emailPreferences?{preferences:maakPreferenceClient(token)}:{}),
    ...(config.versionedTerms&&config.onboardingNda?{onboarding:{request:maakOnboardingClient(token),download:async(versie:string,hash:string)=>{const t=await token();if(!t)throw Error('Geen sessie');await downloadAgreementPdf(t,'/api/portal/akkoorden/registratie-pdf',platformPdfCommand.parse({versie,hash}),'geheimhoudingsovereenkomst.pdf');}}}:{}),
    ...(config.versionedTerms?{agreements:{platform:terms.platform,object:terms.object,downloadPlatform:async(versie:string,hash:string)=>{const t=await token();if(!t)throw Error('Geen sessie');await downloadAgreementPdf(t,'/api/portal/akkoorden/platform-pdf',platformPdfCommand.parse({versie,hash}),'geheimhoudingsovereenkomst.pdf');},receipts:maakOwnReceiptClient(token),...(config.pilotLegal?{downloadRegistration:async(proof:string)=>{const t=await token();if(!t)throw Error('Geen sessie');await downloadOwnRegistrationProof(t,proof);}}:{}),download:async(proof:string)=>{const t=await token();if(!t)throw Error('Geen sessie');const cmd=ownReceiptDownload.parse({bewijs:proof});await downloadAgreementPdf(t,'/api/portal/akkoorden/bewijs-pdf',cmd,'akkoordbewijs-'+proof+'.pdf');}}}:{}),
    async requestLink(email,create,workspace) {
      if(workspace==='seller'&&!config.sellerWorkspace)throw Error('Verkopersomgeving niet beschikbaar');
      const {error}=await client.auth.signInWithOtp({
        email,options:{shouldCreateUser:config.pilotLegal&&!config.regularRegistration?false:create,emailRedirectTo:window.location.origin+(workspace==='seller'?'/?omgeving=verkoper':'/')},
      });
      if(error) throw new Error('Link niet aangevraagd');
    },
    async status(){
      const {data,error}=await client.auth.getSession();
      if(error) throw new Error('Sessie niet beschikbaar');
      if(!data.session) return null;
      const response=await fetch('/api/portal/account/status',{
        method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,Accept:'application/json'},
        cache:'no-store',credentials:'same-origin',redirect:'error',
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
