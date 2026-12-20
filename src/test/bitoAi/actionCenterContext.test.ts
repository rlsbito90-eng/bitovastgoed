import {describe,it,expect} from 'vitest';
import {buildActionCenterContext} from '@/lib/bitoAi/actionCenterContext';
import type {ActionRow} from '@/lib/dashboard/actionCenter';
import type {Taak} from '@/data/mock-data';
const row=(id:string,over:Partial<ActionRow>={}):ActionRow=>({id,objectId:'private-object-id',title:'Private Adres 123',label:'Private kandidaat',detail:'Private bedrag 123456',state:'required',hard:false,taskId:null,inWorklist:false,verifyLink:false,...over});
const work={achterstallig:[],doorgeschoven:[],vandaag:[]};
describe('canonical action center AI context',()=>{
 it('excludes scheduled, waiting, parked and exact worklist tasks',()=>{
  const result=buildActionCenterContext([row('bid:1'),row('candidate:2',{state:'planned'}),row('candidate:3',{state:'waiting'}),row('object:4',{state:'parked'}),row('candidate:5',{taskId:'t'}),row('candidate:6',{inWorklist:true})],{...work,vandaag:[{id:'t'} as Taak]});
  expect(result.total).toBe(1);expect(result.counts).toMatchObject({bieding:1,kandidaat:0,dossier:0});expect(result.tasks.vandaag).toBe(1);
 });
 it('groups signals by dossier, prioritizes hard deadlines and avoids duplicate source rows',()=>{
  const result=buildActionCenterContext([row('bid:1',{objectId:'a'}),row('validity:2',{objectId:'b',hard:true}),row('bid:3',{objectId:'b'}),row('bid:3',{objectId:'b'})],work);
  expect(result.labels.map(x=>x.id)).toEqual(['b','a']);expect(result.total).toBe(2);expect(result.counts.bieding).toBe(2);expect(result.text).toContain('"hardeDeadline": true');
 });
 it('never sends source IDs, addresses, notes or task text',()=>{
  const result=buildActionCenterContext([row('bid:private-id')],work);
  for(const privateText of ['private-id','private-object-id','Private Adres','Private kandidaat','Private bedrag','123456'])expect(result.text).not.toContain(privateText);
  expect(result.labels[0].title).toBe('Private Adres 123');
 });
 it('does not prepare a prompt without current work',()=>{expect(buildActionCenterContext([row('bid:1',{state:'parked'})],work).text).toBeNull();});
});
