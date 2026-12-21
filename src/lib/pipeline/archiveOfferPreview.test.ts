import { describe,expect,it } from 'vitest';
import { archiveOfferPreview } from './archiveOfferPreview';
import type { Bieding } from '@/lib/biedingen/types';
const b=(patch:Partial<Bieding>={}):Bieding=>({id:'1',objectId:'o',relatieId:'r',bedrag:100,bieddatum:'2026-01-02',createdAt:'2026-01-02T10:00:00Z',updatedAt:'2026-12-01T10:00:00Z',currency:'EUR',status:'ontvangen',richting:'van_koper',offerType:'indicatief',bodKarakter:'indicatief',financieringsvoorbehoud:'onbekend',ddVoorbehoud:'onbekend',isBestOffer:false,isFinalOffer:false,...patch});
describe('Archive offer preview',()=>{
 it('plans only open statuses with original status, no changes to accepted/rejected/withdrawn/expired or other objects',()=>{
  const statuses=['concept','ontvangen','in_behandeling','tegenvoorstel_gedaan','aangepast_bod_gevraagd','geaccepteerd','afgewezen','ingetrokken','verlopen'] as const;
  const bids=statuses.map((status,i)=>b({id:String(i),status}));
  bids.push(b({id:'outside',objectId:'other'}));
  const before=JSON.stringify(bids);
  expect(archiveOfferPreview('o',true,bids).close).toEqual(statuses.slice(0,5).map((status,i)=>({id:String(i),objectId:'o',relatieId:'r',originalStatus:status,proposedStatus:'afgesloten_archief'})));
  expect(JSON.stringify(bids)).toBe(before);
 });
 it('keeps latest buyer separate from most recent actual external proposal, even after rejection or withdrawal',()=>{
  const rows=[b({id:'earlier',bedrag:900,bieddatum:'2026-01-01',updatedAt:'2026-12-21T00:00:00Z'}),
    b({id:'buyer',bedrag:100,status:'afgewezen',bieddatum:'2026-01-02'}),b({id:'seller',richting:'van_verkoper',bieddatum:'2026-01-03'}),
    b({id:'draft',status:'concept',bieddatum:'2026-01-04'}),b({id:'internal',richting:'intern',bieddatum:'2026-01-05'})];
  const result=archiveOfferPreview('o',true,rows);
  expect(result.lastBuyer).toEqual({bid:rows[1],order:'bid-date'});
  expect(result.lastExternal).toEqual({bid:rows[2],order:'bid-date'});
 });
 it('labels same-day registration order, never guesses if timing or source is incomplete',()=>{
  const earlier=b({id:'earlier',createdAt:'2026-01-02T08:00:00Z'});
  const later=b({id:'later',createdAt:'2026-01-02T09:00:00Z'});
  expect(archiveOfferPreview('o',true,[later,earlier]).lastBuyer).toEqual({bid:later,order:'registration'});
  expect(archiveOfferPreview('o',true,[later,b({id:'missing',createdAt:''})]).lastBuyer.order).toBe('unknown');
  expect(archiveOfferPreview('o',true,[later,b({id:'same',createdAt:later.createdAt})]).lastBuyer.order).toBe('unknown');
  expect(archiveOfferPreview('o',true,[later,b({id:'missing-day',bieddatum:''})]).lastBuyer.order).toBe('unknown');
  expect(archiveOfferPreview('o',true,[]).lastBuyer.order).toBe('none');
  expect(archiveOfferPreview('o',false,[later])).toMatchObject({complete:false,close:[],lastBuyer:{bid:null,order:'unknown'}});
 });
});
