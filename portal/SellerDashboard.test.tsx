// @vitest-environment jsdom
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect} from 'vitest';
import SellerDashboard from './SellerDashboard';
const dossier={id:'10000000-0000-4000-8000-000000000001',titel:'Fictief bedrijfsgebouw',regio:'Brabant',vraagprijs:1250000,status:'gepubliceerd',interesse:4,bezichtigingen:2,biedingen:[{referentie:'B-1',bedrag:1180000,status:'indicatief'}],documenten:[{titel:'Objectinformatie',status:'ontvangen'}]};
describe('seller dashboard UI, isolated fixtures',()=>{
 it('opens only loaded dossier, then clears on session change',async()=>{const load=async()=>({items:[dossier]});const {rerender}=render(<SellerDashboard load={load} sessionKey="a"/>);fireEvent.click(await screen.findByRole('button',{name:'Bekijk verkoopdossier: Fictief bedrijfsgebouw'}));expect(await screen.findByText('Objectinformatie')).toBeTruthy();expect(screen.getByText('B-1 · indicatief')).toBeTruthy();rerender(<SellerDashboard load={async()=>({items:[]})} sessionKey="b"/>);expect(screen.queryByText('Fictief bedrijfsgebouw')).toBeNull();await screen.findByText('Er zijn geen dossiers voor jou vrijgegeven.')});
 it('fails closed if response includes unexpected data',async()=>{render(<SellerDashboard load={async()=>({items:[{...dossier,buyerName:'private'}]})} sessionKey="a"/>);await screen.findByRole('alert');expect(screen.queryByText('Fictief bedrijfsgebouw')).toBeNull()});
 it('clears stale response after switch',async()=>{let finish:(v:unknown)=>void=()=>{};const delayed=()=>new Promise<unknown>(r=>{finish=r});const {rerender}=render(<SellerDashboard load={delayed} sessionKey="a"/>);await waitFor(()=>expect(screen.getByRole('status')).toBeTruthy());rerender(<SellerDashboard load={async()=>({items:[]})} sessionKey="b"/>);await screen.findByText('Er zijn geen dossiers voor jou vrijgegeven.');finish({items:[dossier]});expect(screen.queryByText('Fictief bedrijfsgebouw')).toBeNull()});
});
