// Closed composition root. The host still needs its reviewed, restricted DB connection
// and explicit runtime approval. It is not registered under /api and defaults off.
import {createTransactionHandler} from './handler.mjs';
import {createWireRepository} from './repository.mjs';
import {createSupabaseSessionVerifier} from './session-verifier.mjs';
export function createClosedTransactionServer({enabled=false,query,createClient,projectRef,supabaseUrl,publishableKey}={}){
 if(!enabled)return createTransactionHandler();
 if(typeof query!=='function')throw new Error('Missing reviewed transaction DB connection');
 const repository=createWireRepository(query);
 const verifySession=createSupabaseSessionVerifier({projectRef,supabaseUrl,publishableKey,createClient,sessionPresent:(actor,session)=>repository.sessionPresent(actor,session)});
 return createTransactionHandler({enabled:true,verifySession,repository});
}
