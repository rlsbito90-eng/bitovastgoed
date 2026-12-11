// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import BrokerageForecastPlanner from './BrokerageForecastPlanner';
import {buildBrokerageForecast} from '@/lib/lifecycle/brokerageForecast';
import {summarizeUnifiedFees} from '@/lib/lifecycle/feeReporting';
afterEach(cleanup);
describe('net Bito fee forecast',()=>{
 it('maps gross 1.5% and half share to exact net 0.75%, only counts net',()=>{
  const x=buildBrokerageForecast({value:2500000,totalBp:150,bitoShareBp:5000,payer:'verkoper'})!;
  expect(x.percentage).toBe(.75);expect(x.bedrag).toBe(18750);expect(x.structuur).toContain('verkoperfee');expect(x.structuur).toContain('geen contractueel akkoord');
  expect(summarizeUnifiedFees([{objectId:'a',feeSource:'object',pipelineFee:x.bedrag,realizedFee:0}],2026).pipelineBedrag).toBe(18750);
  expect(summarizeUnifiedFees([{objectId:'a',feeSource:'deal',pipelineFee:16000,realizedFee:0,objectForecastFeeReference:x.bedrag}],2026).pipelineBedrag).toBe(16000);
 });
 it('keeps amount without silently rounding effective percentage, rejects missing basis',()=>{
  const x=buildBrokerageForecast({value:2500000,totalBp:75,bitoShareBp:5000,payer:'koper'})!;
  expect(x.percentage).toBeUndefined();expect(x.bedrag).toBe(9375);
  expect(buildBrokerageForecast({value:0,totalBp:150,bitoShareBp:10000,payer:'koper'})).toBeNull();
  expect(buildBrokerageForecast({value:500000,totalBp:200,bitoShareBp:NaN,payer:'koper'})).toBeNull();
 });
 it('requires explicit payer and replacement consent, applies draft not a database write',()=>{
  const apply=vi.fn();render(<BrokerageForecastPlanner price={2500000} hasExisting onApply={apply}/>);
  fireEvent.click(screen.getByText('Courtageprognose berekenen'));
  fireEvent.click(screen.getByRole('button',{name:'Staffeladvies toepassen'}));
  const btn=screen.getByRole('button',{name:'Overnemen in prognoseconcept'});
  expect(btn).toBeDisabled();fireEvent.change(screen.getByLabelText('Betalingsplichtige'),{target:{value:'verkoper'}});
  fireEvent.click(screen.getByLabelText('Samenwerking met andere adviseur'));
  fireEvent.change(screen.getByLabelText('Aandeel Bito in courtage (%)'),{target:{value:'50'}});
  expect(btn).toBeDisabled();fireEvent.click(screen.getByLabelText(/Ik wil de huidige prognosevelden/));expect(btn).not.toBeDisabled();
  fireEvent.click(btn);expect(apply).toHaveBeenCalledOnce();expect(apply.mock.calls[0][0]).toMatchObject({percentage:.75,bedrag:18750});expect(btn).toBeDisabled();
 });
});
