// @vitest-environment jsdom
import {render,screen,waitFor,fireEvent,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import ConnectTypedObjectSettingsReview from './ConnectTypedObjectSettingsReview';
import type {TypedConfigWorkspace,TypedConfigCommand} from '@/lib/portal/typedObjectConfigReview';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const w:TypedConfigWorkspace={publicationId:id(1),objectId:id(2),publicationRevision:2,configRevision:0,legalContext:{roleRevision:1,operatorRevision:1,side:'verkoper',buyerReleaseId:null},available:[],config:null};
afterEach(cleanup);
describe('typed editor',()=>{
 it('reuses role from dossier and saves seller-side without buyer fee or manual role selection',async()=>{
  const client=vi.fn(async(c:TypedConfigCommand):Promise<TypedConfigWorkspace>=>c.actie==='opslaan'?{...w,configRevision:1,config:{revision:1,selection:c.selection,sources:[],nda:null,fee:null,current:true,reviewed:false}}:w);
  const onReady=vi.fn();
  render(<ConnectTypedObjectSettingsReview client={client} publicationId={w.publicationId} objectId={w.objectId} publicationRevision={2} disabled={false} onReady={onReady}/>);
  await screen.findByText('Verkopersbemiddeling');
  expect(screen.queryByLabelText('Percentage excl. btw')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Voorwaardenconcept opslaan'}));
  await waitFor(()=>expect(client).toHaveBeenLastCalledWith(expect.objectContaining({actie:'opslaan',selection:expect.objectContaining({side:'verkoper',roleRevision:1,operatorRevision:1,fee:{vereist:false}})}),expect.any(AbortSignal)));
  expect(onReady).toHaveBeenLastCalledWith(null);
 });
});
