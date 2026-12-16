// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import {describe,expect,it} from 'vitest';
import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import DashboardKengetallen from './DashboardKengetallen';

const renderKpi = (gerealiseerdeCourtage:number|null) => render(
 <MemoryRouter><DashboardKengetallen aanbodvolume={{totaal:1000000,zonderVraagprijs:2} as ComponentProps<typeof DashboardKengetallen>['aanbodvolume']} courtage={20000} objectenZonderFee={1} actieveObjecten={3} achterstallig={2} gerealiseerdeCourtage={gerealiseerdeCourtage} gerealiseerdJaar={2026}/></MemoryRouter>
);
describe('Dashboard cockpit KPI',()=>{
 it('combines active count and volume and distinguishes realized fee from expected',()=>{
  renderKpi(15000);
  expect(screen.getByText('3 actieve objecten')).toBeTruthy();
  expect(screen.getByText('Verwachte courtage')).toBeTruthy();
  expect(screen.getByText('Gerealiseerde courtage').closest('a')?.getAttribute('href')).toBe('/rapportage');
  expect(screen.getByText(/2026 · niet gelijk aan ontvangen betaling/)).toBeTruthy();
 });
 it('does not present unknown realized fee as zero',()=>{
  renderKpi(null);
  expect(screen.getByText('Gerealiseerde courtage').closest('a')?.textContent).toContain('—');
 });
});
