import {TYPED_RUNTIME_SQL,assertTypedRuntimeQuery} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {typedConfigCommand,matchesTypedCommand,typedConfigWorkspace,type TypedConfigCommand} from '../typedObjectConfigReview';
import {publicatieRequestSchema,publicatieWorkspaceSchema,type PublicatieRequest} from '../connectPublicatieClient';
import type {FreshAdminDb} from './freshAdminPorts';
export function maakTypedRuntimePort(legal:FreshAdminDb,publication:FreshAdminDb){
 if(typeof window!=='undefined'||legal===publication||typeof legal?.query!=='function'||typeof publication?.query!=='function')throw Error('Missing isolated typed runtime ports');
 async function call(kind:'legal'|'publication',statement:string,values:readonly string[]){
  assertTypedRuntimeQuery(kind,statement,values,'durable-v2');
  const {rows}=await (kind==='legal'?legal:publication).query(statement,values);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0])||Object.keys(rows[0]).length!==1)throw Error('Unconfirmed typed runtime result');
  return rows[0].result;
 }
 return {
  async config(actor:string,session:string,cmd:TypedConfigCommand){
   const c=typedConfigCommand.parse(cmd);
   const result=typedConfigWorkspace.parse(await call('legal',TYPED_RUNTIME_SQL.config,[actor,session,JSON.stringify(c)]));
   if(!matchesTypedCommand(c,result))throw Error('Typed configuration scope mismatch');return result;
  },
  async publication(actor:string,session:string,cmd:PublicatieRequest){
   const c=publicatieRequestSchema.parse(cmd);
   const result=publicatieWorkspaceSchema.parse(await call('publication',TYPED_RUNTIME_SQL.publication,[actor,session,c.objectId,JSON.stringify(c)]));
   if(result.objectId!==c.objectId||(result.concept&&result.concept.objectId!==c.objectId))throw Error('Publication scope mismatch');
   if(c.actie!=='lezen'){
    const status=c.actie==='publiceren'?'gepubliceerd':c.actie==='pauzeren'?'gepauzeerd':c.actie==='archiveren'?'gearchiveerd':null;
    if(!status||!result.concept||!('id' in c)||!('expectedRevision' in c)||result.concept.id!==c.id||result.concept.revision!==c.expectedRevision+1||result.concept.status!==status)throw Error('Publication result mismatch');
   }
   return result;
  }
 };
}
