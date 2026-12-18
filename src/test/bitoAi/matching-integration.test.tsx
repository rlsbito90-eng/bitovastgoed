import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,cleanup } from '@testing-library/react';
import type { CrmObjectInput, CrmRelatieInput } from '@/lib/matching/rolMandaatAdapter';
vi.mock('@/lib/bitoAi/feature',()=>({BITO_AI_V1_ENABLED:true}));
vi.mock('@/components/bito-ai/BitoAiMatchingReview',()=>({default:({candidates}:any)=><div data-testid="ai-candidates">{candidates.map((c:any)=>c.id).join(',')}</div>}));
import { KandidaatVoorstellenR2 } from '@/components/pipeline/KandidaatVoorstellenR2';
afterEach(cleanup);
const object:CrmObjectInput={id:'obj',status:'beschikbaar',type:'wonen',propertyTypeId:'woning',vraagprijs:450000,plaats:'Breda',provincie:'Noord-Brabant',verkoperRelatieId:'seller'};
const koper=(id:string):CrmRelatieInput=>({id,type:'belegger',propertyTypeIds:['woning'],regio:['Noord-Brabant'],budgetMax:750000});
describe('native canonical matching pipeline remains authoritative for AI selection',()=>{
  it('never sends seller, already linked or rejected candidates into the AI selection',()=>{
    render(<KandidaatVoorstellenR2 object={object} relaties={['eligible','seller','linked','rejected'].map(koper)} zoekprofielen={[]} reedsGekoppeld={new Set(['linked'])} relatieNaam={id=>id} besluiten={{rejected:{status:'afgewezen'} as any}} besluitenGeladen={true} beoordelingenFout={null} onBeoordeel={vi.fn()} onHerstel={vi.fn()}/>);
    expect(screen.getByTestId('ai-candidates')).toHaveTextContent(/^eligible$/);
  });
  it('does not expose AI for unavailable objects or incomplete decisions',()=>{
    const props={object:{...object,status:'verkocht'},relaties:[koper('eligible')],zoekprofielen:[],reedsGekoppeld:new Set<string>(),relatieNaam:(id:string)=>id,besluiten:{},besluitenGeladen:true,beoordelingenFout:null,onBeoordeel:vi.fn(),onHerstel:vi.fn()};
    const {rerender}=render(<KandidaatVoorstellenR2 {...props}/>);
    expect(screen.queryByTestId('ai-candidates')).not.toBeInTheDocument();
    rerender(<KandidaatVoorstellenR2 {...props} object={object} besluitenGeladen={false}/>);
    expect(screen.queryByTestId('ai-candidates')).not.toBeInTheDocument();
  });
});
