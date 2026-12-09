import {describe,it,expect,vi,beforeEach} from 'vitest';
import {render,screen,within,fireEvent,cleanup} from '@testing-library/react';
import {MemoryRouter,useLocation} from 'react-router-dom';
import {afterEach} from 'vitest';
const state=vi.hoisted(()=>({auth:{loading:false,heeftToegang:true,isAdmin:true,user:{id:'admin-test'} as {id:string}|null},offline:false}));
const objectId='33333333-3333-4333-8333-333333333333',otherId='55555555-5555-4555-8555-555555555555',relationId='44444444-4444-4444-8444-444444444444';
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>state.auth}));
vi.mock('@/hooks/useDataStore',()=>({useDataStore:()=>({loading:false,objecten:[{id:objectId,titel:'Testobject Amsterdam',adres:'Teststraat 1',plaats:'Amsterdam'},{id:otherId,titel:'Testobject Breda',plaats:'Breda'}],relaties:[{id:relationId,bedrijfsnaam:'Testinvesteerder'}],contactpersonen:[]})}));
vi.mock('@/lib/auth/offlinePreview',()=>({get IS_OFFLINE_PREVIEW(){return state.offline}}));
vi.mock('@/lib/portal/connectNavigation',async original=>{const actual=await original<typeof import('@/lib/portal/connectNavigation')>();return {...actual,connectAccess:(auth:Parameters<typeof actual.connectAccess>[0],offline:boolean)=>actual.connectAccess(auth,offline,{navigation:true,publication:true,accounts:true,templates:true})}});
vi.mock('@/components/portal/ConnectPublicatieTab',()=>({default:({objectId,onderdeel='publicatie'}:{objectId:string;onderdeel?:string})=><p>{onderdeel}:{objectId}</p>}));
vi.mock('@/components/portal/ConnectInterestFollowup',()=>({default:({objectId}:{objectId:string})=><p>reacties:{objectId}</p>}));
vi.mock('@/components/portal/ConnectAgreementHistory',()=>({default:({objectId}:{objectId:string})=><p>objectakkoorden:{objectId}</p>}));
vi.mock('@/components/portal/ConnectRelationAgreements',()=>({default:({relationId}:{relationId:string})=><p>relatieakkoorden:{relationId}</p>}));
vi.mock('@/components/portal/ConnectAccountAdmin',()=>({default:()=><p>accountbeheer-test</p>}));
vi.mock('@/components/portal/ConnectTemplateAdmin',()=>({default:()=><p>documentbeheer-test</p>}));
import ConnectWorkspacePage from './ConnectWorkspacePage';
import {ConnectObjectLinks,ConnectRelationLink} from '@/components/portal/ConnectNavigationLinks';
function Address(){const l=useLocation();return <output data-testid="address">{l.pathname+l.search}</output>}
function open(path:string){return render(<MemoryRouter initialEntries={[path]}><ConnectWorkspacePage/><Address/></MemoryRouter>)}
const nav=()=>within(screen.getByRole('navigation',{name:'Connect werkruimtes'}));
beforeEach(()=>{state.auth={loading:false,heeftToegang:true,isAdmin:true,user:{id:'admin-test'}};state.offline=false});
afterEach(cleanup);
describe('dedicated Connect workspace',()=>{
 it('starts on central overview with eight role-permitted navigation items',()=>{open('/connect');expect(screen.getByRole('heading',{name:'Overzicht',level:1})).toBeTruthy();expect(nav().getAllByRole('link')).toHaveLength(8);expect(screen.queryByText('accountbeheer-test')).toBeNull()});
 it('selects by search and reuses the same object across publication, mandate and responses',async()=>{open('/connect/publicaties');fireEvent.change(screen.getByPlaceholderText('Titel, adres of plaats'),{target:{value:'Amsterdam'}});expect(screen.queryByRole('button',{name:/Testobject Breda/})).toBeNull();fireEvent.click(screen.getByRole('button',{name:/Testobject Amsterdam/}));expect(await screen.findByText('publicatie:'+objectId)).toBeTruthy();fireEvent.click(nav().getByRole('link',{name:'Verkopersmandaten'}));expect(await screen.findByText('mandaat:'+objectId)).toBeTruthy();fireEvent.click(nav().getByRole('link',{name:'Commerciële reacties'}));expect(await screen.findByText('reacties:'+objectId)).toBeTruthy();expect(screen.getByTestId('address').textContent).toContain('object='+objectId)});
 it('opens relation agreements directly without mounting object history',async()=>{open('/connect/akkoorden?relatie='+relationId+'&scope=relatie');expect(await screen.findByText('relatieakkoorden:'+relationId)).toBeTruthy();expect(screen.queryByText('objectakkoorden:'+objectId)).toBeNull()});
 it('does not mount an unavailable object workspace',()=>{open('/connect/publicaties?object=66666666-6666-4666-8666-666666666666');expect(screen.getByRole('alert').textContent).toContain('niet beschikbaar');expect(screen.queryByText(/publicatie:/)).toBeNull()});
 it('employee cannot enter investor or document admin by direct URL',()=>{state.auth.isAdmin=false;open('/connect/investeerders');expect(screen.getByText(/niet beschikbaar voor je huidige toegang/)).toBeTruthy();expect(screen.queryByText('accountbeheer-test')).toBeNull()});
 it('offline demo never mounts real portal components',()=>{state.offline=true;open('/connect/publicaties?object='+objectId);expect(screen.getByText(/niet beschikbaar voor je huidige toegang/)).toBeTruthy();expect(screen.queryByText(/publicatie:/)).toBeNull()});
 it('compact dossier links carry only the relevant context and permitted filters',()=>{render(<MemoryRouter><ConnectObjectLinks objectId={objectId} search="?connectReactie=bod&token=secret"/><ConnectRelationLink relationId={relationId}/></MemoryRouter>);expect(screen.getByRole('link',{name:/Commerciële reacties/}).getAttribute('href')).toBe('/connect/reacties?object='+objectId+'&connectReactie=bod');expect(screen.getByRole('link',{name:/Akkoorden bekijken/}).getAttribute('href')).toBe('/connect/akkoorden?relatie='+relationId+'&scope=relatie')});
});
