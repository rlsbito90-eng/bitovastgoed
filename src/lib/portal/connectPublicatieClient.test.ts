import {describe,it,expect,vi} from 'vitest';
import {maakConnectPublicatieClient} from './connectPublicatieClient';
const objectId='00000000-0000-4000-8000-000000000001';
const other='00000000-0000-4000-8000-000000000002';
const base={ok:true,objectId,concept:null,relatieOpties:[],accountOpties:[]};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
describe('internal Connect publication client',()=>{
 it('requests only internal endpoint with current token and no cache',async()=>{
  const send=vi.fn(async()=>response(base));
  const client=maakConnectPublicatieClient(async()=>'internal-token',send as typeof fetch);
  expect(await client.lees(objectId)).toEqual(base);
  expect(send).toHaveBeenCalledWith('/api/internal/connect/publicatie',expect.objectContaining({method:'POST',cache:'no-store',credentials:'omit',redirect:'error',body:JSON.stringify({objectId,actie:'lezen'}),headers:expect.objectContaining({Authorization:'Bearer internal-token'})}));
 });
 it('fails closed for no token, wrong object, unavailable backend or malformed response',async()=>{
  const send=vi.fn(async()=>response({...base,objectId:other}));
  await expect(maakConnectPublicatieClient(async()=>null,send as typeof fetch).lees(objectId)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  const client=maakConnectPublicatieClient(async()=>'token',send as typeof fetch);
  await expect(client.lees(objectId)).rejects.toThrow();
  send.mockResolvedValue(response(base,503));await expect(client.lees(objectId)).rejects.toThrow();
  send.mockResolvedValue(response({...base,unexpected:'internal'}));await expect(client.lees(objectId)).rejects.toThrow();
 });
 it('does not assume a create succeeded without a persisted concept',async()=>{
  const send=vi.fn(async()=>response(base));
  await expect(maakConnectPublicatieClient(async()=>'token',send as typeof fetch).voerUit(objectId,{actie:'aanmaken'})).rejects.toThrow();
 });
});
