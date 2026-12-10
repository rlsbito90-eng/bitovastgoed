// Separate synthetic review and exact production-target wiring. The host still
// enforces its own release, session, pilot and database gates.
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

// Not a release approval. Only called by the reviewed hosting composition.
import {APPROVED_PRODUCTION_IDENTITY as identity} from '../../../../portal-server/production-boundary.mjs';
export type RegistrationProofMode=true|'production-candidate';
export function assertProductionProofTarget(config:{crmOrigin:string;portalOrigin:string;crmProjectRef:string;externalProjectRef:string}){
 if(config.crmOrigin!==identity.crmOrigin||config.portalOrigin!==identity.portalOrigin||config.crmProjectRef!==identity.crmProjectRef||config.externalProjectRef!==identity.externalProjectRef)throw Error('Wrong production registration proof target');
}
export function maakOwnRegistrationProofProduction(deps:{externalIssuer:string;receiptDb:FreshHistoryDb;lookup:(issuer:string,subject:string)=>Promise<InboxIdentity|null>}){
 if(deps.externalIssuer!=='https://'+identity.externalProjectRef+'.supabase.co/auth/v1')throw Error('Wrong production proof issuer');
 return {registrationProof:maakOwnPilotProofPort(deps),registrationRefs:maakOwnPilotRefsPort(deps)};
}
export function maakInternalRegistrationProofProduction(deps:{historyDb:FreshHistoryDb}){
 return {registrationProof:maakInternalPilotProofPort(deps),registrationRefs:maakInternalPilotRefsPort(deps)};
}
