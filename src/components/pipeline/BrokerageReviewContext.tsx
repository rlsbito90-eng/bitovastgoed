import {createContext,useContext,type ReactNode} from 'react';
import type {BrokerageClient} from '@/lib/portal/brokerageRegisterContract';
import type {BrokerageChoice} from './BrokerageRegister';
type ReviewContext={client:BrokerageClient;relations:readonly BrokerageChoice[];objects:readonly BrokerageChoice[];choicesForObject:(id:string)=>{bids:readonly BrokerageChoice[];deals:readonly BrokerageChoice[]}};
const Context=createContext<ReviewContext|null>(null);
/** Explicit test injection only; no root production provider mounted. */
export function BrokerageReviewProvider({origin,value,children}:{origin:string;value:ReviewContext;children:ReactNode}){
 const u=new URL(origin);if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useBrokerageReview=()=>useContext(Context);
