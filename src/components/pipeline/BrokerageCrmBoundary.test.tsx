// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach,beforeEach} from 'vitest';
import {render,screen,act,cleanup,waitFor,fireEvent} from '@testing-library/react';
import {useState} from 'react';
import {BROKERAGE_DIRECTORY_CHANGED} from '@/lib/portal/brokerageSessionDirectorySignal';
import {useBrokerageReview,useBrokerageDirectoryRefresh} from './BrokerageReviewContext';
const mocks=vi.hoisted(()=>({auth:null as any,store:{relaties:[],objecten:[],deals:[]} as any,load:vi.fn(),session:vi.fn(),from:vi.fn(),delegate:vi.fn(),roleDelegate:vi.fn(),operatorDelegate:vi.fn(),templateDelegate:vi.fn()}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>mocks.store}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>{if(!mocks.auth)throw Error('Disabled boundary must not read auth');return mocks.auth;}}));
vi.mock('@/lib/auth/offlinePreview',()=>({IS_OFFLINE_PREVIEW:false}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:mocks.from,auth:{getSession:mocks.session}}}));
vi.mock('@/lib/portal/brokerageSessionDirectory',()=>({loadBrokerageDirectory:mocks.load,brokerageDirectoryColumns:{}}));
vi.mock('@/lib/portal/brokerageRegisterReviewClient',()=>({maakBrokerageProductionCandidateClient:()=>mocks.delegate}));
vi.mock('@/lib/portal/brokerageRoleDraftReviewClient',()=>({maakRoleDraftProductionCandidateClient:()=>mocks.roleDelegate}));
vi.mock('@/lib/portal/legalDraftBundleOperatorReviewClient',()=>({maakOperatorProfileProductionCandidateClient:()=>mocks.operatorDelegate}));
vi.mock('@/lib/portal/agreementTemplateClient',async(importOriginal)=>({...await importOriginal<typeof import('@/lib/portal/agreementTemplateClient')>(),maakTemplateClient:()=>({request:mocks.templateDelegate})}));
import BrokerageCrmBoundary,{isObjectDocumentPreviewEnabled,roleSessionUiMode,ROLE_SESSION_CRM_UI_APPROVED,ROLE_SESSION_CRM_WRITE_UI_APPROVED,BROKERAGE_CRM_UI_APPROVED,BROKERAGE_CRM_WRITE_UI_APPROVED,isBrokerageCandidateUiAllowed,isBrokerageWriterUiEnabled,BrokerageCandidateBoundary} from './BrokerageCrmBoundary';
const origin='https://bitovastgoed.vercel.app';
const user=(id:string,token:string,admin=true)=>({user:{id},session:{user:{id},access_token:token},isAdmin:admin,loading:false});
const directory=(label:string)=>({relations:[{id:'one',label}],objects:[],choicesForObject:()=>({bids:[],deals:[]})});
const deferred=()=>{let resolve!:(v:any)=>void;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let captured:ReturnType<typeof useBrokerageReview>;
function Child(){const [count,setCount]=useState(0);captured=useBrokerageReview();return <><button onClick={()=>setCount(c=>c+1)}>CRM {count}</button><span>{captured?.relations[0]?.label??'Register gesloten'}</span></>;}
beforeEach(()=>{mocks.store={relaties:[],objecten:[],deals:[]};mocks.from.mockImplementation((table:string)=>{if(table!=='user_roles')throw Error('Unexpected table');return {select:()=>({eq:()=>({abortSignal:async()=>({data:mocks.auth?.isAdmin?[{role:'admin'}]:[],error:null})})})};});});
afterEach(()=>{cleanup();mocks.auth=null;vi.clearAllMocks();});
describe('commercial CRM UI gate',()=>{
 it('reader candidate remains hidden on noncanonical origins without touching auth or datastore',()=>{
  expect(BROKERAGE_CRM_UI_APPROVED).toBe(true);expect(BROKERAGE_CRM_WRITE_UI_APPROVED).toBe(true);expect(isBrokerageWriterUiEnabled(undefined)).toBe(false);expect(isBrokerageWriterUiEnabled('false')).toBe(false);expect(isBrokerageWriterUiEnabled(true)).toBe(false);expect(isBrokerageWriterUiEnabled('true')).toBe(true);
  render(<BrokerageCrmBoundary><span>Bestaand CRM</span></BrokerageCrmBoundary>);
  expect(screen.getByText('Bestaand CRM')).toBeVisible();expect(mocks.session).not.toHaveBeenCalled();expect(mocks.load).not.toHaveBeenCalled();
 });
 it('requires exact production origin, admin, session and loaded state',()=>{
  const a={approved:true,origin,offline:false,admin:true,hasSession:true,loading:false};
  expect(isBrokerageCandidateUiAllowed(a)).toBe(true);
  for(const p of [{approved:false},{origin:'https://preview.invalid'},{offline:true},{admin:false},{hasSession:false},{loading:true}])expect(isBrokerageCandidateUiAllowed({...a,...p})).toBe(false);
 });
 it('discards delayed directory on user switch, blocks obsolete clients, and preserves ordinary CRM state',async()=>{
  mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  const a=deferred(),b=deferred();mocks.load.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  const view=()=> <BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>;
  const v=render(view());fireEvent.click(screen.getByRole('button',{name:'CRM 0'}));
  await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(1));
  mocks.auth=user('B','token-B');v.rerender(view());
  expect(screen.getByText('Register gesloten')).toBeVisible();expect(screen.getByRole('button',{name:'CRM 1'})).toBeVisible();
  await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(2));
  await act(async()=>{a.resolve(directory('A private'));});expect(screen.queryByText('A private')).toBeNull();
  await act(async()=>{b.resolve(directory('B private'));});await screen.findByText('B private');
  const old=captured!;
  mocks.auth=user('B','token-B',false);v.rerender(view());
  expect(screen.getByText('Register gesloten')).toBeVisible();expect(screen.getByRole('button',{name:'CRM 1'})).toBeVisible();
  await expect(old.client({actie:'lezen',objectId:'20000000-0000-4000-8000-000000000001',after:null})).rejects.toThrow('Sessie gewijzigd');
  expect(mocks.delegate).not.toHaveBeenCalled();
 });
 it('invalidates directory immediately on token change for the same subject and rejects failed session verification',async()=>{
  mocks.auth=user('A','token-1');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  mocks.load.mockResolvedValueOnce(directory('First session'));
  const v=render(<BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>);
  await screen.findByText('First session');
  mocks.auth=user('A','token-2');mocks.session.mockResolvedValue({data:{session:{user:{id:'A'},access_token:'wrong-token'}},error:null});
  v.rerender(<BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>);
  expect(screen.getByText('Register gesloten')).toBeVisible();
  await act(async()=>{});expect(mocks.load).toHaveBeenCalledTimes(1);
 });
});

describe('volatile draft continuity',()=>{
 it('preserves same-session drafts but revokes obsolete clients and clears on re-login and role loss',async()=>{
  const token=(session_id:string,n:number)=>'e30.'+btoa(JSON.stringify({sub:'A',session_id,n})).replace(/=/g,'')+'.signature';
  const sid='20000000-0000-4000-8000-000000000001',next='20000000-0000-4000-8000-000000000002';
  mocks.auth=user('A',token(sid,1));
  mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  mocks.load.mockResolvedValue(directory('Verified directory'));
  const view=()=> <BrokerageCandidateBoundary approved writeApproved origin={origin}><Child/></BrokerageCandidateBoundary>;
  const v=render(view());await screen.findByText('Verified directory');
  const first=captured!.draftVault!;
  const draft={payer:'one',side:'koper' as const,partner:'',payload:{status:'concept' as const,basis_kind:'vraagprijs' as const,basis_cents:10000,basis_description:'Draft',rate_bp:150,fixed_cents:null,bito_share_bp:10000,partner_allocations:[],bid_id:null,deal_id:null,exact_terms:'Private concept',evidence_reference:null,change_reason:'New'}};
  first.write('object:new',draft);
  mocks.auth=user('A',token(sid,2));v.rerender(view());
  expect(first.read('object:new')).toBeUndefined();
  await screen.findByText('Verified directory');expect(captured!.draftVault!.read('object:new')).toEqual(draft);
  mocks.auth=user('A',token(next,3));v.rerender(view());
  await screen.findByText('Verified directory');expect(captured!.draftVault!.read('object:new')).toBeUndefined();
  captured!.draftVault!.write('object:new',draft);
  mocks.auth=user('A',token(next,3),false);v.rerender(view());
  expect(screen.getByText('Register gesloten')).toBeVisible();
  mocks.auth=user('A',token(next,4));v.rerender(view());
  await screen.findByText('Verified directory');expect(captured!.draftVault!.read('object:new')).toBeUndefined();
 });
});

describe('directory invalidation',()=>{
 it('uses CRM changes only as hints, rejects obsolete requests and retains CRM UI state',async()=>{
  mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  const delayed=deferred();
  mocks.load.mockResolvedValueOnce(directory('First verified list')).mockReturnValueOnce(delayed.promise).mockResolvedValueOnce(directory('Newest verified list'));
  const view=()=> <BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>;
  const v=render(view());await screen.findByText('First verified list');fireEvent.click(screen.getByRole('button',{name:'CRM 0'}));
  const old=captured!;
  mocks.store={...mocks.store,relaties:[{id:'one',bedrijfsnaam:'Unverified datastore label'}]};v.rerender(view());
  expect(screen.getByText('Register gesloten')).toBeVisible();
  expect(screen.queryByText('Unverified datastore label')).toBeNull();
  await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(2));
  await expect(old.client({actie:'lezen',objectId:'20000000-0000-4000-8000-000000000001',after:null})).rejects.toThrow('Sessie gewijzigd');
  await act(async()=>{window.dispatchEvent(new Event(BROKERAGE_DIRECTORY_CHANGED));});
  await screen.findByText('Newest verified list');
  await act(async()=>{delayed.resolve(directory('Obsolete directory'));});
  expect(screen.queryByText('Obsolete directory')).toBeNull();expect(screen.getByRole('button',{name:'CRM 1'})).toBeVisible();
  mocks.store={...mocks.store,relaties:[{id:'one',bedrijfsnaam:'Unverified datastore label',notities:'Unrelated change'}]};v.rerender(view());
  expect(mocks.load).toHaveBeenCalledTimes(3);
 });
 it('fails closed when current rights cannot be verified and can retry',async()=>{
  mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  mocks.load.mockRejectedValueOnce(Error('directory unavailable')).mockResolvedValueOnce(directory('Recovered list'));
  function RetryChild(){const status=useBrokerageDirectoryRefresh();return <><Child/><span>{status?.status}</span><button onClick={status?.refresh}>Retry</button></>;}
  render(<BrokerageCandidateBoundary approved origin={origin}><RetryChild/></BrokerageCandidateBoundary>);
  await screen.findByText('error');expect(screen.getByText('Register gesloten')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Retry'}));
  await screen.findByText('Recovered list');expect(screen.getByText('ready')).toBeVisible();
 });
});

it('reader UI supplies no draft vault and rejects registrations before delegation',async()=>{
 mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 mocks.load.mockResolvedValue(directory('Reader directory'));
 render(<BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>);
 await screen.findByText('Reader directory');expect(captured!.readOnly).toBe(true);expect(captured!.draftVault).toBeUndefined();
 await expect(captured!.client({actie:'registreren'} as any)).rejects.toThrow('Alleen-lezen');
 expect(mocks.delegate).not.toHaveBeenCalled();
});

it('fences an in-flight write across directory refresh, and only explicit reconciliation releases an uncertain object',async()=>{
 const token='e30.'+btoa(JSON.stringify({sub:'A',session_id:'20000000-0000-4000-8000-000000000001'})).replace(/=/g,'')+'.signature';
 const objectId='20000000-0000-4000-8000-000000000002',other='20000000-0000-4000-8000-000000000003';
 mocks.auth=user('A',token);
 mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 mocks.load.mockResolvedValue(directory('Verified writer directory'));
 const pending=deferred();mocks.delegate.mockReturnValueOnce(pending.promise);
 render(<BrokerageCandidateBoundary approved writeApproved origin={origin}><Child/></BrokerageCandidateBoundary>);
 await screen.findByText('Verified writer directory');
 const original=captured!;
 const command={actie:'registreren',objectId} as any;
 const result=original.client(command).then(()=>null,e=>e);
 await waitFor(()=>expect(mocks.delegate).toHaveBeenCalledTimes(1));
 expect(original.writeReview?.state(objectId)).toBe('pending');
 await act(async()=>{window.dispatchEvent(new Event(BROKERAGE_DIRECTORY_CHANGED));});
 await screen.findByText('Verified writer directory');
 expect(captured!.writeReview?.state(objectId)).toBe('pending');
 expect(captured!.writeReview?.state(other)).toBeNull();
 expect(captured!.writeReview?.acknowledge(objectId)).toBe(false);
 await expect(captured!.client(command)).rejects.toThrow('Controleer eerdere registratie eerst');
 await act(async()=>{pending.resolve({actie:'registreren'});});
 expect(await result).toBeInstanceOf(Error);
 expect(captured!.writeReview?.state(objectId)).toBe('uncertain');
 await expect(captured!.client(command)).rejects.toThrow('Controleer eerdere registratie eerst');
 expect(mocks.delegate).toHaveBeenCalledTimes(1);
 expect(captured!.writeReview?.acknowledge(objectId)).toBe(true);
 expect(captured!.writeReview?.state(objectId)).toBeNull();
 mocks.delegate.mockResolvedValueOnce({actie:'registreren'});
 await captured!.client(command);
 expect(mocks.delegate).toHaveBeenCalledTimes(2);
 expect(captured!.writeReview?.state(objectId)).toBeNull();
});
it('writer candidate without uninterrupted session identity stays read-only',async()=>{
 mocks.auth=user('A','token-without-continuity');
 mocks.session.mockResolvedValue({data:{session:mocks.auth.session},error:null});
 mocks.load.mockResolvedValue(directory('Reader fallback'));
 render(<BrokerageCandidateBoundary approved writeApproved origin={origin}><Child/></BrokerageCandidateBoundary>);
 await screen.findByText('Reader fallback');
 expect(captured!.readOnly).toBe(true);expect(captured!.writeReview).toBeUndefined();
 await expect(captured!.client({actie:'registreren'} as any)).rejects.toThrow('Alleen-lezen');
 expect(mocks.delegate).not.toHaveBeenCalled();
});

it('role candidate root remains closed regardless of env flags',()=>{
 expect(ROLE_SESSION_CRM_UI_APPROVED).toBe(false);expect(ROLE_SESSION_CRM_WRITE_UI_APPROVED).toBe(false);
 expect(roleSessionUiMode('true','true')).toBe('closed');
});
it('scopes role sellers and retains a separate uncertain role write fence across refresh',async()=>{
 const objectId='20000000-0000-4000-8000-000000000002',seller='20000000-0000-4000-8000-000000000003',other='20000000-0000-4000-8000-000000000004';
 const token='e30.'+btoa(JSON.stringify({sub:'A',session_id:'20000000-0000-4000-8000-000000000001'})).replace(/=/g,'')+'.signature';
 mocks.auth=user('A',token);
 mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 const dir={...directory('Role directory'),objects:[{id:objectId,label:'Object'}],relations:[{id:seller,label:'Seller'},{id:other,label:'Other'}]};
 mocks.load.mockResolvedValue(dir);
 mocks.from.mockImplementation(table=>table==='user_roles'?{select:()=>({eq:()=>({abortSignal:async()=>({data:[{role:'admin'}],error:null})})})}:table==='objecten'?{select:()=>({eq:(_k:string,v:string)=>({is:()=>({abortSignal:async()=>({data:[{id:v,verkoper_relatie_id:seller,eigenaar_relatie_id:null,is_archived:false,soft_deleted_at:null}],error:null})})})})}:(()=>{throw Error('Unexpected table')})());
 const pending=deferred();mocks.roleDelegate.mockReturnValueOnce(pending.promise);
 render(<BrokerageCandidateBoundary approved writeApproved origin={origin} roleMode="draft-write"><Child/></BrokerageCandidateBoundary>);
 await screen.findByText('Seller');
 const first=captured!.roleDraftReview!;
 expect(await first.loadSellers!(objectId,new AbortController().signal)).toEqual({archived:false,sellers:[{id:seller,label:'Seller'}]});
 await expect(first.loadSellers!(other,new AbortController().signal)).rejects.toThrow('Geen toegang tot object');
 const command={actie:'concept_registreren' as const,objectId,expectedRevision:0,proposedSide:'koper' as const,sellerId:seller,changeReason:'Test'};
 const result=first.client(command).then(()=>null,e=>e);
 await waitFor(()=>expect(mocks.roleDelegate).toHaveBeenCalledTimes(1));
 await act(async()=>{window.dispatchEvent(new Event(BROKERAGE_DIRECTORY_CHANGED));});
 await screen.findByText('Seller');
 const next=captured!.roleDraftReview!;
 await expect(next.client(command)).rejects.toThrow('Controleer eerdere registratie eerst');
 await expect(next.client({actie:'lezen',objectId})).rejects.toThrow('Registratie nog in behandeling');
 expect(captured!.writeReview?.state(objectId)).toBeNull();
 await act(async()=>pending.resolve({objectId,revision:1,status:'concept',proposedSide:'koper',sellerId:seller,changeReason:'Test'}));
 expect(await result).toBeInstanceOf(Error);
 await expect(next.client(command)).rejects.toThrow('Controleer eerdere registratie eerst');
 mocks.roleDelegate.mockResolvedValueOnce({objectId,revision:1,status:'concept',proposedSide:'koper',sellerId:seller,changeReason:'Test'});
 expect(await next.client({actie:'lezen',objectId})).toMatchObject({revision:1});
 expect(mocks.roleDelegate).toHaveBeenCalledTimes(2);
 expect(mocks.delegate).not.toHaveBeenCalled();
});

it('requires both explicit flags and leaves ordinary CRM and role session unchanged',()=>{
 expect(isObjectDocumentPreviewEnabled('true','true')).toBe(true);
 for(const [a,b] of [['true',undefined],[undefined,'true'],['false','true'],[true,true],['true','false']])expect(isObjectDocumentPreviewEnabled(a,b)).toBe(false);
 expect(roleSessionUiMode('true','true')).toBe('closed');
});
it('scopes object preview reads to the current authenticated administrator and denies all writes before delegation',async()=>{
 const objectId='20000000-0000-4000-8000-000000000002',seller='20000000-0000-4000-8000-000000000003',other='20000000-0000-4000-8000-000000000004';
 mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 const dir={...directory('Object preview directory'),objects:[{id:objectId,label:'Object'}],relations:[{id:seller,label:'Seller'}]};
 mocks.load.mockResolvedValue(dir);
 const at='2026-01-01T10:00:00Z';
 const object={id:objectId,objectnaam:'Fictief object',adres:'Teststraat 1',postcode:'1234 AB',plaats:'Teststad',verkoper_relatie_id:seller,eigenaar_relatie_id:seller,is_archived:false,soft_deleted_at:null,updated_at:at};
 const party={id:seller,bedrijfsnaam:'Fictieve verkoper',kvk_nummer:'12345678',vestigingsadres:'Teststraat 1',vestigingspostcode:'1234 AB',vestigingsplaats:'Teststad',vestigingsland:'Nederland',contactpersoon:'Contact',soft_deleted_at:null,updated_at:at};
 mocks.from.mockImplementation(table=>table==='user_roles'?{select:()=>({eq:()=>({abortSignal:async()=>({data:mocks.auth.isAdmin?[{role:'admin'}]:[],error:null})})})}:{
  select:()=>({eq:(_k:string,v:string)=>({is:()=>({abortSignal:()=>({single:async()=>({data:table==='objecten'?{...object,id:v}:{...party,id:v},error:null})})})})})
 });
 mocks.operatorDelegate.mockResolvedValue({status:'concept_only',profile:null});
 mocks.templateDelegate.mockResolvedValue({key:'seller_mandate_nl',concept:null,beoordeeld:false,laatsteVersie:null});
 mocks.delegate.mockResolvedValue({actie:'lezen',objectId,items:[]});
 const view=(enabled:boolean)=><BrokerageCandidateBoundary approved origin={origin} objectPreviewApproved={enabled}><Child/></BrokerageCandidateBoundary>;
 const v=render(view(false));await screen.findByText('Seller');expect(captured!.objectDocumentPreview).toBeUndefined();
 v.rerender(view(true));await screen.findByText('Seller');
 const p=captured!.objectDocumentPreview!,signal=new AbortController().signal;
 expect(await p.object(objectId,signal)).toEqual(object);expect(await p.party(seller,signal)).toEqual(party);
 await expect(p.object(other,signal)).rejects.toThrow('Geen toegang tot object');
 await expect(p.party(other,signal)).rejects.toThrow('Geen toegang tot relatie');
 await expect(p.brokerage({actie:'registreren',objectId} as any,signal)).rejects.toThrow('Alleen-lezen concept');
 await expect(p.brokerage({actie:'lezen',objectId:other,after:null},signal)).rejects.toThrow('Alleen-lezen concept');
 await expect(p.operator({actie:'concept_opslaan'} as any,signal)).rejects.toThrow('Alleen-lezen concept');
 await expect(p.templates.request({actie:'goedkeuren',key:'seller_mandate_nl',expectedRevision:1},signal)).rejects.toThrow('Alleen-lezen concept');
 expect(mocks.delegate).not.toHaveBeenCalled();expect(mocks.operatorDelegate).not.toHaveBeenCalled();expect(mocks.templateDelegate).not.toHaveBeenCalled();
 await p.brokerage({actie:'lezen',objectId,after:null},signal);await p.operator({actie:'lezen'},signal);await p.templates.request({actie:'lezen',key:'seller_mandate_nl'},signal);
 expect(mocks.delegate).toHaveBeenCalledTimes(1);expect(mocks.operatorDelegate).toHaveBeenCalledTimes(1);expect(mocks.templateDelegate).toHaveBeenCalledTimes(1);
 expect(captured!.roleDraftReview).toBeUndefined();
 mocks.auth=user('B','token-B',false);v.rerender(view(true));expect(screen.getByText('Register gesloten')).toBeVisible();
 await expect(p.object(objectId,signal)).rejects.toThrow('Sessie gewijzigd');
 await expect(p.operator({actie:'lezen'},signal)).rejects.toThrow('Sessie gewijzigd');
 expect(mocks.operatorDelegate).toHaveBeenCalledTimes(1);
});


it('resolves the sole linked primary person on a nameless relation and preserves only same-session object input across visibility refresh',async()=>{
 const objectId='20000000-0000-4000-8000-000000000002',seller='20000000-0000-4000-8000-000000000003',other='20000000-0000-4000-8000-000000000004';
 const sessionId='20000000-0000-4000-8000-000000000001';
 const jwt=(subject:string,session:string)=>'e30.'+btoa(JSON.stringify({sub:subject,session_id:session})).replace(/=/g,'')+'.signature';
 mocks.auth=user('A',jwt('A',sessionId));mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 mocks.load.mockResolvedValue({...directory('Fictieve persoon'),objects:[{id:objectId,label:'Object'}],relations:[{id:seller,label:''}]});
 const party={id:seller,bedrijfsnaam:'',kvk_nummer:null,vestigingsadres:null,vestigingspostcode:null,vestigingsplaats:null,vestigingsland:null,contactpersoon:null,soft_deleted_at:null,updated_at:'2026-01-01T10:00:00Z'};
 const contactCalls=vi.fn();
 mocks.from.mockImplementation(table=>{
  if(table==='user_roles')return {select:()=>({eq:()=>({abortSignal:async()=>({data:mocks.auth.isAdmin?[{role:'admin'}]:[],error:null})})})};
  if(table==='relaties')return {select:()=>({eq:(_k:string,v:string)=>({is:()=>({abortSignal:()=>({single:async()=>({data:{...party,id:v},error:null})})})})})};
  if(table==='relatie_contactpersonen')return {select:()=>({eq:(key:string,v:string)=>{expect(key).toBe('relatie_id');contactCalls(v);return {eq:(key2:string,primair:boolean)=>{expect(key2).toBe('is_primair');expect(primair).toBe(true);return {limit:(n:number)=>{expect(n).toBe(2);return {abortSignal:async()=>({data:[{relatie_id:v,naam:'Fictieve Particuliere Verkoper',is_primair:true}],error:null})};}};}};}})};
  throw Error('Unexpected table');
 });
 const view=()=> <BrokerageCandidateBoundary approved origin={origin} objectPreviewApproved><Child/></BrokerageCandidateBoundary>;
 const v=render(view());await waitFor(()=>expect(captured?.objectDocumentPreview).toBeDefined());
 const first=captured!,signal=new AbortController().signal;
 expect(await first.objectDocumentPreview!.party(seller,signal)).toEqual({...party,contactpersoon:'Fictieve Particuliere Verkoper'});
 expect(contactCalls).toHaveBeenCalledWith(seller);
 await expect(first.objectDocumentPreview!.party(other,signal)).rejects.toThrow('Geen toegang tot relatie');
 const draft={seller,side:'koper',fields:{sellerRepresentative:'Fictieve naam'},clauses:{c01:''}} as any;
 first.objectDocumentDraftVault!.write(objectId,draft);
 expect(first.objectDocumentDraftVault!.read(objectId)).toEqual(draft);
 first.objectDocumentDraftVault!.write(other,draft);
 expect(first.objectDocumentDraftVault!.read(other)).toBeUndefined();
 await act(async()=>{window.dispatchEvent(new Event(BROKERAGE_DIRECTORY_CHANGED));});
 await waitFor(()=>expect(captured?.objectDocumentDraftVault).toBeDefined());
 expect(captured!.objectDocumentDraftVault!.read(objectId)).toEqual(draft);
 expect(first.objectDocumentDraftVault!.read(objectId)).toBeUndefined();
 expect(captured!.objectDocumentDraftVault!.read(objectId)?.fields.sellerRepresentative).toBe('Fictieve naam');
 mocks.auth={...user('A',jwt('A',sessionId)),loading:true};v.rerender(view());expect(captured).toBeNull();
 mocks.auth=user('A',jwt('A',sessionId));v.rerender(view());await waitFor(()=>expect(captured?.objectDocumentDraftVault).toBeDefined());
 expect(captured!.objectDocumentDraftVault!.read(objectId)).toEqual(draft);
 const old=captured!;
 mocks.auth=user('B',jwt('B','20000000-0000-4000-8000-000000000009'));v.rerender(view());
 await waitFor(()=>expect(captured?.objectDocumentDraftVault).toBeDefined());
 expect(captured!.objectDocumentDraftVault!.read(objectId)).toBeUndefined();
 expect(old.objectDocumentDraftVault!.read(objectId)).toBeUndefined();
 await expect(old.objectDocumentPreview!.party(seller,signal)).rejects.toThrow('Sessie gewijzigd');
});


describe('foreground continuity of the commercial dossier',()=>{
 const foreground=async()=>{await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));});};
 it('keeps the exact provider, mounted concept, confirmation and form on ordinary tab return; actual directory changes still revoke old ports',async()=>{
  mocks.auth=user('A','token-A');mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  const first={...directory('Verified list'),sourceFingerprint:'directory-1'};
  const second={...directory('Changed list'),sourceFingerprint:'directory-2'};
  const pending=deferred();
  mocks.load.mockResolvedValueOnce(first).mockReturnValueOnce(pending.promise).mockResolvedValue(second);
  const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  function Concept(){
   const [generated,setGenerated]=useState(false);
   return <><button onClick={()=>setGenerated(true)}>Generate fixture</button>{generated&&<article>Generated internal concept</article>}<input aria-label="Retained input" defaultValue=""/><input type="checkbox" aria-label="Retained confirmation"/></>;
  }
  function Dossier(){const ctx=useBrokerageReview();return <><Child/>{ctx&&<Concept/>}</>;}
  try{
   render(<BrokerageCandidateBoundary approved origin={origin} objectPreviewApproved><Dossier/></BrokerageCandidateBoundary>);
   await screen.findByText('Verified list');
   const original=captured!;
   fireEvent.click(screen.getByText('Generate fixture'));
   fireEvent.change(screen.getByLabelText('Retained input'),{target:{value:'Fictieve ingevulde tekst'}});
   fireEvent.click(screen.getByLabelText('Retained confirmation'));
   const node=screen.getByText('Generated internal concept');
   await foreground();
   await waitFor(()=>expect(mocks.load).toHaveBeenCalledTimes(2));
   expect(captured).toBe(original);expect(screen.getByText('Generated internal concept')).toBe(node);
   // New commands must not dispatch until the foreground RLS check completes.
   mocks.delegate.mockResolvedValue({actie:'lezen'});
   const command=original.client({actie:'lezen',objectId:'20000000-0000-4000-8000-000000000001',after:null});
   expect(mocks.delegate).not.toHaveBeenCalled();
   await act(async()=>{pending.resolve({...first});});
   await command;
   expect(captured).toBe(original);expect(screen.getByText('Generated internal concept')).toBe(node);
   expect(screen.getByLabelText('Retained input')).toHaveValue('Fictieve ingevulde tekst');
   expect(screen.getByLabelText('Retained confirmation')).toBeChecked();
   expect(mocks.delegate).toHaveBeenCalledTimes(1);
   await foreground();
   await screen.findByText('Changed list');
   expect(screen.queryByText('Generated internal concept')).toBeNull();
   await expect(original.client({actie:'lezen',objectId:'20000000-0000-4000-8000-000000000001',after:null})).rejects.toThrow('Sessie gewijzigd');
  }finally{visibility.mockRestore();}
 });
 it('fails closed on a foreground admin revocation, including old clients',async()=>{
  mocks.auth=user('A','token-A');
  mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
  mocks.load.mockResolvedValue({...directory('Verified directory'),sourceFingerprint:'1'});
  const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  try{
   render(<BrokerageCandidateBoundary approved origin={origin}><Child/></BrokerageCandidateBoundary>);
   await screen.findByText('Verified directory');
   const original=captured!;
   mocks.from.mockImplementation(()=>({select:()=>({eq:()=>({abortSignal:async()=>({data:[],error:null})})})}));
   await foreground();
   await screen.findByText('Register gesloten');
   expect(mocks.load).toHaveBeenCalledTimes(1);
   await expect(original.client({actie:'lezen',objectId:'20000000-0000-4000-8000-000000000001',after:null})).rejects.toThrow('Sessie gewijzigd');
   expect(mocks.delegate).not.toHaveBeenCalled();
  }finally{visibility.mockRestore();}
 });
});


it('saves only the selected legal capacity and missing fields using the current CRM revision and rejects obsolete sessions',async()=>{
 const objectId='20000000-0000-4000-8000-000000000002',seller='20000000-0000-4000-8000-000000000003',other='20000000-0000-4000-8000-000000000004';
 const sid='20000000-0000-4000-8000-000000000001',at='2026-01-01T10:00:00Z';
 const jwt=(sub:string)=>'e30.'+btoa(JSON.stringify({sub,session_id:sid})).replace(/=/g,'')+'.signature';
 mocks.auth=user('A',jwt('A'));mocks.session.mockImplementation(async()=>({data:{session:mocks.auth.session},error:null}));
 const save=vi.fn().mockResolvedValue(undefined);mocks.store={...mocks.store,updateRelatie:save};
 const row={id:seller,bedrijfsnaam:'Fictieve BV',contactpersoon:'Fictieve contactpersoon',kvk_nummer:null,vestigingsadres:'Bestaand adres',vestigingspostcode:'1234 AB',vestigingsplaats:null,vestigingsland:'NL',soft_deleted_at:null,updated_at:at,juridische_hoedanigheid:null};
 mocks.load.mockResolvedValue({...directory('Fictieve BV'),objects:[{id:objectId,label:'Object'}],relations:[{id:seller,label:'Fictieve BV'}]});
 mocks.from.mockImplementation(table=>table==='user_roles'?{select:()=>({eq:()=>({abortSignal:async()=>({data:mocks.auth.isAdmin?[{role:'admin'}]:[],error:null})})})}:{
  select:()=>({eq:(_k:string,v:string)=>({is:()=>({abortSignal:()=>({single:async()=>({data:{...row,id:v},error:null})})})})})
 });
 const view=()=> <BrokerageCandidateBoundary approved origin={origin} objectPreviewApproved><Child/></BrokerageCandidateBoundary>;
 const v=render(view());await waitFor(()=>expect(captured?.objectDocumentPartySave).toBeDefined());
 const original=captured!,saveIdentity=original.objectDocumentPartySave!;
 await expect(saveIdentity({...row,id:other},'onderneming',{})).rejects.toThrow('Geen toegang tot relatie');
 await expect(saveIdentity({...row,updated_at:'2025-01-01T00:00:00Z'},'onderneming',{})).rejects.toThrow('Relatie gewijzigd');
 await expect(saveIdentity(row,'onderneming',{vestigingsadres:'Overschrijven'})).rejects.toThrow('relation_identity_overwrite');
 expect(save).not.toHaveBeenCalled();
 await act(async()=>{await saveIdentity(row,'onderneming',{kvk_nummer:'12345678',vestigingsplaats:'Fictieve plaats'});});
 expect(save).toHaveBeenCalledWith(seller,{juridischeHoedanigheid:'onderneming',kvkNummer:'12345678',vestigingsplaats:'Fictieve plaats'},at);
 await waitFor(()=>expect(captured?.objectDocumentPartySave).toBeDefined());
 const stale=captured!.objectDocumentPartySave!;
 mocks.auth=user('B',jwt('B'),false);v.rerender(view());
 await expect(stale(row,'consument',{})).rejects.toThrow('Sessie gewijzigd');
 expect(save).toHaveBeenCalledTimes(1);
});
