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
 it('shows a full-width volume hero and separate active count, expected and realized fee',()=>{
  renderKpi(15000);
  const hero=screen.getByTestId('dashboard-aanbodvolume-hero');
  expect(hero.className).toContain('col-span-full');
  expect(hero.textContent).toMatch(/1[.\s]000[.\s]000/);
  expect(screen.getByText('Actieve objecten').closest('a')?.textContent).toContain('3');
  expect(hero.textContent).not.toContain('3 actieve objecten');
  expect(screen.getAllByRole('link')).toHaveLength(5);
  expect(screen.getByText('Verwachte courtage')).toBeTruthy();
  expect(screen.getByText('Gerealiseerde courtage').closest('a')?.getAttribute('href')).toBe('/rapportage');
  expect(screen.getByText(/2026 · niet gelijk aan ontvangen betaling/)).toBeTruthy();
 });
 it('does not present unknown realized fee as zero',()=>{
  renderKpi(null);
  expect(screen.getByText('Gerealiseerde courtage').closest('a')?.textContent).toContain('—');
 });
});
