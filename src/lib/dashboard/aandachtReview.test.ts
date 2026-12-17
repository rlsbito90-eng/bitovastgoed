import {describe,it,expect} from 'vitest';
import {bepaalAandacht,type AandachtInvoer} from './aandacht';
import {verdeelAandacht,reviewDatumGeldig,prepareAandachtReview,type AandachtReview} from './aandachtReview';
const now=new Date('2026-12-17T10:00:00+01:00');
const basis:AandachtInvoer={objecten:[{id:'o',titel:'Object A',status:'beschikbaar',datumToegevoegd:'2026-11-01'}],kandidaten:[],biedingen:[],contactMoments:[],taken:[],matches:[],aantalZoekprofielen:0,toonGepland:true};
const bieding:AandachtInvoer['biedingen'][number]={id:'b',objectId:'o',relatieId:'r',bedrag:300000,bieddatum:'2026-12-16',status:'ontvangen',richting:'van_koper',geldigTot:'2026-12-24',geldigTotTijd:'17:00',createdAt:'2026-12-16T10:00:00Z',updatedAt:'2026-12-16T10:00:00Z'};
const open={...basis,biedingen:[bieding],kandidaten:[{objectId:'o',relatieId:'r',pipelineFase:'onderhandeling',createdAt:'2026-12-16'}]};
const review=(i:ReturnType<typeof bepaalAandacht>['items'][number],over:Partial<AandachtReview>={}):AandachtReview=>({objectId:i.objectId,sleutel:i.beoordeling!.sleutel,mode:'wachten',reviewOn:'2026-12-20',reason:'Reactie verkoper',...over});
describe('Aandacht afhandeling',()=>{
 it('heropent bij een nieuw betekenisvol contactmoment op dezelfde dag, niet bij systeemlog',()=>{
  const contact={id:'c1',objectId:'o',momentDate:'2026-12-17',momentTime:'08:00',isSystem:false};
  const source={...open,contactMoments:[contact]};
  const raw=bepaalAandacht(source,now),r=review(raw.items[0]);
  expect(verdeelAandacht(raw,[r],now).beheerst).toHaveLength(1);
  const added={...contact,id:'c2',momentTime:'09:00'};
  expect(verdeelAandacht(bepaalAandacht({...source,contactMoments:[contact,added]},now),[r],now).items).toHaveLength(1);
  expect(verdeelAandacht(bepaalAandacht({...source,contactMoments:[contact,{...added,isSystem:true}]},now),[r],now).beheerst).toHaveLength(1);
 });
 it('weigert verouderde dialoog, urgent uitstel, dubbele beoordeling en heropening zonder huidige review',()=>{
  const raw=bepaalAandacht(open,now),r=review(raw.items[0]);
  expect(prepareAandachtReview(raw,[],r,now)).toEqual(r);
  expect(()=>prepareAandachtReview(raw,[r],r,now)).toThrow();
  expect(()=>prepareAandachtReview(raw,[],{...r,sleutel:'old'},now)).toThrow();
  expect(()=>prepareAandachtReview(raw,[],{...r,reviewOn:'2026-12-24'},now)).toThrow();
  const reopen={...r,mode:'heropenen' as const,reviewOn:null,reason:''};
  expect(prepareAandachtReview(raw,[r],reopen,now)).toEqual(reopen);
  expect(()=>prepareAandachtReview(raw,[],reopen,now)).toThrow();
  const changed=bepaalAandacht({...open,biedingen:[{...bieding,bedrag:320000}]},now);
  expect(()=>prepareAandachtReview(changed,[r],reopen,now)).toThrow();
 });
 it('afwachten haalt een object uit actie vereist zonder bod af te sluiten; controledag heropent',()=>{
  const a=bepaalAandacht(open,now),r=review(a.items[0]);
  const result=verdeelAandacht(a,[r],now);
  expect(result.items).toHaveLength(0);expect(result.beheerst[0].mode).toBe('wachten');
  expect(verdeelAandacht(bepaalAandacht(open,new Date('2026-12-20T12:00:00')), [r],new Date('2026-12-20T12:00:00')).items).toHaveLength(1);
 });
 it('een gewijzigd bod of tweede open bod doorbreekt de tijdelijke beoordeling',()=>{
  const r=review(bepaalAandacht(open,now).items[0]);
  for(const biedingen of [[{...bieding,bedrag:310000}],[bieding,{...bieding,id:'b2'}]]){
   expect(verdeelAandacht(bepaalAandacht({...open,biedingen},now),[r],now).items).toHaveLength(1);
  }
 });
 it('een urgente datum, verstreken tijd en achterstallige taak mogen niet worden weggedrukt',()=>{
  const r=review(bepaalAandacht(open,now).items[0]);
  const due={...open,biedingen:[{...bieding,geldigTot:'2026-12-17',geldigTotTijd:'08:00'}]};
  const a=bepaalAandacht(due,now);expect(a.items[0].signaal).toBe('bieding_geldigheid_verstreken');
  expect(reviewDatumGeldig(a.items[0],'2026-12-20',now)).toBe(false);
  const old=bepaalAandacht({...open,taken:[{id:'t',titel:'Oud',objectId:'o',deadline:'2026-12-16',status:'open'}]},now);
  expect(verdeelAandacht(old,[r],now).items).toHaveLength(1);
  expect(reviewDatumGeldig(old.items[0],'2026-12-20',now)).toBe(false);
 });
 it('controledatum ligt strikt vóór eerstvolgende harde deadline',()=>{
  const i=bepaalAandacht(open,now).items[0];
  expect(reviewDatumGeldig(i,'2026-12-24',now)).toBe(false);
  expect(reviewDatumGeldig(i,'2026-12-23',now)).toBe(true);
 });
 it('een relevante geplande biedingsopvolging dekt alleen de juiste wederpartij vóór de geldigheid',()=>{
  const t={id:'t',titel:'Bod opvolgen',objectId:'o',relatieId:'r',status:'open',deadline:null};
  const get=(relatieId:string,datum:string)=>bepaalAandacht({...open,taken:[{...t,relatieId}],planDatumVoor:()=>datum},now);
  expect(verdeelAandacht(get('r','2026-12-20'),[],now).beheerst[0].mode).toBe('gepland');
  expect(get('andere','2026-12-20').items).toHaveLength(1);
  expect(get('r','2026-12-24').items).toHaveLength(1);
  expect(reviewDatumGeldig(bepaalAandacht(open,now).items[0],'2026-12-99',now)).toBe(false);
 });
 it('geplande zachte opvolging staat apart, heropenen laat het oorspronkelijke signaal zien',()=>{
  const a=bepaalAandacht({...basis,taken:[{id:'t',titel:'Kandidaten zoeken',objectId:'o',status:'open',deadline:null}],planDatumVoor:()=> '2026-12-20'},now);
  expect(verdeelAandacht(a,[],now).beheerst[0].mode).toBe('gepland');
  const raw=bepaalAandacht(basis,now),r=review(raw.items[0],{mode:'heropenen',reviewOn:null,reason:''});
  expect(verdeelAandacht(raw,[r],now).items).toHaveLength(1);
 });
});
