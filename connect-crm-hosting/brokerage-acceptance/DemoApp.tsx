import {useMemo,useState} from 'react';
import {MemoryRouter} from 'react-router-dom';
import {BrokerageReviewProvider} from '@/components/pipeline/BrokerageReviewContext';
import BrokerageObjectPanel from '@/components/pipeline/BrokerageObjectPanel';
import BrokerageLinkedPanel from '@/components/pipeline/BrokerageLinkedPanel';
import {createBrokerageFixture,demo,relations,objects,bids,deals} from './fixture';
export default function DemoApp(){
 const [generation,setGeneration]=useState(0),[tab,setTab]=useState('object');
 const value=useMemo(()=>({client:createBrokerageFixture(),relations,objects,choicesForObject:(id:string)=>id===demo.objectId?{bids,deals}:{bids:[],deals:[]},draftOnly:true}),[generation]);
 return <MemoryRouter><main className="mx-auto max-w-4xl p-4 sm:p-8 space-y-4">
  <header className="border rounded-md p-4 space-y-2"><h1 className="text-xl font-semibold">Bito CRM · Commerciële afspraken</h1><p className="text-sm font-medium">UITSLUITEND FICTIEVE ACCEPTATIE</p><p className="text-sm text-muted-foreground">Geen productiegegevens, geen verbinding met Supabase, geen echte akkoorden. Wijzigingen verdwijnen bij herladen.</p><button className="underline text-sm" onClick={()=>{setGeneration(x=>x+1);setTab('object');}}>Testgegevens herstellen</button></header>
  <nav className="flex flex-wrap gap-2" aria-label="Testdossiers">{[['object','Object'],['bod','Bieding'],['deal','Deal'],['koper','Koper'],['verkoper','Verkoper'],['partner','Partner']].map(([key,label])=><button key={key} type="button" className={'rounded-md border px-3 py-2 text-sm '+(tab===key?'bg-primary text-primary-foreground':'')} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
  <BrokerageReviewProvider key={generation} origin="https://brokerage-acceptance.invalid" value={value}>
   {tab==='object'?<BrokerageObjectPanel objectId={demo.objectId} askingPrice={demo.price}/>:tab==='bod'?<BrokerageLinkedPanel scope="bod" targetId={demo.bid} objectId={demo.objectId}/>:tab==='deal'?<BrokerageLinkedPanel scope="deal" targetId={demo.deal} objectId={demo.objectId}/>:<BrokerageLinkedPanel scope="relatie" targetId={tab==='koper'?demo.buyer:tab==='verkoper'?demo.seller:demo.partner} objectId={null}/>}
  </BrokerageReviewProvider>
 </main></MemoryRouter>;
}
