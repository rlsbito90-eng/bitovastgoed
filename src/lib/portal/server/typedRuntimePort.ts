import {TYPED_RUNTIME_SQL,assertTypedRuntimeQuery,typedRuntimeMode} from '../../../../portal-server/production-typed-runtime-queries.mjs';
import {typedConfigCommand,matchesTypedCommand,typedConfigWorkspace,type TypedConfigCommand,type TypedRuntimeMode} from '../typedObjectConfigReview';
import {publicatieRequestSchema,publicatieWorkspaceSchema,type PublicatieRequest} from '../connectPublicatieClient';
import type {FreshAdminDb} from './freshAdminPorts';
import {templateCommandSchema,documentAdminCommandSchema,templateWorkspaceSchema,documentReleaseSchema,matchesTemplateCommand,type TemplateCommand,type DocumentAdminCommand} from '../agreementTemplateClient';
export function maakTypedRuntimePort(legal:FreshAdminDb,publication:FreshAdminDb){
 if(typeof window!=='undefined'||legal===publication||typeof legal?.query!=='function'||typeof publication?.query!=='function')throw Error('Missing isolated typed runtime ports');
 async function call(kind:'legal'|'publication',statement:string,values:readonly string[]){
  assertTypedRuntimeQuery(kind,statement,values,'durable-v2');
  const {rows}=await (kind==='legal'?legal:publication).query(statement,values);
  if(rows.length!==1||!rows[0]||typeof rows[0]!=='object'||!('result' in rows[0])||Object.keys(rows[0]).length!==1)throw Error('Unconfirmed typed runtime result');
  return rows[0].result;
 }
 return {
  async mode():Promise<TypedRuntimeMode>{
   try{
    assertTypedRuntimeQuery('legal',TYPED_RUNTIME_SQL.legalStatus,[],'durable-v2');
    assertTypedRuntimeQuery('publication',TYPED_RUNTIME_SQL.publicationStatus,[],'durable-v2');
    const [l,p]=await Promise.all([legal.query(TYPED_RUNTIME_SQL.legalStatus,[]),publication.query(TYPED_RUNTIME_SQL.publicationStatus,[])]);
    if(l.rows.length!==1||p.rows.length!==1)return 'geblokkeerd';
    return typedRuntimeMode(l.rows[0],p.rows[0]);
   }catch{return 'geblokkeerd';}
  },
  async documentReview(actor:string,session:string,cmd:TemplateCommand|DocumentAdminCommand){
   if(cmd.actie==='vrijgeven'){
    const c=documentAdminCommandSchema.parse(cmd);
    if(c.actie!=='vrijgeven')throw Error('Explicit release required');
    const result=documentReleaseSchema.parse(await call('legal',TYPED_RUNTIME_SQL.documentReview,[actor,session,JSON.stringify(c)]));
    if(result.key!==c.key||result.snapshotId!==c.snapshotId)throw Error('Document release scope mismatch');return result;
   }
   const c=templateCommandSchema.parse(cmd);
   if(c.actie!=='beoordeling_registreren'&&c.actie!=='goedkeuren')throw Error('Explicit review or approval required');
   const result=templateWorkspaceSchema.parse(await call('legal',TYPED_RUNTIME_SQL.documentReview,[actor,session,JSON.stringify(c)]));
   if(!matchesTemplateCommand(c,result))throw Error('Document review scope mismatch');return result;
  },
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
