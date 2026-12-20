import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {useRef,useState} from 'react';
import PipelineBoardControls,{type PipelineViewMode} from './PipelineBoardControls';
afterEach(cleanup);
function Harness(){
 const boardRef=useRef<HTMLDivElement>(null);
 const [view,setView]=useState<PipelineViewMode>('kanban');
 return <><PipelineBoardControls countLabel="2 actieve objecten" view={view} onViewChange={setView} stages={[{id:'one',label:'Lead',count:1},{id:'two',label:'Closing',count:1}]} boardRef={boardRef}/>
 <div ref={boardRef} data-testid="board"><div data-pipeline-stage="one">A</div><div data-pipeline-stage="two">B</div></div></>;
}
describe('Pipeline view controls',()=>{
 it('switches view and jumps to the actual selected phase',()=>{
  render(<Harness/>);
  const board=screen.getByTestId('board'), target=screen.getByText('B');
  board.scrollTo=vi.fn();
  target.scrollIntoView=vi.fn();
  target.getBoundingClientRect=()=>({left:600,top:0,right:900,bottom:0,width:300,height:0,x:600,y:0,toJSON:()=>({})});
  fireEvent.change(screen.getByRole('combobox',{name:'Ga naar fase'}),{target:{value:'two'}});
  expect(board.scrollTo).toHaveBeenCalledWith({left:600,behavior:'smooth'});
  fireEvent.click(screen.getByRole('button',{name:'Lijstweergave'}));
  expect(screen.getByRole('button',{name:'Lijstweergave'})).toHaveAttribute('aria-pressed','true');
  fireEvent.change(screen.getByRole('combobox',{name:'Ga naar fase'}),{target:{value:'two'}});
  expect(target.scrollIntoView).toHaveBeenCalledWith({behavior:'smooth',block:'start',inline:'nearest'});
 });
});
