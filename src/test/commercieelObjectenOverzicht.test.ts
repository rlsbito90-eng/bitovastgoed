import { describe, expect, it } from 'vitest';
import { bar, factor, displayFee, relevantOffer, overviewStage } from '@/lib/objecten/commercieelOverzicht';
import type { Bieding } from '@/lib/biedingen/types';
import type { UnifiedFeeRecord } from '@/lib/lifecycle/feeReporting';
import { byNumber } from '@/lib/sorting/comparators';

const today = '2026-11-30';
const o = { vraagprijs: 310000, huurinkomsten: 13330 };
const row: UnifiedFeeRecord = { objectId:'o',feeSource:'object',pipelineFee:6200,realizedFee:0,objectForecastFeeReference:6200 };
const offer = (patch: Partial<Bieding> = {}): Bieding => ({
  id:'1',objectId:'o',relatieId:'a',bedrag:270000,currency:'EUR',bieddatum:'2026-11-28',
  createdAt:'2026-11-28T12:00:00Z',updatedAt:'2026-11-28T12:00:00Z',status:'ontvangen',
  richting:'van_koper',offerType:'openingsbod',financieringsvoorbehoud:'onbekend',ddVoorbehoud:'onbekend',
  isBestOffer:false,isFinalOffer:false,...patch,
});
describe('commercieel objectenoverzicht', () => {
  it('berekent BAR en factor uitsluitend op vraagprijs en bruto jaarhuur', () => {
    expect(bar(o)).toBeCloseTo(4.3);
    expect(factor(o)).toBeCloseTo(23.2558);
    expect(bar({vraagprijs:0,huurinkomsten:100})).toBeUndefined();
    expect(factor({vraagprijs:100,huurinkomsten:0})).toBeUndefined();
    expect(bar({vraagprijs:100})).toBeUndefined();
  });
  it('gebruikt dezelfde defaultfase als Dealflow en respecteert opgeslagen fase', () => {
    const stages=[{id:'b',slug:'onderhandeling',name:'Onderhandeling',sortOrder:90},{id:'a',slug:'lead',name:'Lead',sortOrder:10}];
    expect(overviewStage({},stages)?.id).toBe('a');
    expect(overviewStage({pipelineStageId:'b'},stages)?.id).toBe('b');
    expect(overviewStage({pipelineStageId:'unknown'},stages)).toBeUndefined();
  });
  it('sorteert ontbrekende rendementen achteraan', () => {
    expect([{},o,{vraagprijs:100,huurinkomsten:10}].sort(byNumber(bar,'desc'))).toEqual([{vraagprijs:100,huurinkomsten:10},o,{}]);
    expect([{},o,{vraagprijs:100,huurinkomsten:10}].sort(byNumber(factor,'asc'))).toEqual([{vraagprijs:100,huurinkomsten:10},o,{}]);
  });
  it('berekent de procentuele prognose op een bod, anders vraagprijs', () => {
    expect(displayFee(o,row,2,undefined,offer(),true)).toMatchObject({amount:5400,percentage:2,basis:'Bod',bidAmount:270000});
    expect(displayFee(o,row,2,undefined,undefined,true)).toMatchObject({amount:6200,basis:'Vraagprijs'});
    expect(displayFee(o,row,2,undefined,offer({bodKarakter:'indicatief'}),true)?.basis).toBe('Indicatief bod');
  });
  it('behoudt vaste fees en toont afwijkende opgeslagen prognose apart', () => {
    expect(displayFee(o,row,undefined,undefined,offer(),true)).toEqual({amount:6200,basis:'Vaste/prognosefee'});
    expect(displayFee(o,{...row,objectForecastFeeReference:5000},2,undefined,offer(),true)).toMatchObject({amount:5400,basis:'Bod',storedAmount:5000});
    expect(displayFee(o,{...row,objectForecastFeeReference:5400},2,undefined,offer(),true)).toMatchObject({amount:5400,basis:'Bod'});
    expect(displayFee(o,{...row,objectForecastFeeReference:5400},2,undefined,undefined,true)).toMatchObject({amount:6200,basis:'Vraagprijs',storedAmount:5400});
    expect(displayFee(o,{...row,objectForecastFeeReference:0},undefined,undefined,offer(),true)?.amount).toBe(0);
  });
  it('laat concrete dealfee en gerealiseerde fee voorgaan', () => {
    const deal:UnifiedFeeRecord = {...row,feeSource:'deal',dealFeeReference:5000,dealId:'d'};
    expect(displayFee(o,deal,2,1.5,offer(),true)).toEqual({amount:5000,percentage:1.5,basis:'Dealfee'});
    expect(displayFee(o,{...deal,realizedAt:today},2,1.5,offer(),true)?.basis).toBe('Gerealiseerd');
    expect(displayFee(o,{...deal,dealFeeReference:undefined},2,undefined,offer(),true)?.amount).toBeUndefined();
  });
  it('verzint geen ontbrekende gegevens en herberekent archief niet', () => {
    expect(displayFee({}, {...row,objectForecastFeeReference:undefined},undefined,undefined,undefined,true)).toBeUndefined();
    expect(displayFee(o,row,2,undefined,offer(),false)).toEqual({amount:6200,basis:'Opgeslagen prognose'});
    expect(displayFee({...o,isArchived:true},row,2,undefined,offer(),true)?.amount).toBe(6200);
  });
  it('kiest gemarkeerd beste geldige bod, anders hoogste actuele koperbod', () => {
    const high=offer({id:'2',relatieId:'b',bedrag:290000});
    expect(relevantOffer([offer(),high],today)?.id).toBe('2');
    expect(relevantOffer([offer({isBestOffer:true}),high],today)?.id).toBe('1');
    expect(relevantOffer([offer(),offer({id:'3',relatieId:'c',richting:'van_verkoper',bedrag:300000})],today)?.id).toBe('1');
  });
  it.each(['afgewezen','ingetrokken','verlopen'] as const)('heractiveert geen oud bod bij %s', status => {
    expect(relevantOffer([offer(),offer({id:'2',status,bieddatum:today})],today)).toBeUndefined();
  });
  it('negeert verlopen geldigheid, concept, vreemde valuta en intern voorstel', () => {
    expect(relevantOffer([offer({geldigTot:'2026-11-29'})],today)).toBeUndefined();
    expect(relevantOffer([offer({status:'concept'})],today)).toBeUndefined();
    expect(relevantOffer([offer({currency:'USD'})],today)).toBeUndefined();
    expect(relevantOffer([offer({richting:'intern'})],today)).toBeUndefined();
    expect(relevantOffer([offer({geldigTot:today})],today)?.id).toBe('1');
  });
  it('geaccepteerd bod of tegenvoorstel gaat voor een hoger open bod', () => {
    const accepted=offer({id:'2',richting:'van_verkoper',status:'geaccepteerd',bedrag:285000});
    expect(relevantOffer([accepted,offer({relatieId:'b',bedrag:300000,isBestOffer:true})],today)?.id).toBe('2');
    expect(displayFee(o,row,2,undefined,accepted,true)).toMatchObject({amount:5700,basis:'Geaccepteerd bod'});
  });
});
