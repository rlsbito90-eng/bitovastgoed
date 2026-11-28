import { magPropositieZien, type PortalAccount, type PublicatieStatus } from '../publicatieToegang';
import { projecteerBeslotenPropositie, type PublicatieSnapshot } from '../publicatieSnapshot';

export type BeslotenPropositie = ReturnType<typeof projecteerBeslotenPropositie>;
export interface ActuelePublicatie {
  snapshot: PublicatieSnapshot;
  status: PublicatieStatus;
  actueleToestemmingVersie: string | null;
  objectBeschikbaar: boolean;
  relatieMachtigingen: readonly string[];
  accountMachtigingen: readonly string[];
}
export interface AanbodQuery { cursor: string | null; limit: number }
interface Dependencies {
  /** Verify external issuer, email, current account and relation/contact membership.
   * No identities accepted directly from browser input. */
  verifieerAccount(token:string):Promise<PortalAccount|null>;
  /** Server adapter must apply current access filters BEFORE pagination,
   * enforce kill switch and read current account, publication, consent and
   * grants in one consistent database transaction. Return at most limit rows.
   * Defense-in-depth recheck below is not the sole security boundary. */
  leesPagina(account:PortalAccount, query:AanbodQuery):Promise<{rows:ActuelePublicatie[];nextCursor:string|null}>;
  leesDetail(account:PortalAccount, publicatieId:string):Promise<ActuelePublicatie|null>;
}
function projecteer(account:PortalAccount,row:ActuelePublicatie):BeslotenPropositie|null{
  const s=row.snapshot;
  if(!magPropositieZien(account,{
    status:row.status,niveau:s.niveau,
    publicatieToegestaan:Boolean(s.verkoperToestemmingVersie)&&s.verkoperToestemmingVersie===row.actueleToestemmingVersie,
    objectBeschikbaar:row.objectBeschikbaar,
    relatieMachtigingen:row.relatieMachtigingen,accountMachtigingen:row.accountMachtigingen,
  }))return null;
  return projecteerBeslotenPropositie(s);
}
function isActief(account:PortalAccount|null):account is PortalAccount{
  return Boolean(account?.id&&account.relatieId&&account.status==='goedgekeurd'&&account.emailGeverifieerd===true);
}
export function maakAanbodWorkflow(deps:Dependencies){
  return {
    async lijst(token:string,query:AanbodQuery){
      if(!token||!Number.isInteger(query.limit)||query.limit<1||query.limit>50||
        (query.cursor!==null&&(typeof query.cursor!=='string'||query.cursor.length>512)))return {ok:false as const,reden:'ongeldige_aanvraag'};
      const account=await deps.verifieerAccount(token);
      if(!isActief(account))return {ok:false as const,reden:'geen_toegang'};
      const result=await deps.leesPagina(account,query);
      if(result.rows.length>query.limit)throw new Error('Ongeldige adapterrespons');
      const items=result.rows.map(row=>projecteer(account,row)).filter((row):row is BeslotenPropositie=>row!==null);
      return {ok:true as const,items,nextCursor:result.nextCursor};
    },
    async detail(token:string,id:string){
      if(!token||typeof id!=='string'||!id||id.length>128)return {ok:false as const,reden:'niet_gevonden'};
      const account=await deps.verifieerAccount(token);
      if(!isActief(account))return {ok:false as const,reden:'geen_toegang'};
      const row=await deps.leesDetail(account,id);
      const item=row&&row.snapshot.id===id?projecteer(account,row):null;
      return item?{ok:true as const,item}:{ok:false as const,reden:'niet_gevonden'};
    },
  };
}
