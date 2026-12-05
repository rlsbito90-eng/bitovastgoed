import {makeHostedCrmFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';
import {maakSupabaseIdentityVerifier,maakCrmLiveSessionCheck} from '../src/lib/portal/server/identityVerifier';
import {maakStagingApplicantLookup} from '../src/lib/portal/server/applicantDirectory';
import {syntheticLegalPaths,verifySyntheticLegalState} from '../portal-server/synthetic-legal-acceptance.mjs';
import {allowCrmChain,verifyCrmChain} from '../portal-server/synthetic-chain-acceptance.mjs';
import {verifyClosedCrmRead} from '../portal-server/closed-crm-read-acceptance.mjs';
function createAcceptanceVerifier(config:any,dbs:any,scope:{subject:string;externalSubject:string;legal?:boolean;chain?:boolean;readonly?:boolean;review?:{version?:string;hash:string}}){
 const internalIssuer='https://'+config.crm.projectRef+'.supabase.co/auth/v1',externalIssuer='https://'+config.external.projectRef+'.supabase.co/auth/v1';
 const verify=maakSupabaseIdentityVerifier({issuer:internalIssuer,publishableKey:config.crm.publishableKey,sessionActive:maakCrmLiveSessionCheck(dbs.account,internalIssuer)});
 const lookup=maakStagingApplicantLookup({enabled:true,internalIssuer,externalIssuer,externalSecret:config.external.serverSecret});
 return async(token:string,request?:Request)=>{
  const identity=await verify(token);
  if(identity?.subject!==scope.subject||identity.issuer!==internalIssuer||!identity.emailVerified){console.info('CONNECT_ACCEPTANCE','crm','provider-session');return false;}
  const external=await lookup(externalIssuer,scope.externalSubject);
  if(external?.subject!==scope.externalSubject||external.issuer!==externalIssuer||external.emailVerified!==true){console.info('CONNECT_ACCEPTANCE','crm','external-directory');return false;}
  if(scope.readonly===true){
   if(!request||external.email!=='connect-investor-test@example.invalid')return false;
   return await verifyClosedCrmRead(new URL(request.url).pathname,await request.clone().json(),dbs,scope.subject,externalIssuer,scope.externalSubject);
  }
  if(request&&syntheticLegalPaths.includes(new URL(request.url).pathname)){
   const cmd=await request.clone().json(),path=new URL(request.url).pathname;
   const allowed=scope.legal===true&&await verifySyntheticLegalState(path,cmd,dbs.legal,scope.subject,scope.chain===true);
   if(!allowed)console.info('CONNECT_ACCEPTANCE','crm','legal-state',path.split('/').at(-1),['lezen','opslaan','beoordeling_registreren','goedkeuren','historie','vrijgeven','activeren','beoordelen'].includes(cmd.actie)?cmd.actie:'other');
   return allowed;
  }
  if(request&&new URL(request.url).pathname.endsWith('/onboarding-review')){
   if(!scope.review||external.email!=='connect-investor-test@example.invalid')return false;
   const cmd=await request.clone().json();
   const list=await dbs.account.query('select bito_portal_private.runtime_inbox_rows($1::uuid,$2::uuid) as result',[scope.subject,null]);
   const rows=list.rows?.[0]?.result;
   if(list.rows?.length!==1||!Array.isArray(rows)||rows.length!==1)return false;
   const row=rows[0];
   if(row.id!==cmd.accountId||row.issuer!==externalIssuer||row.subject!==scope.externalSubject)return false;
   if(cmd.actie==='goedkeuren'){
    if(row.status!=='in_beoordeling'||row.revision!==0)return false;
    const result=await dbs.account.query('select bito_portal_private.runtime_onboarding_review_read($1::uuid,$2::uuid) as result',[scope.subject,cmd.accountId]);
    const proof=result.rows?.[0]?.result;
    if(result.rows?.length!==1||proof?.accountId!==cmd.accountId||proof.revision!==0||proof.bewijs?.id!==cmd.bewijs||(scope.review.version!==undefined&&proof.bewijs.versie!==scope.review.version)||proof.bewijs.hash!==scope.review.hash||proof.bewijs.actueel!==true)return false;
    if(scope.chain){const a=await dbs.legal.query('select bito_portal_private.runtime_platform_activation_status($1::uuid) as result',[scope.subject]);const s=a.rows?.[0]?.result;if(a.rows?.length!==1||s?.latest?.hash!==scope.review.hash||s.current?.voorwaardenId!==proof.bewijs.versie||s.current?.versie!==1||!s.current?.usable)return false;}
   }
  }
  if(scope.chain&&request){const path=new URL(request.url).pathname,cmd=await request.clone().json();if(allowCrmChain(path,cmd))return external.email==='connect-investor-test@example.invalid'&&await verifyCrmChain(path,cmd,dbs,scope.subject,externalIssuer,scope.externalSubject);}
  return true;
 };
}
export const fetchCrmPreview=makeHostedCrmFetch({env:process.env,inventory:freshStagingPortInventory(),createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition,createAcceptanceVerifier});
