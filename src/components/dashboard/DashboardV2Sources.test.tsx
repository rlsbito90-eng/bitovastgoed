// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import DashboardObjectPipeline from './DashboardObjectPipeline';
import DashboardFeeMonths from './DashboardFeeMonths';
import DashboardKengetallen from './DashboardKengetallen';
import type {FeeProjection} from '@/lib/dashboard/dashboardV2SourceProof';
const fees:FeeProjection={version:1,year:2026,throughMonth:3,expectedCents:10000,realizedCents:5000,monthlyCents:[5000,0,0,0,0,0,0,0,0,0,0,0],realizedMissing:0,activeWithoutFee:1};
describe('dashboard V2 proof-backed cards',()=>{
  it('pipeline renders configured stages including true zero and unassigned',()=>{
    render(<MemoryRouter><DashboardObjectPipeline projection={{version:1,activeObjects:2,stages:[{id:'one',label:'Aanbod',count:1},{id:'two',label:'Biedingen',count:0}],unassigned:1}} status="klaar"/></MemoryRouter>);
    expect(screen.getByText('Aanbod')).toBeTruthy();expect(screen.getByText('Biedingen')).toBeTruthy();expect(screen.getByText('0')).toBeTruthy();expect(screen.getByText('Niet ingedeeld')).toBeTruthy();
  });
  it('failed pipeline or fee source never presents stale values',()=>{
    render(<MemoryRouter><DashboardObjectPipeline projection={null} status="fout"/><DashboardFeeMonths projection={fees} status="fout"/></MemoryRouter>);
    expect(screen.getAllByRole('status')).toHaveLength(2);expect(screen.queryByTestId('dashboard-v2-fee-months')).toBeNull();
  });
  it('monthly graph only shows elapsed/current months and distinguishes realized from received',()=>{
    render(<MemoryRouter><DashboardFeeMonths projection={fees} status="klaar"/></MemoryRouter>);
    expect(screen.getByText('jan')).toBeTruthy();expect(screen.getByText('mrt')).toBeTruthy();expect(screen.queryByText('apr')).toBeNull();expect(screen.getByText(/niet hetzelfde als ontvangen/)).toBeTruthy();
  });
  it('stale numbers are hidden even if passed after a failure',()=>{
    render(<MemoryRouter><DashboardKengetallen aanbodvolume={{totaal:100,zonderVraagprijs:0}} courtage={100} objectenZonderFee={0} actieveObjecten={1} gerealiseerdeCourtage={50} gerealiseerdJaar={2026} coreStatus="fout" feeStatus="fout"/></MemoryRouter>);
    expect(screen.getAllByText('—')).toHaveLength(4);
  });
});
