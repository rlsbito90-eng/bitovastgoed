import {describe,it,expect} from 'vitest';
import {meetConversie} from './conversie';
import type {Bezoek,KandidaatOptie} from './planning';
import type {Deal} from '@/data/mock-data';
import type {Bieding} from '@/lib/biedingen/types';
describe('Beschrijvende conversie',()=>{
 it('telt unieke kandidaattrajecten en alleen echte latere kopersbiedingen',()=>{
 const v={object_pipeline_id:'k',status:'afgerond',afgerond_op:'2026-12-05T10:00:00Z'} as Bezoek;
 const k={id:'k',objectId:'o',relatieId:'r'} as KandidaatOptie;
 const b={objectId:'o',relatieId:'r',richting:'van_koper',status:'ontvangen',bedrag:300000,bieddatum:'2026-12-06'} as Bieding;
 expect(meetConversie([v,v],[k],[b,b])).toMatchObject({meetbaar:1,metBod:1,percentage:100});
 expect(meetConversie([v],[k],[{...b,bieddatum:'2026-12-05'},{...b,status:'concept'},{...b,richting:'van_verkoper'}])).toMatchObject({meetbaar:1,metBod:0,percentage:0});
 expect(meetConversie([v],[],[b])).toMatchObject({afgerondeKandidaten:1,meetbaar:0,percentage:null});
 });
 it('telt alleen aantoonbaar afgeronde deals met latere werkelijke sluitdatum',()=>{
  const v={object_pipeline_id:'k',status:'afgerond',afgerond_op:'2026-12-05T10:00:00Z'} as Bezoek;
  const k={id:'k',objectId:'o',relatieId:'r'} as KandidaatOptie;
  const d={id:'d',objectId:'o',relatieId:'r',fase:'afgerond',closedAt:'2026-12-06T09:00:00Z'} as Deal;
  expect(meetConversie([v,v],[k],[],[d,d])).toMatchObject({metAfgerondeDeal:1,afgerondeDeals:1,dealPercentage:100});
  expect(meetConversie([v],[k],[],[{...d,closedAt:undefined},{...d,closedAt:'2026-12-04T10:00:00Z'},{...d,softDeletedAt:'2026-12-07'},{...d,relatieId:'anders'}])).toMatchObject({metAfgerondeDeal:0,afgerondeDeals:0,dealPercentage:0});
 });
});
