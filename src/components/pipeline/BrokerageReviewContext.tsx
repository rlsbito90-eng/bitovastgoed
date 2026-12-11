import {createContext,useContext,type ReactNode} from 'react';
import type {BrokerageClient} from '@/lib/portal/brokerageRegisterContract';
import type {BrokerageChoice} from './BrokerageRegister';
export type BrokerageContextValue={client:BrokerageClient;relations:readonly BrokerageChoice[];objects:readonly BrokerageChoice[];choicesForObject:(id:string)=>{bids:readonly BrokerageChoice[];deals:readonly BrokerageChoice[]};draftOnly?:boolean;loadBids?:(objectId:string,signal:AbortSignal)=>Promise<BrokerageChoice[]>};
const Context=createContext<BrokerageContextValue|null>(null);
/** Explicit test injection only; no root production provider mounted. */
export function BrokerageReviewProvider({origin,value,children}:{origin:string;value:BrokerageContextValue;children:ReactNode}){
 const u=new URL(origin);if(u.origin!==origin||u.protocol!=='https:'||!u.hostname.endsWith('.invalid'))throw Error('Alleen synthetische review');
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useBrokerageReview=()=>useContext(Context);

/** Explicit candidate provider; root release gate remains false. */
export function BrokerageCandidateProvider({origin,value,children}:{origin:string;value:BrokerageContextValue|null;children:ReactNode}){
 if(value&&(origin!=='https://bitovastgoed.vercel.app'||value.draftOnly!==true||typeof value.loadBids!=='function'))throw Error('Onjuiste CRM-registerconfiguratie');
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
