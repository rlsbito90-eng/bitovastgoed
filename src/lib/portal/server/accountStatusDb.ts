import type { AccountStatus, PortalIdentityConfig, VerifiedPortalIdentity } from '../accountToegang';

/** Server-only query interface for a PostgreSQL client using a dedicated
 * registration credential. Do not use a browser, service_role or admin client.
 * SQL is static; identity values are bound parameters. */
export interface RegistrationQuery {
  query(sql: string, values: readonly string[]): Promise<{ rows: readonly unknown[] }>;
}
type StatusResult = { ok:true; status:AccountStatus; toegang:boolean } | {ok:false;reden:'geen_toegang'|'niet_beschikbaar'};
const states: readonly string[] = ['in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken'];
export const ACCOUNT_STATUS_SQL = 'select status,toegang from bito_portal_private.runtime_account_status($1::text,$2::text)';
export function maakDatabaseAccountStatus(deps:{
  db:RegistrationQuery;
  leesConfig:()=>Promise<PortalIdentityConfig>;
  verifieerPortalToken:(token:string)=>Promise<VerifiedPortalIdentity|null>;
  controleerActueleToegang?:(identity:VerifiedPortalIdentity)=>Promise<boolean>;
}){
 return async function registreerOfLeesStatus(token:string):Promise<StatusResult>{
  try{
   const config=await deps.leesConfig();
   if(!config.enabled||!config.portalIssuer||!config.crmIssuer||config.portalIssuer===config.crmIssuer)
    return {ok:false,reden:'niet_beschikbaar'};
   if(!token)return {ok:false,reden:'geen_toegang'};
   const identity=await deps.verifieerPortalToken(token);
   if(!identity||identity.issuer!==config.portalIssuer||!identity.subject||identity.subject.length>255||identity.emailVerified!==true)
    return {ok:false,reden:'geen_toegang'};
   const result=await deps.db.query(ACCOUNT_STATUS_SQL,[identity.issuer,identity.subject]);
   const row=result.rows[0];
   if(result.rows.length!==1||!row||typeof row!=='object'||!('status' in row)||typeof row.status!=='string'||!states.includes(row.status)||
      !('toegang' in row)||typeof row.toegang!=='boolean')return {ok:false,reden:'niet_beschikbaar'};
   const toegang=row.status==='goedgekeurd'&&row.toegang===true&&(!deps.controleerActueleToegang||await deps.controleerActueleToegang(identity)===true);
   return {ok:true,status:row.status as AccountStatus,toegang};
  }catch{return {ok:false,reden:'niet_beschikbaar'};}
 };
}
