import {z} from 'zod';
import {inboxContact,inboxStatus,inboxPage,type InboxCommand} from '../accountInboxClient';
import {normalizedEmail} from './crmPartyMatch';
const id=z.string().uuid();
const rows=z.array(z.object({id,status:inboxStatus,revision:z.number().int().nonnegative(),relatieId:id.nullable(),contactpersoonId:id.nullable(),issuer:z.string().min(1),subject:z.string().min(1),naam:z.string().min(1).max(200)}).strict()).max(21);
export type InboxIdentity={issuer:string;subject:string;emailVerified:boolean;email:string|null};
export function maakAccountInboxService(deps:{externalIssuer:string;rows:(actor:string,cursor:string|null)=>Promise<unknown>;contacts:(actor:string,accountId:string,revision:number,email:string)=>Promise<unknown>;verifyApplicant:(issuer:string,subject:string)=>Promise<InboxIdentity|null>;transition:(actor:string,cmd:Extract<InboxCommand,{actie:'status'}>)=>Promise<unknown>}){
 return async(actor:string,cmd:InboxCommand)=>{
  if(cmd.actie==='status')return deps.transition(actor,cmd);
  const raw=rows.parse(await deps.rows(actor,cmd.cursor));
  if(raw.some((x,i)=>x.issuer!==deps.externalIssuer||(i>0&&raw[i-1].id>=x.id)||(cmd.cursor!==null&&x.id<=cmd.cursor)))throw Error('Invalid internal account page');
  const current=raw.slice(0,20);
  const items=await Promise.all(current.map(async({issuer,subject,...a})=>{
   const identity=await deps.verifyApplicant(issuer,subject);
   const email=identity?.issuer===issuer&&identity.subject===subject&&identity.emailVerified===true?normalizedEmail(identity.email):null;
   const matches=email?z.array(inboxContact).max(11).parse(await deps.contacts(actor,a.id,a.revision,email)):[];
   // More than ten possible matches: do not make a misleading truncated selection.
   const contactOpties=matches.length<=10?matches:[];
   const koppeling=matches.length>1?'meerdere_matches':matches.length===1?'uniek_contact':a.relatieId?'alleen_relatie':'geen_match';
   return {...a,email:email??'',emailGeverifieerd:!!email,koppeling,contactOpties};
  }));
  return inboxPage.parse({items,nextCursor:raw.length>20?current.at(-1)!.id:null});
 };
}
