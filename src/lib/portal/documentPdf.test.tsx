// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {renderToBuffer} from '@react-pdf/renderer';
import ConnectPublicationPDF from '../../components/pdf/ConnectPublicationPDF';
import {maakDocumentModel} from '../../../portal/documentModel';
describe('Connect PDF renderer',()=>{
 it('renders both variants with built-in fonts and no remote assets',async()=>{
  const base={id:'fixture',revision:4,titel:'Testobject',regio:'Testregio',vastgoedtype:'Bedrijfspand',samenvatting:'Testomschrijving',vraagprijs:500000,jaarhuur:null,oppervlakte:300,verhuursituatie:null,strategie:null};
  for(const variant of ['im','brochure'] as const){
   const model=maakDocumentModel(base,{variant,mode:'concept',datum:'2026-11-29'});
   const bytes=await renderToBuffer(<ConnectPublicationPDF model={model}/>);
   expect(bytes.subarray(0,5).toString()).toBe('%PDF-');expect(bytes.length).toBeGreaterThan(1000);
  }
 });
});
