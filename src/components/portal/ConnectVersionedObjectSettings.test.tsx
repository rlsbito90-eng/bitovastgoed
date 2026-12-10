// @vitest-environment jsdom
import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor,within,cleanup} from '@testing-library/react';
import {afterEach} from 'vitest';
import ConnectVersionedObjectSettings from './ConnectVersionedObjectSettings';
import {commercialFeePresets,commercialReviewItems,commercialReviewComplete,suggestedCommercialFeeBp} from '@/lib/portal/commercialReview';
import {newObjectTermsSelection,type ObjectConfigWorkspace,type ObjectConfigCommand} from '@/lib/portal/objectTermsConfigClient';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={publicationId:id(1),objectId:id(2),publicationRevision:3};
const workspace=(reviewed=false):ObjectConfigWorkspace=>({...scope,available:[{key:'buyer_fee_nl',version:1}],config:{revision:7,selection:newObjectTermsSelection(),sources:[{key:'buyer_fee_nl',releaseId:id(3),version:1}],nda:null,fee:'Synthetic reviewed fee text',reviewed}});
afterEach(cleanup);
describe('commercial review guard in versioned object editor',()=>{
 it('distinguishes commercial suggestions, no-fee review and additional NDA',()=>{
  const a=newObjectTermsSelection(),keys=commercialReviewItems(a).map(i=>i.key);
  expect(commercialFeePresets.map(x=>x.bp)).toEqual([50,75,100,150,200]);expect(keys).toContain('entitlement');expect(keys).toContain('due');expect(commercialReviewComplete(a,keys)).toBe(true);
  expect(commercialReviewComplete(a,keys.slice(1))).toBe(false);expect(commercialReviewComplete(a,[...keys,keys[0]])).toBe(false);
  const b={clauses:[{key:'c01' as const}],fee:{vereist:false as const}};
  expect(commercialReviewItems(b).map(i=>i.key)).toEqual(['no_buyer_fee','nda','mandate']);expect(commercialReviewComplete(b,keys)).toBe(false);
 });
 it('requires explicit complete checklist before review, sends existing exact command',async()=>{
  const client=vi.fn(async(cmd:ObjectConfigCommand)=>workspace(cmd.actie==='beoordelen'));
  render(<ConnectVersionedObjectSettings {...scope} disabled={false} client={client} onReady={vi.fn()}/>);
  await screen.findByText('Beoordeling vereist');
  fireEvent.change(screen.getByLabelText('Beoordelaar'),{target:{value:'Test reviewer'}});
  fireEvent.change(screen.getByLabelText('Referentie'),{target:{value:'Test reference'}});
  const confirm=screen.getByLabelText(/Ik bevestig dat de volledige/);
  fireEvent.click(confirm);
  const button=screen.getByRole('button',{name:'Beoordeling registreren'}) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  for(const item of commercialReviewItems(newObjectTermsSelection()))fireEvent.click(screen.getByLabelText(item.label));
  expect(button.disabled).toBe(true);fireEvent.click(confirm);expect(button.disabled).toBe(false);fireEvent.click(button);
  await waitFor(()=>expect(client).toHaveBeenLastCalledWith({actie:'beoordelen',publicationId:id(1),objectId:id(2),expectedPublicationRevision:3,expectedConfigRevision:7,reviewer:'Test reviewer',reference:'Test reference'},expect.any(AbortSignal)));
 });
 it('does not silently alter saved courtage; explicit preset changes draft and invalidates readiness',async()=>{
  const onReady=vi.fn(),client=vi.fn(async()=>workspace(true));
  render(<ConnectVersionedObjectSettings {...scope} disabled={false} client={client} onReady={onReady}/>);
  await waitFor(()=>expect(onReady).toHaveBeenLastCalledWith(7));
  expect(screen.getByLabelText('Percentage excl. btw')).toHaveValue(2);
  expect(screen.getByRole('button',{name:'0,5%'})).toBeVisible();expect(screen.getByRole('button',{name:'0,75%'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'1%'}));
  expect(screen.getByLabelText('Percentage excl. btw')).toHaveValue(1);
  expect(onReady).toHaveBeenLastCalledWith(null);expect(client).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Wijzigingen verwerpen'}));
  await waitFor(()=>expect(onReady).toHaveBeenLastCalledWith(7));
 });
});

describe('new solo brokerage fee guidance',()=>{
 it('uses exact continuous thresholds and rejects absent/invalid values',()=>{
  for(const [v,bp] of [[0,null],[-1,null],[NaN,null],[Infinity,null],[0.01,200],[999999.99,200],[1000000,150],[4999999.99,150],[5000000,100],[10000000,100]] as const)expect(suggestedCommercialFeeBp(v)).toBe(bp);
  expect(suggestedCommercialFeeBp(null)).toBeNull();expect(suggestedCommercialFeeBp(undefined)).toBeNull();
 });
 it('shows advisory rate from persisted asking price, applies only on click and preserves custom fee',async()=>{
  const onReady=vi.fn(),client=vi.fn(async()=>workspace(true));
  render(<ConnectVersionedObjectSettings {...scope} indicatieveKoopsom={2_500_000} disabled={false} client={client} onReady={onReady}/>);
  await waitFor(()=>expect(onReady).toHaveBeenLastCalledWith(7));
  expect(screen.getByLabelText('Percentage excl. btw')).toHaveValue(2);
  expect(screen.getByText(/Staffeladvies op basis van de indicatieve vraagprijs/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Staffeladvies toepassen'}));
  expect(screen.getByLabelText('Percentage excl. btw')).toHaveValue(1.5);
  fireEvent.change(screen.getByLabelText('Percentage excl. btw'),{target:{value:'1.75'}});
  expect(screen.getByLabelText('Percentage excl. btw')).toHaveValue(1.75);
  expect(onReady).toHaveBeenLastCalledWith(null);expect(client).toHaveBeenCalledTimes(1);
 });
});
