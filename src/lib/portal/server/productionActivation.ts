// Production gate: fixed boolean query only. The dedicated role has no
// table grants, no settings mutation and no access to investor identities.
export const PRODUCTION_ACTIVATION_SQL='select bito_portal_private.runtime_production_activation($1::text) as allowed';
export type ProductionActivationDb={query:(sql:string,values:readonly string[])=>Promise<{rows:readonly unknown[]}>};
export function maakProductionActivationCheck(db:ProductionActivationDb,externalProjectRef:string){
 if(typeof window!=='undefined'||typeof db?.query!=='function'||!/^[a-z0-9]{20}$/.test(externalProjectRef))throw Error('Invalid production activation port');
 const issuer='https://'+externalProjectRef+'.supabase.co/auth/v1';
 // Always read again. Never memoize a positive decision or retry a command.
 return async():Promise<boolean>=>{
  try{
   const {rows}=await db.query(PRODUCTION_ACTIVATION_SQL,[issuer]);
   return rows.length===1&&!!rows[0]&&typeof rows[0]==='object'&&Object.keys(rows[0]).length===1&&'allowed' in rows[0]&&rows[0].allowed===true;
  }catch{return false;}
 };
}
