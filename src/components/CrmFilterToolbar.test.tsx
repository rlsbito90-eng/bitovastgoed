import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import CrmFilterToolbar, {encodeFilterValues,decodeFilterValues} from './CrmFilterToolbar';
vi.mock('@/hooks/use-mobile',()=>({useIsMobile:()=>true}));
afterEach(cleanup);
function Harness(){
 const [search,setSearch]=useState('');
 const [priority,setPriority]=useState('');
 const [sort,setSort]=useState('priority');
 return <><CrmFilterToolbar search={search} onSearch={setSearch} searchLabel="Zoek dossier" fields={[
 {id:'priority',label:'Prioriteit',value:priority,onChange:setPriority,options:[{value:'',label:'Alles'},{value:'hoog',label:'Hoog'}]},
 {id:'sort',label:'Sortering',value:sort,defaultValue:'priority',onChange:setSort,options:[{value:'priority',label:'Prioriteit'},{value:'newest',label:'Nieuwste eerst'}]},
 ]}/><output data-testid="selection">{search}|{priority}|{sort}</output></>;
}
describe('Compact CRM filters',()=>{
 it('starts compact, search is immediate, sheet changes are applied explicitly and removable',()=>{
  render(<Harness/>);
  expect(screen.queryByLabelText('Prioriteit')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox',{name:'Zoek dossier'}),{target:{value:'Amsterdam'}});
  expect(screen.getByTestId('selection')).toHaveTextContent('Amsterdam||priority');
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
  const panel=screen.getByRole('dialog',{name:'Filters & sorteren'});
  fireEvent.change(within(panel).getByLabelText('Prioriteit'),{target:{value:'hoog'}});
  fireEvent.change(within(panel).getByLabelText('Sortering'),{target:{value:'newest'}});
  expect(screen.getByTestId('selection')).toHaveTextContent('Amsterdam||priority');
  fireEvent.click(within(panel).getByRole('button',{name:'Toepassen'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('Amsterdam|hoog|newest');
  expect(screen.getByRole('button',{name:'Filters en sorteren, 2 actief'})).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Verwijder filter Prioriteit: Hoog'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('Amsterdam||newest');
  fireEvent.click(screen.getByRole('button',{name:'Verwijder filter Sortering: Nieuwste eerst'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('Amsterdam||priority');
  fireEvent.click(screen.getByRole('button',{name:'Zoekopdracht wissen'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('||priority');
 });
 it('closing or resetting a draft does not change current filters before applying',()=>{
  render(<Harness/>);
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
  fireEvent.change(screen.getByLabelText('Prioriteit'),{target:{value:'hoog'}});
  fireEvent.click(screen.getByRole('button',{name:'Sluiten'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('||priority');
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren'}));
  expect(screen.getByLabelText('Prioriteit')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Prioriteit'),{target:{value:'hoog'}});
  fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren, 1 actief'}));
  fireEvent.click(screen.getByRole('button',{name:'Wissen'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('|hoog|priority');
  fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
  expect(screen.getByTestId('selection')).toHaveTextContent('||priority');
 });
});

function TaxonomyHarness(){
 const [parent,setParent]=useState('a');
 const [child,setChild]=useState('a1');
 const [multi,setMulti]=useState('[]');
 const [text,setText]=useState('');
 const children=(key:string)=>[{value:'',label:'Alle subtypes'},...(key==='a'?[{value:'a1',label:'A1'}]:[{value:'b1',label:'B1'}])];
 return <><CrmFilterToolbar search="" onSearch={()=>{}} searchLabel="Zoek" fields={[
 {id:'parent',label:'Type',value:parent,onChange:setParent,options:[{value:'',label:'Alles'},{value:'a',label:'A'},{value:'b',label:'B'}],resetFields:['child']},
 {id:'child',label:'Subtype',value:child,onChange:setChild,options:children(parent),draftOptions:d=>children(d.parent)},
 {id:'multi',label:'Herkomsten',kind:'multi',value:multi,defaultValue:'[]',options:[{value:'one',label:'Eén'},{value:'two',label:'Twee'}],onChange:setMulti},
 {id:'place',label:'Plaats',kind:'text',value:text,options:[],onChange:setText},
 ]}/><output data-testid="taxonomy">{parent}|{child}|{decodeFilterValues(multi).join(',')}|{text}</output></>;
}
describe('Shared CRM filter field variants',()=>{
 it('changes type, resets dependent draft, supports multiple options and free text without mutating until apply',()=>{
  render(<TaxonomyHarness/>);
  fireEvent.click(screen.getByRole('button',{name:'Filters en sorteren, 2 actief'}));
  fireEvent.change(screen.getByLabelText('Type'),{target:{value:'b'}});
  expect(screen.getByLabelText('Subtype')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Subtype'),{target:{value:'b1'}});
  fireEvent.click(screen.getByRole('checkbox',{name:'Eén'}));
  fireEvent.click(screen.getByRole('checkbox',{name:'Twee'}));
  fireEvent.change(screen.getByRole('textbox',{name:'Plaats'}),{target:{value:'Tilburg'}});
  expect(screen.getByTestId('taxonomy')).toHaveTextContent('a|a1||');
  fireEvent.click(screen.getByRole('button',{name:'Toepassen'}));
  expect(screen.getByTestId('taxonomy')).toHaveTextContent('b|b1|one,two|Tilburg');
  fireEvent.click(screen.getByRole('button',{name:'Verwijder filter Type: B'}));
  expect(screen.getByTestId('taxonomy')).toHaveTextContent('||one,two|Tilburg');
  expect(decodeFilterValues(encodeFilterValues([1,'x']))).toEqual(['1','x']);
  fireEvent.click(screen.getByRole('button',{name:'Alles wissen'}));
  expect(screen.getByTestId('taxonomy')).toHaveTextContent('|||');
 });
});
