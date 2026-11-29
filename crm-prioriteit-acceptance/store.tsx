import React,{createContext,useContext,useState} from 'react';
import type {Relatie,RelatieContactpersoon} from '@/data/mock-data';
const seedRelaties=[{id:'a',bedrijfsnaam:'Voorbeeld Belegging BV',handelsnamen:[],contactpersoon:'Voorbeeld Persoon'},{id:'b',bedrijfsnaam:'Voorbeeld Ontwikkeling BV',handelsnamen:[],contactpersoon:''}] as Relatie[];
const seedContacten:RelatieContactpersoon[]=[{id:'c1',relatieId:'a',persoonId:'p1',naam:'Voorbeeld Persoon',functie:'Acquisitie',email:'a@example.invalid',isPrimair:true,decisionMaker:false}];
type Store={
 relaties:Relatie[];contactpersonen:RelatieContactpersoon[];pipelineKandidaten:never[];zoekprofielen:never[];
 getRelatieById:(id:string)=>Relatie|undefined;
 getContactpersonenVoorRelatie:(id:string)=>RelatieContactpersoon[];
 addContactpersoon:(c:Omit<RelatieContactpersoon,'id'>)=>Promise<RelatieContactpersoon>;
 updateContactpersoon:(id:string,p:Partial<RelatieContactpersoon>)=>Promise<void>;
 deleteContactpersoon:(id:string)=>Promise<void>;
 updateRelatie:(id:string,p:Partial<Relatie>)=>Promise<void>;
 refresh:()=>Promise<void>;
};
const Ctx=createContext<Store|null>(null);
export function FixtureStore({children}:{children:React.ReactNode}){
 const [relaties,setRelaties]=useState(seedRelaties);
 const [contactpersonen,setContacten]=useState(seedContacten);
 return <Ctx.Provider value={{
  relaties,contactpersonen,pipelineKandidaten:[],zoekprofielen:[],
  getRelatieById:id=>relaties.find(r=>r.id===id),
  getContactpersonenVoorRelatie:id=>contactpersonen.filter(c=>c.relatieId===id),
  addContactpersoon:async c=>{const nieuw={...c,id:crypto.randomUUID()};setContacten(v=>[...v,nieuw]);return nieuw;},
  updateContactpersoon:async(id,p)=>{setContacten(v=>v.map(c=>c.id===id?{...c,...p}:c));},
  deleteContactpersoon:async id=>{setContacten(v=>v.filter(c=>c.id!==id));},
  updateRelatie:async(id,p)=>{setRelaties(v=>v.map(r=>r.id===id?{...r,...p}:r));},
  refresh:async()=>{}
 }}>{children}</Ctx.Provider>;
}
export function useDataStore(){const s=useContext(Ctx);if(!s)throw new Error('Fixture context ontbreekt');return s;}
