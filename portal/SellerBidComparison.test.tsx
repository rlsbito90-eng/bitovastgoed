// @vitest-environment jsdom
import {render,screen} from '@testing-library/react';
import {describe,it,expect} from 'vitest';
import SellerBidComparison,{deadlinePassed,comparableBid} from './SellerBidComparison';
import {sellerBid} from './sellerDashboardContract';
const b=sellerBid.parse({referentie:'B-1',bedrag:1000000,status:'formeel',details:{karakter:'formeel',processtatus:'in_behandeling',bieddatum:'2026-12-01',geldigTot:'2027-01-15',geldigTotTijd:'17:00',levering:null,financiering:'ja',dd:'geen',prijsconditie:'k.k.'}});
describe('structured seller bids',()=>{
 it('distinguishes formal from unconditional and renders missing facts explicitly',()=>{render(<SellerBidComparison bids={[b]}/>);expect(screen.getByText('Formeel')).toBeTruthy();expect(screen.getByText('Ja')).toBeTruthy();expect(screen.getByText('Geen')).toBeTruthy();expect(screen.getByText('Niet gespecificeerd')).toBeTruthy()});
 it('checks deadline in Amsterdam without inventing time for date-only bids',()=>{expect(deadlinePassed(b,new Date('2027-01-15T16:00:00Z'))).toBe(true);expect(comparableBid(b,new Date('2027-01-15T15:59:00Z'))).toBe(true);expect(deadlinePassed({...b,details:{...b.details!,geldigTotTijd:null}},new Date('2027-01-15T23:00:00+01:00'))).toBe(false);expect(comparableBid({...b,status:'afgewezen'},new Date('2027-01-15T12:00:00Z'))).toBe(false)});
 it('rejects private information or unrecognized conditions',()=>{expect(sellerBid.safeParse({...b,details:{...b.details,buyerName:'private'}}).success).toBe(false);expect(sellerBid.safeParse({...b,details:{...b.details,dd:'internal'}}).success).toBe(false)});
});
