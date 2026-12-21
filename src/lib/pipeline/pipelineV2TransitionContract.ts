export type TransitionCommand={kind:'object'|'candidate';objectId:string;entityId:string;revision:number;fromPhase:string;target:string;reason:string;requestId:string};
export type TransitionResult={kind:'object'|'candidate';object_id:string;entity_id:string;from_phase:string;to_phase:string;revision:number;replayed:boolean};
/** An acknowledgement must match the exact command. Never trust a partial or unrelated result. */
export function requireTransitionResult(command:TransitionCommand,data:unknown):TransitionResult {
 const value=data as Partial<TransitionResult>|null;
 if(!value||value.kind!==command.kind||value.object_id!==command.objectId||value.entity_id!==command.entityId||
    value.from_phase!==command.fromPhase||value.to_phase!==command.target||value.from_phase===value.to_phase||
    typeof value.replayed!=='boolean'||typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<=command.revision){
  throw new Error('Fasewijziging niet verifieerbaar; laad het dossier opnieuw');
 }
 return value as TransitionResult;
}
