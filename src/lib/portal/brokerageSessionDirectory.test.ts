import {describe,it,expect,vi} from 'vitest';
import {loadBrokerageDirectory,type BrokerageDirectoryReader} from './brokerageSessionDirectory';
const id=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=(n:number)=>({id:id(n),bedrijfsnaam:'Relatie '+n,contactpersoon:null,soft_deleted_at:null});
describe('session directory completeness',()=>{
 it('loads all pages instead of silently truncating',async()=>{
  const rows=Array.from({length:501},(_,i)=>row(i+1));
  const read=vi.fn<BrokerageDirectoryReader>(async(table,offset,limit)=>table==='relaties'?{data:rows.slice(offset,offset+limit),count:rows.length}:{data:[],count:0});
  const result=await loadBrokerageDirectory(read,new AbortController().signal);
  expect(result.relations).toHaveLength(501);
  expect(read.mock.calls.some(c=>c[0]==='relaties'&&c[1]===500)).toBe(true);
 });
 it('rejects truncation, duplicate IDs, changed counts and unexpected fields',async()=>{
  for(const result of [{data:[row(1)],count:2},{data:[row(1),row(1)],count:2},{data:[{...row(1),private:'unexpected'}],count:1},{data:[],count:20001}]){
   const read:BrokerageDirectoryReader=async table=>table==='relaties'?result:{data:[],count:0};
   await expect(loadBrokerageDirectory(read,new AbortController().signal)).rejects.toThrow();
  }
  const read:BrokerageDirectoryReader=async(table,offset)=>table==='relaties'?offset?{data:[row(501)],count:502}:{data:Array.from({length:500},(_,i)=>row(i+1)),count:501}:{data:[],count:0};
  await expect(loadBrokerageDirectory(read,new AbortController().signal)).rejects.toThrow('Onvolledige dossierlijst');
 });
 it('does not return an aborted response',async()=>{
  const ctrl=new AbortController();
  const read:BrokerageDirectoryReader=async()=>{ctrl.abort();return {data:[],count:0};};
  await expect(loadBrokerageDirectory(read,ctrl.signal)).rejects.toThrow('Sessie gewijzigd');
 });
});
