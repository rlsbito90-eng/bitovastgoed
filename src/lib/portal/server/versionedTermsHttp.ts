import {addRegistrationProofRefs} from './pilotRegistrationProofRefs';
import {ownRegistrationProofDownload} from '../../../../portal/pilotRegistrationProofDownload';
import {platformPdfCommand,platformTermsCommand,objectTermsCommand,platformTermsResponse,objectTermsResponse,matchesPlatformTerms,matchesObjectTerms,type PlatformTermsCommand,type ObjectTermsCommand} from '../../../../portal/versionedTermsContract';
import {ownReceiptCommand,ownReceiptDownload,receiptRows,paginateReceipts} from '../../../../portal/receiptContract';
import {agreementPdfResponse,renderAgreementReceipt,renderPlatformNdaPreview} from './agreementPdf';
import {onboardingCommand,onboardingResponse,matchesOnboarding,type OnboardingCommand} from '../../../../portal/onboardingContract';
import type {VerifiedPortalIdentity} from '../accountToegang';
type Deps={
 // Optional review-only extension. Production composition does not supply it.
 registrationProof?:(identity:VerifiedPortalIdentity,proof:string)=>Promise<Response>;
 registrationRefs?:(identity:VerifiedPortalIdentity,registration:string)=>Promise<unknown>;
 onboarding?:(identity:VerifiedPortalIdentity,command:OnboardingCommand)=>Promise<unknown>;
 receipts?:(identity:VerifiedPortalIdentity,cursor:string|null,proof?:string)=>Promise<unknown>;
 origin:string;externalIssuer:string;internalIssuer:string;
 verify:(token:string)=>Promise<VerifiedPortalIdentity|null>;
 allowRequest:(request:Request)=>Promise<boolean>;
 platform:(identity:VerifiedPortalIdentity,command:PlatformTermsCommand)=>Promise<unknown>;
 object:(identity:VerifiedPortalIdentity,command:ObjectTermsCommand)=>Promise<unknown>;
};
const issuer=/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1$/;
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'
}});
const fail=(status:number)=>json(status,{ok:false});
async function readBody(r:Request,maxBytes=2048){
 if(r.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'||!r.body)throw Error('body');
 const reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxBytes){await reader.cancel();throw Error('body');}s+=decoder.decode(value,{stream:true});}
 return JSON.parse(s+decoder.decode());}finally{reader.releaseLock();}
}
export function maakVersionedTermsHttp(deps:Deps){
 if(!issuer.test(deps.externalIssuer)||!issuer.test(deps.internalIssuer)||deps.externalIssuer===deps.internalIssuer||
 new URL(deps.origin).origin!==deps.origin||!deps.origin.startsWith('https://'))throw Error('Invalid configuration');
 return async(r:Request)=>{
  try{
   const u=new URL(r.url);const onboarding=u.pathname==='/api/portal/akkoorden/registratie';const onboardingPdf=u.pathname==='/api/portal/akkoorden/registratie-pdf';const platform=u.pathname==='/api/portal/akkoorden/platform';const history=u.pathname==='/api/portal/akkoorden/historie';const download=u.pathname==='/api/portal/akkoorden/bewijs-pdf';const ndaPdf=u.pathname==='/api/portal/akkoorden/platform-pdf';
   if(u.origin!==deps.origin||u.search||(!onboarding&&!onboardingPdf&&!platform&&!history&&!download&&!ndaPdf&&u.pathname!=='/api/portal/akkoorden/object'))return fail(404);
   if(r.method!=='POST')return fail(405);
   if(r.headers.get('Origin')!==deps.origin)return fail(403);
   const token=(r.headers.get('Authorization')??'').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
   if(!token)return fail(401);
   if(!await deps.allowRequest(r))return fail(429);
   const identity=await deps.verify(token);
   if(!identity||identity.issuer!==deps.externalIssuer||identity.emailVerified!==true||!identity.subject)return fail(401);
   let body:unknown;try{body=await readBody(r,onboarding?8192:2048);}catch{return fail(400);}
   if(onboarding){if(!deps.onboarding)return fail(503);const cmd=onboardingCommand.safeParse(body);if(!cmd.success)return fail(400);const result=onboardingResponse.parse(await deps.onboarding(identity,cmd.data));return matchesOnboarding(cmd.data,result)?json(200,result):fail(503);}
   if(onboardingPdf){if(!deps.onboarding)return fail(503);const cmd=platformPdfCommand.safeParse(body);if(!cmd.success)return fail(400);const result=onboardingResponse.parse(await deps.onboarding(identity,{actie:'lezen'}));if(result.versie!==cmd.data.versie||result.hash!==cmd.data.hash)return fail(409);return agreementPdfResponse(await renderPlatformNdaPreview({status:'akkoord_verplicht',versie:result.versie,nummer:result.nummer,hash:result.hash,tekst:result.tekst,geldigTot:result.geldigTot,bewijs:null,datum:null}),'geheimhoudingsovereenkomst-versie-'+result.nummer+'.pdf');}
   if(ndaPdf){const cmd=platformPdfCommand.safeParse(body);if(!cmd.success)return fail(400);const result=platformTermsResponse.parse(await deps.platform(identity,{actie:'lezen'}));if(result.versie!==cmd.data.versie||result.hash!==cmd.data.hash)return fail(409);return agreementPdfResponse(await renderPlatformNdaPreview(result),'geheimhoudingsovereenkomst-versie-'+result.nummer+'.pdf');}
   if(download){const registration=ownRegistrationProofDownload.safeParse(body);if(registration.success){if(!deps.registrationProof)return fail(503);return await deps.registrationProof(identity,registration.data.bewijs);}if(!deps.receipts)return fail(503);const c=ownReceiptDownload.safeParse(body);if(!c.success)return fail(400);const rows=receiptRows.parse(await deps.receipts(identity,null,c.data.bewijs));if(rows.length!==1||rows[0].bewijs!==c.data.bewijs)return fail(404);return agreementPdfResponse(await renderAgreementReceipt(rows[0]),'akkoordbewijs-'+rows[0].bewijs+'.pdf');}
   if(history){if(!deps.receipts)return fail(503);const c=ownReceiptCommand.safeParse(body);if(!c.success)return fail(400);const page=paginateReceipts(await deps.receipts(identity,c.data.cursor));return json(200,deps.registrationProof&&deps.registrationRefs?await addRegistrationProofRefs(page,id=>deps.registrationRefs!(identity,id)):page);}
   if(platform){
    const c=platformTermsCommand.safeParse(body);if(!c.success)return fail(400);
    const result=platformTermsResponse.parse(await deps.platform(identity,c.data));
    return matchesPlatformTerms(c.data,result)?json(200,result):fail(503);
   }
   const c=objectTermsCommand.safeParse(body);if(!c.success)return fail(400);
   const result=objectTermsResponse.parse(await deps.object(identity,c.data));
   return matchesObjectTerms(c.data,result)?json(200,result):fail(503);
  }catch(e){
   const error=e as {code?:string;message?:string};
   if(error.code==='42501')return fail(404);
   if(['terms_not_available','terms_revision_conflict','evidence_review_required','onboarding_party_conflict','platform_nda_required','object_nda_required'].includes(error.message??''))return fail(409);
   return fail(503);
  }
 };
}
