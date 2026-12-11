// @vitest-environment jsdom
import {describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>{throw Error('Disabled boundary must not read auth');}}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>{throw Error('Disabled boundary must not load dossiers');}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:()=>{throw Error('No database request');}}}));
import BrokerageCrmBoundary,{BROKERAGE_CRM_UI_APPROVED,isBrokerageCandidateUiAllowed} from './BrokerageCrmBoundary';
describe('commercial CRM UI gate',()=>{
 it('is closed without touching session or datastore',()=>{
  expect(BROKERAGE_CRM_UI_APPROVED).toBe(false);
  render(<BrokerageCrmBoundary><span>Bestaand CRM</span></BrokerageCrmBoundary>);
  expect(screen.getByText('Bestaand CRM')).toBeVisible();
 });
 it('requires exact production origin, admin, session and loaded state',()=>{
  const a={approved:true,origin:'https://bitovastgoed.vercel.app',offline:false,admin:true,hasSession:true,loading:false};
  expect(isBrokerageCandidateUiAllowed(a)).toBe(true);
  for(const p of [{approved:false},{origin:'https://preview.invalid'},{offline:true},{admin:false},{hasSession:false},{loading:true}])expect(isBrokerageCandidateUiAllowed({...a,...p})).toBe(false);
 });
});
