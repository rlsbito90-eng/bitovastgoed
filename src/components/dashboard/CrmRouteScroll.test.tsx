import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {Link,MemoryRouter,useLocation,useNavigate} from 'react-router-dom';
import {useCrmRouteScroll} from '@/hooks/useCrmRouteScroll';
import {CRM_SCROLL_RETURN_STATE} from '@/lib/crmRouteScroll';
import DashboardObjectPipeline from './DashboardObjectPipeline';
const optOut=()=>false;
const move=function(this:HTMLElement,options:ScrollToOptions){this.scrollTop=options.top??0;this.scrollLeft=options.left??0;};
beforeEach(()=>{Object.defineProperty(HTMLElement.prototype,'scrollTo',{configurable:true,value:move});});
afterEach(()=>cleanup());
function Harness(){
 const {pathname}=useLocation();const navigate=useNavigate();
 useCrmRouteScroll(optOut,false);
 return <main data-testid="main">{pathname==='/pipeline'?<div data-crm-scroll="kanban" data-testid="kanban"><Link to="/objecten/one">Open object</Link></div>:<><button onClick={()=>navigate(-1)}>Swipe equivalent</button><button onClick={()=>navigate('/pipeline',{replace:true,state:CRM_SCROLL_RETURN_STATE})}>Terug naar pipeline</button></>}</main>;
}
describe('CRM return scroll integration',()=>{
 for(const method of ['Swipe equivalent','Terug naar pipeline']){
  it('restores both axes on '+method,async()=>{
   render(<MemoryRouter initialEntries={['/pipeline']}><Harness/></MemoryRouter>);
   const main=screen.getByTestId('main'),kanban=screen.getByTestId('kanban');
   main.scrollTop=420;kanban.scrollLeft=1800;fireEvent.scroll(kanban);
   fireEvent.click(screen.getByText('Open object'));
   expect(main.scrollTop).toBe(0);
   fireEvent.click(screen.getByText(method));
   await waitFor(()=>{expect(main.scrollTop).toBe(420);expect(screen.getByTestId('kanban').scrollLeft).toBe(1800);});
  });
 }
 it('each dashboard stage is an actual link to the filtered pipeline',()=>{
  render(<MemoryRouter><DashboardObjectPipeline status="klaar" projection={{version:1,activeObjects:2,stages:[{id:'closing',label:'Closing / notaris',count:1}],unassigned:1}}/></MemoryRouter>);
  expect(screen.getByRole('link',{name:'Closing / notaris: 1 objecten bekijken'})).toHaveAttribute('href','/pipeline?stage=closing');
  expect(screen.getByRole('link',{name:/Niet ingedeeld/})).toHaveAttribute('href','/pipeline?stage=unassigned');
 });
});