// Synthetic integrated review boundary only. No environment flag or production
// hosting adapter can turn this on. Actual deployment needs separate approval.
import {maakOwnPilotProofPort,maakInternalPilotProofPort} from './pilotRegistrationProofPorts';
import {maakOwnPilotRefsPort,maakInternalPilotRefsPort} from './pilotRegistrationProofRefPorts';
import type {FreshHistoryDb} from './freshHistoryPorts';
import type {InboxIdentity} from './accountInboxService';
export function assertSyntheticProofReviewOrigin(origin:string){
 const u=new URL(origin);
 if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Synthetic registration proof review only');
}
export function maakOwnRegistrationProofReview(deps:{origin:string;externalIssuer:string;receiptDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 assertSyntheticProofReviewOrigin(deps.origin);
 return {registrationProof:maakOwnPilotProofPort(deps),registrationRefs:maakOwnPilotRefsPort(deps)};
}
export function maakInternalRegistrationProofReview(deps:{origin:string;historyDb:FreshHistoryDb}){
 assertSyntheticProofReviewOrigin(deps.origin);
 return {registrationProof:maakInternalPilotProofPort(deps),registrationRefs:maakInternalPilotRefsPort(deps)};
}
