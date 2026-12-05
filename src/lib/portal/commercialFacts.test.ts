import {describe,it,expect} from 'vitest';
import {projectPresentatie,gecontroleerdeRendementen} from '../../../portal/presentatie';
import {maakDocumentModel} from '../../../portal/documentModel';
const inhoud={id:'fixture',revision:1,titel:'Test',regio:'Test',vastgoedtype:'Bedrijfspand',samenvatting:'Test',vraagprijs:500000,jaarhuur:35000,oppervlakte:300,verhuursituatie:null,strategie:null};
const p=projectPresentatie({prijsconditie:'k.k.',huurgrondslag:'contractueel',peildatum:'2026-11-29',rendementsbasisBevestigd:true,vergunningstatus:'Niet vergund'})!;
describe('commercial facts',()=>{
 it('shares reviewed yield basis between presentation and document',()=>{
  const r=gecontroleerdeRendementen(inhoud,p);expect(r?.bar).toBe('7%');expect(r?.factor).toBe('14,29×');
  const m=maakDocumentModel({...inhoud,presentatie:p},{variant:'brochure',mode:'vrijgegeven',datum:'2026-11-29'});
  expect(m.kerncijfers).toContainEqual({label:'BAR',waarde:r?.bar});expect(m.kenmerken).toContainEqual({label:'Vergunningstatus',waarde:'Niet vergund'});
 });
 it('does not show BAR or factor with indicative rent, absent review or unknown price condition',()=>{
  expect(gecontroleerdeRendementen(inhoud,{...p,huurgrondslag:'indicatief'})).toBeNull();
  expect(gecontroleerdeRendementen(inhoud,{...p,rendementsbasisBevestigd:false})).toBeNull();
  expect(gecontroleerdeRendementen(inhoud,{...p,prijsconditie:null})).toBeNull();
 });
});
