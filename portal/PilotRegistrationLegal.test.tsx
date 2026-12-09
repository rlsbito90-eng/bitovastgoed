// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import RegistrationNda from './RegistrationNda';
import PilotLegalDocuments from './PilotLegalDocuments';
import {legalDocumentReferences,matchesPilotOnboarding,pilotOnboardingResponse,type PilotOnboardingCommand,type PilotOnboardingResponse,type PilotLegalDocuments as Documents} from './pilotLegalContract';
import type {OnboardingResponse} from './onboardingContract';
import {leesPortalBrowserConfig} from '../src/lib/portal/portalConfig';
const uid=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const documents:Documents={terms:{releaseId:uid(1),hash:'a'.repeat(64),version:1,title:'Gebruiksvoorwaarden',text:'Fictieve gebruiksvoorwaarden'},privacy:{releaseId:uid(2),hash:'b'.repeat(64),version:1,title:'Privacyverklaring',text:'Fictieve privacy-informatie'}};
const nda:OnboardingResponse={status:'akkoord_verplicht',accountRevision:0,versie:uid(3),nummer:1,hash:'c'.repeat(64),tekst:'Fictieve NDA',geldigTot:null,bewijs:null,datum:null,partij:null,toegang:false};
const party={naam:'Fictief BV',adres:'Teststraat 1',land:'Nederland',registratienummer:'12345678',vertegenwoordiger:'Testpersoon'};
const date='2026-12-09T12:00:00Z';
const proof={...legalDocumentReferences(documents),bewijs:uid(5),ndaBewijs:uid(4),datum:date,termsAccepted:true as const};
afterEach(cleanup);
describe('pilot registration legal presentation and proof',()=>{
 it('shows both complete documents before email without requiring privacy consent',()=>{
  render(<PilotLegalDocuments documents={documents}/>);
  expect(screen.getByText('Fictieve gebruiksvoorwaarden')).toBeTruthy();expect(screen.getByText('Fictieve privacy-informatie')).toBeTruthy();expect(screen.queryByRole('checkbox')).toBeNull();
 });
 it('requires separate terms acceptance and a matching durable server response',async()=>{
  const legacy=vi.fn(async()=>nda);
  const request=vi.fn(async(c:PilotOnboardingCommand):Promise<PilotOnboardingResponse>=>{
   if(c.actie==='lezen')return {nda,legal:null};
   if(c.nda.actie!=='bevestigen')throw Error('bad command');
   return {nda:{...nda,status:'registratieakkoord',bewijs:uid(4),datum:date,partij:c.nda.partij},legal:proof};
  });
  render(<RegistrationNda request={legacy} download={vi.fn(async()=>{})} pilotLegal={{documents,request}}/>);
  await screen.findByText('Fictieve NDA');
  Object.values(party).forEach((value,i)=>fireEvent.change(screen.getAllByRole('textbox')[i],{target:{value}}));
  fireEvent.click(screen.getByRole('checkbox',{name:/Ik verklaar bevoegd/}));
  fireEvent.click(screen.getByRole('checkbox',{name:/Ik heb de volledige geheimhoudingsovereenkomst/}));
  const button=screen.getByRole('button',{name:'Registratieakkoord bevestigen'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox',{name:/Ik heb de gebruiksvoorwaarden/}));expect(button.disabled).toBe(false);
  fireEvent.click(button);await screen.findByText('Bewijs gebruiksvoorwaarden: '+uid(5));
  expect(legacy).not.toHaveBeenCalled();expect(request).toHaveBeenLastCalledWith({actie:'bevestigen',nda:{actie:'bevestigen',versie:nda.versie,hash:nda.hash,accountRevision:0,partij:party,bevoegd:true,akkoord:true},legal:{...legalDocumentReferences(documents),termsAccepted:true}});
 });
 it('rejects missing evidence and another release',()=>{
  const accepted={...nda,status:'registratieakkoord' as const,bewijs:uid(4),datum:date,partij:party};
  expect(pilotOnboardingResponse.safeParse({nda:accepted,legal:null}).success).toBe(false);
  expect(matchesPilotOnboarding({actie:'lezen'},{nda:accepted,legal:{...proof,privacy:{releaseId:uid(9),hash:documents.privacy.hash}}},documents)).toBe(false);
 });
 it('requires complete legal config before enabling pilot and does not project extra fields',()=>{
  const env={VITE_PORTAL_ENABLED:'true',VITE_PORTAL_AUTH_URL:'https://abcdefghijklmnopqrst.supabase.co',VITE_PORTAL_CRM_AUTH_URL:'https://zyxwvutsrqponmlkjihg.supabase.co',VITE_PORTAL_AUTH_PUBLISHABLE_KEY:'sb_publishable_test',VITE_CONNECT_VERSIONED_TERMS_ENABLED:'true',VITE_CONNECT_ONBOARDING_NDA_ENABLED:'true',VITE_CONNECT_PILOT_LEGAL_ENABLED:'true'};
  expect(leesPortalBrowserConfig(env)).toBeNull();
  expect(leesPortalBrowserConfig({...env,VITE_CONNECT_PILOT_LEGAL_DOCUMENTS:JSON.stringify(documents)})?.pilotLegal).toEqual(documents);
  expect(leesPortalBrowserConfig({...env,VITE_CONNECT_PILOT_LEGAL_DOCUMENTS:JSON.stringify({...documents,secret:'never'})})).toBeNull();
 });
});
