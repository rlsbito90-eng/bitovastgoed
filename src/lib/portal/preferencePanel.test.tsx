import {describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import NotificationPreferences from '../../../portal/NotificationPreferences';
import type {PreferenceCommand,PreferenceState} from '../../../portal/preferenceContract';
const initial:PreferenceState={accountRevision:3,version:0,nieuwAanbod:false,weekoverzicht:false};
describe('Investor email preferences',()=>{
 it('loads authoritative preferences and saves only an explicit choice',async()=>{
  const request=vi.fn(async(cmd:PreferenceCommand)=>cmd.actie==='lezen'?initial:{accountRevision:cmd.accountRevision,version:cmd.version+1,nieuwAanbod:cmd.nieuwAanbod,weekoverzicht:cmd.weekoverzicht});
  render(<NotificationPreferences request={request}/>);
  const instant=await screen.findByRole('checkbox',{name:/Nieuw investeringsaanbod/});
  const digest=screen.getByRole('checkbox',{name:/Wekelijks aanbodoverzicht/});
  expect(instant).not.toBeChecked();expect(digest).not.toBeChecked();
  expect(screen.getByRole('button',{name:'Voorkeuren opslaan'})).toBeDisabled();
  fireEvent.click(digest);
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Voorkeuren opslaan'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith({actie:'opslaan',...initial,weekoverzicht:true}));
  expect(await screen.findByText('Je voorkeuren zijn opgeslagen.')).toBeTruthy();
 });
 it('clears unconfirmed state after a failed save, requiring a fresh read',async()=>{
  const request=vi.fn(async(cmd:PreferenceCommand)=>{if(cmd.actie==='opslaan')throw Error('conflict');return initial;});
  render(<NotificationPreferences request={request}/>);
  fireEvent.click(await screen.findByRole('checkbox',{name:/Nieuw investeringsaanbod/}));
  fireEvent.click(screen.getByRole('button',{name:'Voorkeuren opslaan'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Wijziging niet bevestigd');
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Opnieuw laden'}));
  expect(await screen.findByRole('checkbox',{name:/Nieuw investeringsaanbod/})).not.toBeChecked();
 });
});
