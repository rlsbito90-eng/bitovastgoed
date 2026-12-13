// Isolated internal operator profile contract. No production transport.
import {z} from 'zod';
import {operatorProfileSchema} from './legalDraftBundlePreview';
export const operatorFields=operatorProfileSchema.omit({revision:true}).strict();
export type OperatorFields=z.infer<typeof operatorFields>;
export type OperatorProfile=z.infer<typeof operatorProfileSchema>;
const rev=z.number().int().min(0).max(2147483645);
export const operatorCommand=z.discriminatedUnion('actie',[
 z.object({actie:z.literal('lezen')}).strict(),
 z.object({actie:z.literal('concept_opslaan'),expectedRevision:rev,fields:operatorFields,bevestigd:z.literal(true)}).strict()
]);
export type OperatorCommand=z.infer<typeof operatorCommand>;
export const operatorWorkspace=z.object({status:z.literal('concept_only'),profile:operatorProfileSchema.nullable()}).strict();
export type OperatorWorkspace=z.infer<typeof operatorWorkspace>;
export type OperatorPort=(command:OperatorCommand,signal:AbortSignal)=>Promise<unknown>;
export function validateOperatorResult(rawCommand:unknown,rawResult:unknown){
 const c=operatorCommand.parse(rawCommand),r=operatorWorkspace.parse(rawResult);
 if(c.actie==='concept_opslaan'){
  if(!r.profile||r.profile.revision!==c.expectedRevision+1)throw Error('operator_revision_not_confirmed');
  const {revision,...fields}=r.profile;
  if(Object.keys(c.fields).some(k=>fields[k as keyof OperatorFields]!==c.fields[k as keyof OperatorFields]))throw Error('operator_fields_not_confirmed');
 }
 return r;
}
/** Explicit save, independently read back. Never retries an uncertain write. */
export async function saveOperatorConcept(port:OperatorPort,expectedRevision:number,fields:unknown,signal:AbortSignal){
 const check=()=>{if(signal.aborted)throw Error('operator_cancelled');};check();
 const cmd=operatorCommand.parse({actie:'concept_opslaan',expectedRevision,fields,bevestigd:true});
 const saved=validateOperatorResult(cmd,await port(cmd,signal));check();
 const read=operatorCommand.parse({actie:'lezen'});
 const current=validateOperatorResult(read,await port(read,signal));check();
 if(JSON.stringify(saved)!==JSON.stringify(current))throw Error('operator_readback_mismatch');
 return current;
}
